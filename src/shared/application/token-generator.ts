export const TOKEN_GENERATOR = Symbol('TOKEN_GENERATOR');

/** Random secrets (magic links, sessions, calendar) and the hash stored in their place. */
export interface TokenGenerator {
  generate(): string;
  hash(token: string): string;
}
