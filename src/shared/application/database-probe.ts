export const DATABASE_PROBE = Symbol('DATABASE_PROBE');

/** Checks that the database answers; rejects when it does not. */
export interface DatabaseProbe {
  ping(): Promise<void>;
}
