import { randomUUID } from 'node:crypto';
import type {
  UserProfile,
  UserRepository,
} from '../../src/modules/identity/application/ports/user.repository';
import type {
  NewSession,
  SessionRepository,
  StoredSession,
} from '../../src/modules/identity/application/ports/session.repository';
import type {
  MagicLinkRepository,
  NewMagicLink,
} from '../../src/modules/identity/application/ports/magic-link.repository';
import type { RecoveryCodeGenerator } from '../../src/modules/identity/application/ports/recovery-code-generator';
import type { User } from '../../src/modules/identity/domain/user';

export class InMemoryUserRepository implements UserRepository {
  readonly users = new Map<string, User>();
  /** Users that already went through the onboarding. */
  readonly withCompany = new Set<string>();
  readonly terms = new Map<string, { version: string; acceptedAt: Date }>();

  findById(id: string): Promise<User | null> {
    const user = this.users.get(id);
    return Promise.resolve(user ? structuredClone(user) : null);
  }

  findEmails(ids: readonly string[]): Promise<{ id: string; email: string }[]> {
    return Promise.resolve(
      ids.flatMap((id) => {
        const user = this.users.get(id);
        return user ? [{ id, email: user.email }] : [];
      }),
    );
  }

  delete(id: string): Promise<void> {
    this.users.delete(id);
    this.withCompany.delete(id);
    this.terms.delete(id);
    return Promise.resolve();
  }

  findOrCreate(email: string): Promise<User> {
    const found = [...this.users.values()].find((u) => u.email === email);
    if (found) return Promise.resolve(structuredClone(found));
    const user: User = {
      id: randomUUID(),
      email,
      totpSecretEncrypted: null,
      totpEnabledAt: null,
      totpLastUsedStep: null,
      recoveryCodeHashes: [],
    };
    this.users.set(user.id, user);
    return Promise.resolve(structuredClone(user));
  }

  profile(id: string): Promise<UserProfile | null> {
    const user = this.users.get(id);
    if (!user) return Promise.resolve(null);
    return Promise.resolve({
      email: user.email,
      totpEnabled: user.totpEnabledAt !== null,
      hasCompany: this.withCompany.has(id),
    });
  }

  startTotpSetup(id: string, secretEncrypted: string): Promise<void> {
    this.get(id).totpSecretEncrypted = secretEncrypted;
    return Promise.resolve();
  }

  enableTotp(
    id: string,
    totp: { enabledAt: Date; lastUsedStep: number; recoveryCodeHashes: string[] },
  ): Promise<void> {
    Object.assign(this.get(id), {
      totpEnabledAt: totp.enabledAt,
      totpLastUsedStep: totp.lastUsedStep,
      recoveryCodeHashes: [...totp.recoveryCodeHashes],
    });
    return Promise.resolve();
  }

  spendTotpStep(id: string, step: number): Promise<boolean> {
    const user = this.get(id);
    if (user.totpLastUsedStep !== null && user.totpLastUsedStep >= step) {
      return Promise.resolve(false);
    }
    user.totpLastUsedStep = step;
    return Promise.resolve(true);
  }

  spendRecoveryCode(id: string, hash: string): Promise<boolean> {
    const user = this.get(id);
    if (!user.recoveryCodeHashes.includes(hash)) return Promise.resolve(false);
    user.recoveryCodeHashes = user.recoveryCodeHashes.filter((h) => h !== hash);
    return Promise.resolve(true);
  }

  acceptTerms(id: string, version: string, acceptedAt: Date): Promise<void> {
    this.get(id);
    this.terms.set(id, { version, acceptedAt });
    return Promise.resolve();
  }

  disableTotp(id: string): Promise<void> {
    Object.assign(this.get(id), {
      totpSecretEncrypted: null,
      totpEnabledAt: null,
      totpLastUsedStep: null,
      recoveryCodeHashes: [],
    });
    return Promise.resolve();
  }

  private get(id: string): User {
    const user = this.users.get(id);
    if (!user) throw new Error(`No user ${id}`);
    return user;
  }
}

interface SessionRow extends NewSession {
  id: string;
  mfaFailures: number;
}

export class InMemorySessionRepository implements SessionRepository {
  readonly sessions = new Map<string, SessionRow>();

  constructor(private readonly users: InMemoryUserRepository) {}

  create(session: NewSession): Promise<void> {
    const id = randomUUID();
    this.sessions.set(id, { ...session, id, mfaFailures: 0 });
    return Promise.resolve();
  }

  findByTokenHash(tokenHash: string): Promise<StoredSession | null> {
    const row = [...this.sessions.values()].find((s) => s.tokenHash === tokenHash);
    if (!row) return Promise.resolve(null);
    const user = this.users.users.get(row.userId);
    // Deleting a user deletes its sessions in cascade.
    if (!user) return Promise.resolve(null);
    return Promise.resolve({
      id: row.id,
      userId: row.userId,
      email: user.email,
      mfaPending: row.mfaPending,
      expiresAt: new Date(row.expiresAt),
      lastUsedAt: new Date(row.lastUsedAt),
      createdAt: new Date(row.createdAt),
    });
  }

  renew(id: string, lastUsedAt: Date, expiresAt: Date): Promise<void> {
    const row = this.sessions.get(id);
    if (row) Object.assign(row, { lastUsedAt, expiresAt });
    return Promise.resolve();
  }

  completeMfa(id: string): Promise<void> {
    const row = this.sessions.get(id);
    if (row) row.mfaPending = false;
    return Promise.resolve();
  }

  recordMfaFailure(id: string): Promise<number> {
    const row = this.sessions.get(id);
    if (!row) return Promise.resolve(0);
    row.mfaFailures += 1;
    return Promise.resolve(row.mfaFailures);
  }

  delete(id: string): Promise<void> {
    this.sessions.delete(id);
    return Promise.resolve();
  }
}

export class InMemoryMagicLinkRepository implements MagicLinkRepository {
  readonly links: (NewMagicLink & { usedAt: Date | null })[] = [];

  save(link: NewMagicLink): Promise<void> {
    this.links.push({ ...link, usedAt: null });
    return Promise.resolve();
  }

  countCreatedSince(email: string, since: Date): Promise<number> {
    return Promise.resolve(
      this.links.filter((l) => l.email === email && l.createdAt > since).length,
    );
  }

  consume(tokenHash: string, now: Date): Promise<string | null> {
    const link = this.links.find(
      (l) => l.tokenHash === tokenHash && l.usedAt === null && l.expiresAt > now,
    );
    if (!link) return Promise.resolve(null);
    link.usedAt = now;
    return Promise.resolve(link.email);
  }
}

/** Recovery codes AAAAA-AAAA1, AAAAA-AAAA2... */
export class SequentialRecoveryCodes implements RecoveryCodeGenerator {
  private count = 0;

  generate(): string {
    this.count += 1;
    return `AAAAA-AAAA${'BCDEFGHIJKLMNOPQRSTUVWXYZ'[this.count % 25]}`;
  }
}
