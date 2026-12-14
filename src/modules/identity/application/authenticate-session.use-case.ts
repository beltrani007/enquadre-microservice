import { Inject, Injectable } from '@nestjs/common';
import type { AuthContext } from '../../../shared/application/auth-context';
import { CLOCK, type Clock } from '../../../shared/application/clock';
import { TOKEN_GENERATOR, type TokenGenerator } from '../../../shared/application/token-generator';
import { isDueForRenewal, sessionExpiry } from '../domain/session-policy';
import { SESSION_REPOSITORY, type SessionRepository } from './ports/session.repository';

export interface AuthenticatedSession {
  auth: AuthContext;
  /** Set when the session was renewed and the cookie must be sent again. */
  renewedUntil?: Date;
}

/** Finds the live session of a token, renewing its 30 days at most once a day. */
@Injectable()
export class AuthenticateSession {
  constructor(
    @Inject(SESSION_REPOSITORY) private readonly sessions: SessionRepository,
    @Inject(TOKEN_GENERATOR) private readonly tokens: TokenGenerator,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(token: string): Promise<AuthenticatedSession | null> {
    const now = this.clock.now();
    const session = await this.sessions.findByTokenHash(this.tokens.hash(token));
    if (!session) return null;
    if (session.expiresAt <= now) {
      await this.sessions.delete(session.id);
      return null;
    }
    const auth: AuthContext = {
      sessionId: session.id,
      userId: session.userId,
      email: session.email,
      mfaPending: session.mfaPending,
      authenticatedAt: session.createdAt,
    };
    if (!isDueForRenewal(session.lastUsedAt, now)) return { auth };

    const renewedUntil = sessionExpiry(now);
    await this.sessions.renew(session.id, now, renewedUntil);
    return { auth, renewedUntil };
  }
}
