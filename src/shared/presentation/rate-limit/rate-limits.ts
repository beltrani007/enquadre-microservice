export const RATE_LIMITS = Symbol('RATE_LIMITS');

export interface RateLimits {
  /** Requests per minute per session, or per address without a session. */
  perMinute: number;
  /** Magic link requests per hour per address. */
  magicLinksPerHour: number;
}

/** Throttler names: the general limit and the one of the magic link route. */
export const GENERAL_LIMIT = 'general';
export const MAGIC_LINK_LIMIT = 'magic-link';
