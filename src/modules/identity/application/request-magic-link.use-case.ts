import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../shared/application/clock';
import { MAILER, type Mailer } from '../../../shared/application/mailer';
import { TOKEN_GENERATOR, type TokenGenerator } from '../../../shared/application/token-generator';
import { MAGIC_LINK_TTL_MS } from '../domain/session-policy';
import { normalizeEmail } from '../domain/user';
import { IDENTITY_CONFIG, type IdentityConfig } from './identity-config';
import { magicLinkMessage } from './magic-link-message';
import { MAGIC_LINK_REPOSITORY, type MagicLinkRepository } from './ports/magic-link.repository';

const HOUR = 60 * 60_000;

/**
 * Sends a single-use link valid for 15 minutes. The answer is the same whether
 * the account exists or not; the account is created when the link is used.
 * Past the hourly limit of an e-mail nothing is sent, and the answer still does
 * not change, so it reveals nothing about the account.
 */
@Injectable()
export class RequestMagicLink {
  constructor(
    @Inject(MAGIC_LINK_REPOSITORY) private readonly links: MagicLinkRepository,
    @Inject(TOKEN_GENERATOR) private readonly tokens: TokenGenerator,
    @Inject(MAILER) private readonly mailer: Mailer,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(IDENTITY_CONFIG) private readonly config: IdentityConfig,
  ) {}

  async execute(rawEmail: string): Promise<void> {
    const email = normalizeEmail(rawEmail);
    const now = this.clock.now();
    const recent = await this.links.countCreatedSince(email, new Date(now.getTime() - HOUR));
    if (recent >= this.config.magicLinksPerHour) return;

    const token = this.tokens.generate();
    await this.links.save({
      email,
      tokenHash: this.tokens.hash(token),
      expiresAt: new Date(now.getTime() + MAGIC_LINK_TTL_MS),
      createdAt: now,
    });
    await this.mailer.send(magicLinkMessage(email, this.config.appUrl, token));
  }
}
