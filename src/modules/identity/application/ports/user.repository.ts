import type { User } from '../../domain/user';

export const USER_REPOSITORY = Symbol('USER_REPOSITORY');

export interface UserProfile {
  email: string;
  totpEnabled: boolean;
  hasCompany: boolean;
}

export interface UserRepository {
  findById(id: string): Promise<User | null>;
  /** E-mails of the users that exist among `ids`. */
  findEmails(ids: readonly string[]): Promise<{ id: string; email: string }[]>;
  /** The account is created the first time its magic link is used. */
  findOrCreate(email: string): Promise<User>;
  profile(id: string): Promise<UserProfile | null>;
  startTotpSetup(id: string, secretEncrypted: string): Promise<void>;
  enableTotp(
    id: string,
    totp: { enabledAt: Date; lastUsedStep: number; recoveryCodeHashes: string[] },
  ): Promise<void>;
  /** Accepts `step` only when it is after the last accepted one, even under concurrency. */
  spendTotpStep(id: string, step: number): Promise<boolean>;
  /** Removes an unused recovery code; false when it was not there (or was just spent). */
  spendRecoveryCode(id: string, hash: string): Promise<boolean>;
  /** Records the version of the terms of use the user accepted, and when. */
  acceptTerms(id: string, version: string, acceptedAt: Date): Promise<void>;
  disableTotp(id: string): Promise<void>;
  /** Deletes the user and, in cascade, the whole account. Idempotent. */
  delete(id: string): Promise<void>;
}
