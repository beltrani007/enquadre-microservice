/** How recent a magic link login must be to delete the account without a TOTP code. */
export const MAX_LOGIN_AGE_MINUTES = 15;

export function isRecentLogin(authenticatedAt: Date, now: Date): boolean {
  return now.getTime() - authenticatedAt.getTime() <= MAX_LOGIN_AGE_MINUTES * 60_000;
}
