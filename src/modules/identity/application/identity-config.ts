export const IDENTITY_CONFIG = Symbol('IDENTITY_CONFIG');

export interface IdentityConfig {
  /** Front-end origin the magic links point to. */
  appUrl: string;
}
