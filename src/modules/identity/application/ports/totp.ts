export const TOTP = Symbol('TOTP');

/** RFC 6238 one-time codes. */
export interface Totp {
  generateSecret(): string;
  otpauthUrl(secret: string, account: string, issuer: string): string;
  /** The time step a valid `code` belongs to (with drift tolerance), else null. */
  matchStep(secret: string, code: string, at: Date): number | null;
}
