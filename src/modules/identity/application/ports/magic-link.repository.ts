export const MAGIC_LINK_REPOSITORY = Symbol('MAGIC_LINK_REPOSITORY');

export interface NewMagicLink {
  email: string;
  tokenHash: string;
  expiresAt: Date;
  createdAt: Date;
}

export interface MagicLinkRepository {
  save(link: NewMagicLink): Promise<void>;
  /** Links created for the e-mail after `since`. */
  countCreatedSince(email: string, since: Date): Promise<number>;
  /** Marks the link used when it is unused and not expired at `now`; returns its e-mail, else null. */
  consume(tokenHash: string, now: Date): Promise<string | null>;
}
