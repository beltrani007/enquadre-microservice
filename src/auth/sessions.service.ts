import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../shared/application/clock';
import { generateToken, hashToken } from '../shared/infrastructure/crypto/tokens';
import { PrismaService } from '../shared/infrastructure/prisma/prisma.service';
import type { AuthContext } from './auth.types';

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** A session is renewed at most once a day, to avoid a write on every request. */
const RENEWAL_INTERVAL_MS = 24 * 60 * 60 * 1000;

export interface ResolvedSession {
  auth: AuthContext;
  /** Set when the session was renewed and the cookie must be sent again. */
  renewedUntil?: Date;
}

@Injectable()
export class SessionsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async create(
    userId: string,
    options: { mfaPending: boolean; userAgent?: string | undefined },
  ): Promise<{ token: string; expiresAt: Date }> {
    const token = generateToken();
    const now = this.clock.now();
    const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
    await this.prisma.session.create({
      data: {
        userId,
        tokenHash: hashToken(token),
        mfaPending: options.mfaPending,
        expiresAt,
        lastUsedAt: now,
        userAgent: options.userAgent?.slice(0, 256) ?? null,
      },
    });
    return { token, expiresAt };
  }

  /** Finds a live session for the token, renewing its expiration when due. */
  async resolve(token: string): Promise<ResolvedSession | null> {
    const now = this.clock.now();
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { user: { select: { email: true } } },
    });
    if (!session) return null;
    if (session.expiresAt <= now) {
      await this.prisma.session.deleteMany({ where: { id: session.id } });
      return null;
    }

    const auth: AuthContext = {
      sessionId: session.id,
      userId: session.userId,
      email: session.user.email,
      mfaPending: session.mfaPending,
    };
    if (now.getTime() - session.lastUsedAt.getTime() < RENEWAL_INTERVAL_MS) return { auth };

    const renewedUntil = new Date(now.getTime() + SESSION_TTL_MS);
    await this.prisma.session.update({
      where: { id: session.id },
      data: { lastUsedAt: now, expiresAt: renewedUntil },
    });
    return { auth, renewedUntil };
  }

  async completeMfa(sessionId: string): Promise<void> {
    await this.prisma.session.update({ where: { id: sessionId }, data: { mfaPending: false } });
  }

  async delete(sessionId: string): Promise<void> {
    await this.prisma.session.deleteMany({ where: { id: sessionId } });
  }
}
