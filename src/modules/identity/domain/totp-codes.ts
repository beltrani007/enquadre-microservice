export const TOTP_ISSUER = 'PSIEnquadre';
export const TOTP_SECRET_CONTEXT = 'user.totp_secret';
export const RECOVERY_CODE_COUNT = 10;

const TOTP_CODE = /^\d{6}$/;
const RECOVERY_CODE = /^[A-Z2-7]{5}-?[A-Z2-7]{5}$/;

export type LoginCode = { kind: 'totp'; code: string } | { kind: 'recovery'; canonical: string };

/**
 * Reads what the user typed: a 6-digit TOTP code, or a recovery code compared
 * without the dash and case-insensitively. Null when it is neither.
 */
export function parseLoginCode(raw: string): LoginCode | null {
  const code = raw.trim().replace(/\s/g, '');
  if (TOTP_CODE.test(code)) return { kind: 'totp', code };
  const upper = code.toUpperCase();
  if (RECOVERY_CODE.test(upper)) return { kind: 'recovery', canonical: upper.replace('-', '') };
  return null;
}

/** Form in which recovery codes are hashed. */
export function canonicalRecoveryCode(code: string): string {
  return code.toUpperCase().replace('-', '');
}
