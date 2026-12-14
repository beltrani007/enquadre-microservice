import { describe, expect, it } from 'vitest';
import { DomainError } from '../../../src/shared/domain/domain-error';
import { identity } from './setup';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

describe('RequestMagicLink', () => {
  it('stores only the hash of a 15-minute token and mails the link in the URL fragment', async () => {
    const id = identity();
    await id.requestMagicLink.execute('  Ana@Example.TEST ');

    expect(id.links.links).toEqual([
      {
        email: 'ana@example.test',
        tokenHash: 'hash(token-1)',
        expiresAt: new Date(id.clock.now().getTime() + 15 * MINUTE),
        createdAt: id.clock.now(),
        usedAt: null,
      },
    ]);
    const message = id.mailer.lastTo('ana@example.test');
    expect(message?.subject).toBe('Seu link de acesso ao PSIEnquadre');
    expect(message?.text).toContain('https://app.example.test/auth/callback#token=token-1');
  });

  it('sends at most 5 links per hour to an e-mail, answering the same way after that', async () => {
    const id = identity();
    for (let i = 0; i < 6; i += 1) {
      await expect(id.requestMagicLink.execute('ana@example.test')).resolves.toBeUndefined();
      id.clock.advance(MINUTE);
    }
    await id.requestMagicLink.execute('bia@example.test');

    expect(id.mailer.sent.filter((m) => m.to === 'ana@example.test')).toHaveLength(5);
    expect(id.links.links.filter((l) => l.email === 'ana@example.test')).toHaveLength(5);
    expect(id.mailer.lastTo('bia@example.test')).toBeDefined();

    // The first link of the hour leaves the window.
    id.clock.advance(55 * MINUTE);
    await id.requestMagicLink.execute('ana@example.test');
    expect(id.mailer.sent.filter((m) => m.to === 'ana@example.test')).toHaveLength(6);
  });
});

describe('VerifyMagicLink', () => {
  it('creates the account on first use and opens a 30-day session', async () => {
    const id = identity();
    await id.requestMagicLink.execute('ana@example.test');

    const session = await id.verifyMagicLink.execute('token-1', 'x'.repeat(300));

    expect(session).toEqual({
      token: 'token-2',
      expiresAt: new Date(id.clock.now().getTime() + 30 * DAY),
      mfaRequired: false,
    });
    const [row] = [...id.sessions.sessions.values()];
    expect(row).toMatchObject({ tokenHash: 'hash(token-2)', mfaPending: false });
    expect(row?.userAgent).toHaveLength(256);
    expect([...id.users.users.values()].map((u) => u.email)).toEqual(['ana@example.test']);
  });

  it('refuses a link that was used or expired', async () => {
    const id = identity();
    await id.requestMagicLink.execute('ana@example.test');
    await id.requestMagicLink.execute('bia@example.test');
    await id.verifyMagicLink.execute('token-1');
    id.clock.advance(15 * MINUTE);

    for (const token of ['token-1', 'token-2', 'never-sent']) {
      await expect(id.verifyMagicLink.execute(token)).rejects.toEqual(
        new DomainError('unauthorized', 'invalid_magic_link'),
      );
    }
  });

  it('leaves the session waiting for the TOTP code when the user has it', async () => {
    const id = identity();
    const user = await id.users.findOrCreate('ana@example.test');
    await id.users.startTotpSetup(user.id, 'sealed');
    await id.users.enableTotp(user.id, {
      enabledAt: id.clock.now(),
      lastUsedStep: 0,
      recoveryCodeHashes: [],
    });
    await id.requestMagicLink.execute('ana@example.test');

    const session = await id.verifyMagicLink.execute('token-1');

    expect(session.mfaRequired).toBe(true);
    expect([...id.sessions.sessions.values()][0]?.mfaPending).toBe(true);
  });
});

describe('AuthenticateSession and Logout', () => {
  async function loggedIn() {
    const id = identity();
    await id.requestMagicLink.execute('ana@example.test');
    const { token } = await id.verifyMagicLink.execute('token-1');
    return { id, token };
  }

  it('resolves a live session without renewing it within a day', async () => {
    const { id, token } = await loggedIn();
    id.clock.advance(DAY - 1);

    expect(await id.authenticate.execute(token)).toEqual({
      auth: {
        sessionId: expect.any(String),
        userId: expect.any(String),
        email: 'ana@example.test',
        mfaPending: false,
        authenticatedAt: new Date('2026-12-06T12:00:00Z'),
      },
    });
  });

  it('renews the session for 30 more days once a day has passed', async () => {
    const { id, token } = await loggedIn();
    id.clock.advance(DAY);

    const resolved = await id.authenticate.execute(token);

    expect(resolved?.renewedUntil).toEqual(new Date(id.clock.now().getTime() + 30 * DAY));
    expect(await id.authenticate.execute(token)).not.toHaveProperty('renewedUntil');
  });

  it('forgets unknown, expired and logged-out sessions', async () => {
    const { id, token } = await loggedIn();
    expect(await id.authenticate.execute('unknown')).toBeNull();

    const resolved = await id.authenticate.execute(token);
    await id.logout.execute(resolved!.auth.sessionId);
    expect(await id.authenticate.execute(token)).toBeNull();

    const other = await loggedIn();
    other.id.clock.advance(30 * DAY);
    expect(await other.id.authenticate.execute(other.token)).toBeNull();
    expect(other.id.sessions.sessions.size).toBe(0);
  });
});

describe('GetProfile', () => {
  it('tells whether the user has TOTP and a company', async () => {
    const id = identity();
    const user = await id.users.findOrCreate('ana@example.test');
    id.users.withCompany.add(user.id);

    expect(await id.profile.execute(user.id)).toEqual({
      email: 'ana@example.test',
      totpEnabled: false,
      hasCompany: true,
    });
  });
});
