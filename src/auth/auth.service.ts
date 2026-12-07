import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { CLOCK, type Clock } from '../shared/application/clock';
import { generateToken, hashToken } from '../shared/infrastructure/crypto/tokens';
import { ENV } from '../shared/infrastructure/config/config.module';
import type { Env } from '../shared/infrastructure/config/env';
import { MAILER, type Mailer } from '../shared/application/mailer';
import { PrismaService } from '../shared/infrastructure/prisma/prisma.service';
import { SessionsService } from './sessions.service';

export const MAGIC_LINK_TTL_MS = 15 * 60 * 1000;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionsService,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(MAILER) private readonly mailer: Mailer,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /**
   * Sends a single-use link valid for 15 minutes. The answer never says
   * whether the account exists; the account is created when the link is used.
   */
  async requestMagicLink(rawEmail: string): Promise<void> {
    const email = normalizeEmail(rawEmail);
    const token = generateToken();
    await this.prisma.magicLinkToken.create({
      data: {
        email,
        tokenHash: hashToken(token),
        expiresAt: new Date(this.clock.now().getTime() + MAGIC_LINK_TTL_MS),
      },
    });
    // The token goes in the fragment, which browsers do not send to servers or in Referer.
    const link = `${this.env.APP_URL.replace(/\/$/, '')}/auth/callback#token=${token}`;
    await this.mailer.send({
      to: email,
      subject: 'Seu link de acesso ao PSIEnquadre',
      text: [
        'Olá!',
        '',
        'Use o link abaixo para entrar no PSIEnquadre. Ele vale por 15 minutos e só funciona uma vez.',
        '',
        link,
        '',
        'Se você não pediu este link, ignore este e-mail.',
      ].join('\n'),
    });
  }

  /** Consumes a magic link and opens a session, pending TOTP when the user has it. */
  async verifyMagicLink(
    token: string,
    userAgent?: string,
  ): Promise<{ token: string; expiresAt: Date; mfaRequired: boolean }> {
    const now = this.clock.now();
    const tokenHash = hashToken(token);
    const consumed = await this.prisma.magicLinkToken.updateMany({
      where: { tokenHash, usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now },
    });
    if (consumed.count !== 1) {
      throw new UnauthorizedException({ statusCode: 401, code: 'invalid_magic_link' });
    }
    const { email } = await this.prisma.magicLinkToken.findUniqueOrThrow({ where: { tokenHash } });
    const user = await this.prisma.user.upsert({ where: { email }, create: { email }, update: {} });
    const mfaRequired = user.totpEnabledAt !== null;
    const session = await this.sessions.create(user.id, { mfaPending: mfaRequired, userAgent });
    return { ...session, mfaRequired };
  }

  async me(userId: string): Promise<{ email: string; totpEnabled: boolean; hasCompany: boolean }> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: { company: { select: { id: true } } },
    });
    return {
      email: user.email,
      totpEnabled: user.totpEnabledAt !== null,
      hasCompany: user.company !== null,
    };
  }
}
