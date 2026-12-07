/** What went wrong, independent of the protocol; the HTTP layer maps it to a status. */
export type DomainErrorKind =
  'invalid' | 'unauthorized' | 'forbidden' | 'not_found' | 'conflict' | 'unprocessable';

/**
 * Error raised by domain rules and use cases. `code` is stable and safe to
 * expose to API clients; `details` must never carry personal data.
 */
export class DomainError extends Error {
  constructor(
    readonly kind: DomainErrorKind,
    readonly code: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(code);
    this.name = 'DomainError';
  }
}
