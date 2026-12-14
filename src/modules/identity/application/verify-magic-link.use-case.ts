import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../shared/application/clock';
import { TOKEN_GENERATOR, type TokenGenerator } from '../../../shared/application/token-generator';
import { DomainError } from '../../../shared/domain/domain-error';
import { USER_AGENT_MAX_LENGTH, sessionExpiry } from '../domain/session-policy';
import { hasTotp } from '../domain/user';
import { MAGIC_LINK_REPOSITORY, type MagicLinkRepository } from './ports/magic-link.repository';
import { SESSION_REPOSITORY, type SessionRepository } from './ports/session.repository';
import { USER_REPOSITORY, type UserRepository } from './ports/user.repository';

export interface OpenedSession {
  token: string;
  expiresAt: Date;
  /** The session waits for the TOTP code before it can be used. */
  mfaRequired: boolean;
}

/** Consumes a magic link and opens a session, pending the TOTP code when the user has it. */
@Injectable()
export class VerifyMagicLink {
  constructor(
    @Inject(MAGIC_LINK_REPOSITORY) private readonly links: MagicLinkRepository,
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    @Inject(SESSION_REPOSITORY) private readonly sessions: SessionRepository,
    @Inject(TOKEN_GENERATOR) private readonly tokens: TokenGenerator,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(linkToken: string, userAgent?: string): Promise<OpenedSession> {
    const now = this.clock.now();
    const email = await this.links.consume(this.tokens.hash(linkToken), now);
    if (email === null) throw new DomainError('unauthorized', 'invalid_magic_link');

    const user = await this.users.findOrCreate(email);
    const mfaRequired = hasTotp(user);
    const token = this.tokens.generate();
    const expiresAt = sessionExpiry(now);
    await this.sessions.create({
      userId: user.id,
      tokenHash: this.tokens.hash(token),
      mfaPending: mfaRequired,
      expiresAt,
      lastUsedAt: now,
      createdAt: now,
      userAgent: userAgent?.slice(0, USER_AGENT_MAX_LENGTH) ?? null,
    });
    return { token, expiresAt, mfaRequired };
  }
}
