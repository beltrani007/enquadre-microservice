import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { MagicLinkRepository } from '../../src/modules/identity/application/ports/magic-link.repository';
import type { SessionRepository } from '../../src/modules/identity/application/ports/session.repository';
import type { UserRepository } from '../../src/modules/identity/application/ports/user.repository';
import { PrismaMagicLinkRepository } from '../../src/modules/identity/infrastructure/prisma-magic-link.repository';
import { PrismaSessionRepository } from '../../src/modules/identity/infrastructure/prisma-session.repository';
import { PrismaUserRepository } from '../../src/modules/identity/infrastructure/prisma-user.repository';
import { PrismaTransactionHost } from '../../src/shared/infrastructure/prisma/transaction-host';
import {
  InMemoryMagicLinkRepository,
  InMemorySessionRepository,
  InMemoryUserRepository,
} from '../fakes/identity';
import { uniqueEmail } from '../helpers/database';
import { createTestApp, type TestApp } from '../helpers/app';

interface Repositories {
  users: UserRepository;
  sessions: SessionRepository;
  links: MagicLinkRepository;
}

let t: TestApp;

beforeAll(async () => {
  t = await createTestApp();
});

afterAll(async () => {
  await t.app.close();
});

const implementations: [string, () => Repositories][] = [
  [
    'in memory',
    () => {
      const users = new InMemoryUserRepository();
      return {
        users,
        sessions: new InMemorySessionRepository(users),
        links: new InMemoryMagicLinkRepository(),
      };
    },
  ],
  [
    'Prisma',
    () => {
      const host = t.app.get(PrismaTransactionHost);
      return {
        users: new PrismaUserRepository(host),
        sessions: new PrismaSessionRepository(host),
        links: new PrismaMagicLinkRepository(host),
      };
    },
  ],
];

const now = new Date('2026-12-06T12:00:00Z');
const later = (ms: number) => new Date(now.getTime() + ms);

describe.each(implementations)('identity repositories contract: %s', (_, make) => {
  it('creates a user once per e-mail and finds it by id', async () => {
    const { users } = make();
    const email = uniqueEmail();
    const created = await users.findOrCreate(email);

    expect(await users.findOrCreate(email)).toEqual(created);
    expect(created).toMatchObject({
      email,
      totpSecretEncrypted: null,
      totpEnabledAt: null,
      totpLastUsedStep: null,
      recoveryCodeHashes: [],
    });
    expect(await users.findById(created.id)).toEqual(created);
    expect(await users.findById(randomUUID())).toBeNull();
    expect(await users.profile(created.id)).toEqual({
      email,
      totpEnabled: false,
      hasCompany: false,
    });
  });

  it('enables TOTP, accepts each step once and only moving forward', async () => {
    const { users } = make();
    const user = await users.findOrCreate(uniqueEmail());
    await users.startTotpSetup(user.id, 'sealed-secret');
    await users.enableTotp(user.id, {
      enabledAt: now,
      lastUsedStep: 100,
      recoveryCodeHashes: ['a', 'b'],
    });

    expect(await users.findById(user.id)).toMatchObject({
      totpSecretEncrypted: 'sealed-secret',
      totpEnabledAt: now,
      totpLastUsedStep: 100,
      recoveryCodeHashes: ['a', 'b'],
    });
    expect(await users.spendTotpStep(user.id, 100)).toBe(false);
    expect(await users.spendTotpStep(user.id, 99)).toBe(false);
    expect(await users.spendTotpStep(user.id, 101)).toBe(true);
    expect(await users.spendTotpStep(user.id, 101)).toBe(false);
  });

  it('spends each recovery code once and disables TOTP', async () => {
    const { users } = make();
    const user = await users.findOrCreate(uniqueEmail());
    await users.startTotpSetup(user.id, 'sealed-secret');
    await users.enableTotp(user.id, {
      enabledAt: now,
      lastUsedStep: 1,
      recoveryCodeHashes: ['a', 'b'],
    });

    expect(await users.spendRecoveryCode(user.id, 'a')).toBe(true);
    expect(await users.spendRecoveryCode(user.id, 'a')).toBe(false);
    expect((await users.findById(user.id))?.recoveryCodeHashes).toEqual(['b']);

    await users.disableTotp(user.id);
    expect(await users.findById(user.id)).toMatchObject({
      totpSecretEncrypted: null,
      totpEnabledAt: null,
      totpLastUsedStep: null,
      recoveryCodeHashes: [],
    });
  });

  it('finds the e-mails of many users at once', async () => {
    const { users } = make();
    const ana = await users.findOrCreate(uniqueEmail());
    const bia = await users.findOrCreate(uniqueEmail());

    const emails = await users.findEmails([ana.id, bia.id, randomUUID()]);

    expect(emails).toHaveLength(2);
    expect(emails).toEqual(
      expect.arrayContaining([
        { id: ana.id, email: ana.email },
        { id: bia.id, email: bia.email },
      ]),
    );
    expect(await users.findEmails([])).toEqual([]);
  });

  it('keeps every other code when codes are spent at the same time', async () => {
    const { users } = make();
    const user = await users.findOrCreate(uniqueEmail());
    const codes = Array.from({ length: 10 }, (_, i) => `code-${i}`);
    await users.startTotpSetup(user.id, 'sealed-secret');
    await users.enableTotp(user.id, { enabledAt: now, lastUsedStep: 1, recoveryCodeHashes: codes });

    const spent = await Promise.all(
      codes.slice(0, 8).map((code) => users.spendRecoveryCode(user.id, code)),
    );

    expect(spent).toEqual(Array(8).fill(true));
    expect((await users.findById(user.id))?.recoveryCodeHashes).toEqual(['code-8', 'code-9']);
  });

  it('deletes a user and its sessions', async () => {
    const { users, sessions } = make();
    const user = await users.findOrCreate(uniqueEmail());
    const tokenHash = `hash-${randomUUID()}`;
    await sessions.create({
      userId: user.id,
      tokenHash,
      mfaPending: false,
      expiresAt: later(1000),
      lastUsedAt: now,
      createdAt: now,
      userAgent: null,
    });

    await users.delete(user.id);
    await users.delete(user.id);

    expect(await users.findById(user.id)).toBeNull();
    expect(await sessions.findByTokenHash(tokenHash)).toBeNull();
  });

  it('records the accepted terms', async () => {
    const { users } = make();
    const user = await users.findOrCreate(uniqueEmail());

    await expect(users.acceptTerms(user.id, '2026-12', now)).resolves.toBeUndefined();
  });

  it('stores sessions by token hash, renews them, counts MFA failures and deletes them', async () => {
    const { users, sessions } = make();
    const email = uniqueEmail();
    const user = await users.findOrCreate(email);
    const tokenHash = `hash-${randomUUID()}`;
    await sessions.create({
      userId: user.id,
      tokenHash,
      mfaPending: true,
      expiresAt: later(1000),
      lastUsedAt: now,
      createdAt: now,
      userAgent: 'test',
    });

    const found = await sessions.findByTokenHash(tokenHash);
    expect(found).toEqual({
      id: expect.any(String),
      userId: user.id,
      email,
      mfaPending: true,
      expiresAt: later(1000),
      lastUsedAt: now,
      createdAt: now,
    });
    const id = found!.id;

    await sessions.renew(id, later(10), later(2000));
    await sessions.completeMfa(id);
    expect(await sessions.findByTokenHash(tokenHash)).toMatchObject({
      mfaPending: false,
      lastUsedAt: later(10),
      expiresAt: later(2000),
    });
    expect(await sessions.recordMfaFailure(id)).toBe(1);
    expect(await sessions.recordMfaFailure(id)).toBe(2);

    await sessions.delete(id);
    await sessions.delete(id);
    expect(await sessions.findByTokenHash(tokenHash)).toBeNull();
  });

  it('counts the links an e-mail asked for since a moment', async () => {
    const { links } = make();
    const email = uniqueEmail();
    const other = uniqueEmail();
    for (const [address, at] of [
      [email, later(-2 * 3_600_000)],
      [email, later(-10)],
      [email, now],
      [other, now],
    ] as const) {
      await links.save({
        email: address,
        tokenHash: `hash-${randomUUID()}`,
        expiresAt: later(1000),
        createdAt: at,
      });
    }

    expect(await links.countCreatedSince(email, later(-3_600_000))).toBe(2);
    expect(await links.countCreatedSince(email, now)).toBe(0);
  });

  it('consumes a magic link once and never after it expires', async () => {
    const { links } = make();
    const email = uniqueEmail();
    const fresh = `hash-${randomUUID()}`;
    const old = `hash-${randomUUID()}`;
    await links.save({ email, tokenHash: fresh, expiresAt: later(1000), createdAt: now });
    await links.save({ email, tokenHash: old, expiresAt: later(1000), createdAt: now });

    expect(await links.consume(fresh, now)).toBe(email);
    expect(await links.consume(fresh, now)).toBeNull();
    expect(await links.consume(old, later(1000))).toBeNull();
    expect(await links.consume(`hash-${randomUUID()}`, now)).toBeNull();
  });
});
