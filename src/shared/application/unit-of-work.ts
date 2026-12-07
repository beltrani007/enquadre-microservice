export const UNIT_OF_WORK = Symbol('UNIT_OF_WORK');

/**
 * Runs `work` atomically: every repository call inside it joins the same
 * transaction, which rolls back if `work` throws. Nested calls join the outer one.
 */
export interface UnitOfWork {
  run<T>(work: () => Promise<T>): Promise<T>;
}
