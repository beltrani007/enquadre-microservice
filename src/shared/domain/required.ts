/**
 * Returns a value the code knows is present (the first of a list it just built,
 * a regex group that matched), or throws if that assumption is ever wrong.
 * Safer than a non-null assertion, which would let `undefined` travel on.
 */
export function required<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) throw new Error(`Missing ${what}`);
  return value;
}
