const DAY_MS = 24 * 60 * 60 * 1000;

export const MAGIC_LINK_TTL_MS = 15 * 60 * 1000;
export const SESSION_TTL_MS = 30 * DAY_MS;
/** A session is renewed at most once a day, to avoid a write on every request. */
export const SESSION_RENEWAL_INTERVAL_MS = DAY_MS;
/** Wrong TOTP codes that end a pending login. */
export const MAX_MFA_FAILURES = 5;
export const USER_AGENT_MAX_LENGTH = 256;

export function sessionExpiry(from: Date): Date {
  return new Date(from.getTime() + SESSION_TTL_MS);
}

export function isDueForRenewal(lastUsedAt: Date, now: Date): boolean {
  return now.getTime() - lastUsedAt.getTime() >= SESSION_RENEWAL_INTERVAL_MS;
}
