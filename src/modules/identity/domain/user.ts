export interface User {
  id: string;
  /** Lowercased and trimmed. */
  email: string;
  /** Cipher context `user.totp_secret`; set at setup, active once `totpEnabledAt` is set. */
  totpSecretEncrypted: string | null;
  totpEnabledAt: Date | null;
  /** Last TOTP step accepted; codes from it or earlier are refused (replay). */
  totpLastUsedStep: number | null;
  /** Hashes of the unused recovery codes. */
  recoveryCodeHashes: string[];
}

export function hasTotp(
  user: User,
): user is User & { totpSecretEncrypted: string; totpEnabledAt: Date } {
  return user.totpEnabledAt !== null && user.totpSecretEncrypted !== null;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
