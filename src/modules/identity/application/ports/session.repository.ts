export const SESSION_REPOSITORY = Symbol('SESSION_REPOSITORY');

export interface NewSession {
  userId: string;
  tokenHash: string;
  mfaPending: boolean;
  expiresAt: Date;
  lastUsedAt: Date;
  /** When the magic link was used; a recent login allows sensitive actions. */
  createdAt: Date;
  userAgent: string | null;
}

export interface StoredSession {
  id: string;
  userId: string;
  email: string;
  mfaPending: boolean;
  expiresAt: Date;
  lastUsedAt: Date;
  createdAt: Date;
}

export interface SessionRepository {
  create(session: NewSession): Promise<void>;
  findByTokenHash(tokenHash: string): Promise<StoredSession | null>;
  renew(id: string, lastUsedAt: Date, expiresAt: Date): Promise<void>;
  completeMfa(id: string): Promise<void>;
  /** Counts a wrong TOTP code; returns how many the session has. */
  recordMfaFailure(id: string): Promise<number>;
  /** Idempotent. */
  delete(id: string): Promise<void>;
}
