export const IDENTITY_CONFIG = Symbol('IDENTITY_CONFIG');

export interface IdentityConfig {
  /** Front-end origin the magic links point to. */
  appUrl: string;
  /** Magic links an e-mail may receive per hour; more requests are answered but not sent. */
  magicLinksPerHour: number;
}
