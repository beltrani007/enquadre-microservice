import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { CLOCK, type Clock } from '../shared/application/clock';
import { EncryptionService } from '../shared/infrastructure/crypto/encryption.service';
import { hashToken } from '../shared/infrastructure/crypto/tokens';
import { PrismaService } from '../shared/infrastructure/prisma/prisma.service';
import type { AuthContext } from './auth.types';
import { SessionsService } from './sessions.service';
import { base32Encode, buildOtpauthUrl, generateTotpSecret, matchTotpStep } from './totp';

export const TOTP_ISSUER = 'PSIEnquadre';
export const RECOVERY_CODE_COUNT = 10;
export const MAX_MFA_FAILURES = 5;
const SECRET_CONTEXT = 'user.totp_secret';
const RECOVERY_CODE = /^[A-Z2-7]{5}-?[A-Z2-7]{5}$/;

function newRecoveryCode(): string {
  const code = base32Encode(randomBytes(7)).slice(0, 10);
  return `${code.slice(0, 5)}-${code.slice(5)}`;
}

/** Recovery codes are compared without the dash and case-insensitively. */
function hashRecoveryCode(code: string): string {
  return hashToken(code.toUpperCase().replace('-', ''));
}

@Injectable()
export class TotpService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
    private readonly sessions: SessionsService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** Starts (or restarts) the setup: a new secret, inactive until a code confirms it. */
  async setup(auth: AuthContext): Promise<{ secret: string; otpauthUrl: string }> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: auth.userId } });
    if (user.totpEnabledAt) {
      throw new ConflictException({ statusCode: 409, code: 'totp_already_enabled' });
    }
    const secret = generateTotpSecret();
    await this.prisma.user.update({
      where: { id: user.id },
      data: { totpSecretEncrypted: this.encryption.encrypt(secret, SECRET_CONTEXT) },
    });
    return { secret, otpauthUrl: buildOtpauthUrl(secret, user.email, TOTP_ISSUER) };
  }

  async enable(auth: AuthContext, code: string): Promise<{ recoveryCodes: string[] }> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: auth.userId } });
    if (user.totpEnabledAt || !user.totpSecretEncrypted) {
      throw new ConflictException({ statusCode: 409, code: 'totp_setup_not_started' });
    }
    const secret = this.encryption.decrypt(user.totpSecretEncrypted, SECRET_CONTEXT);
    const step = matchTotpStep(secret, code, this.clock.now());
    if (step === null) {
      throw new BadRequestException({ statusCode: 400, code: 'invalid_totp_code' });
    }
    const recoveryCodes = Array.from({ length: RECOVERY_CODE_COUNT }, newRecoveryCode);
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        totpEnabledAt: this.clock.now(),
        totpLastUsedStep: step,
        recoveryCodeHashes: recoveryCodes.map(hashRecoveryCode),
      },
    });
    return { recoveryCodes };
  }

  /** Completes a pending login with a TOTP or recovery code; 5 wrong codes end the session. */
  async verifyLogin(auth: AuthContext, code: string): Promise<void> {
    if (!auth.mfaPending) {
      throw new ConflictException({ statusCode: 409, code: 'mfa_not_pending' });
    }
    if (await this.checkCode(auth.userId, code)) {
      await this.sessions.completeMfa(auth.sessionId);
      return;
    }
    const session = await this.prisma.session.update({
      where: { id: auth.sessionId },
      data: { mfaFailures: { increment: 1 } },
    });
    if (session.mfaFailures >= MAX_MFA_FAILURES) await this.sessions.delete(auth.sessionId);
    throw new UnauthorizedException({ statusCode: 401, code: 'invalid_totp_code' });
  }

  async disable(auth: AuthContext, code: string): Promise<void> {
    if (!(await this.checkCode(auth.userId, code))) {
      throw new BadRequestException({ statusCode: 400, code: 'invalid_totp_code' });
    }
    await this.prisma.user.update({
      where: { id: auth.userId },
      data: {
        totpEnabledAt: null,
        totpSecretEncrypted: null,
        totpLastUsedStep: null,
        recoveryCodeHashes: [],
      },
    });
  }

  /** True for a valid TOTP code, or for an unused recovery code, which is then spent. */
  private async checkCode(userId: string, rawCode: string): Promise<boolean> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.totpEnabledAt || !user.totpSecretEncrypted) return false;
    const code = rawCode.trim().replace(/\s/g, '');

    if (/^\d{6}$/.test(code)) {
      const secret = this.encryption.decrypt(user.totpSecretEncrypted, SECRET_CONTEXT);
      const step = matchTotpStep(secret, code, this.clock.now());
      if (step === null) return false;
      // Spend the step: a code is accepted once, even by concurrent requests.
      const spent = await this.prisma.user.updateMany({
        where: {
          id: userId,
          OR: [{ totpLastUsedStep: null }, { totpLastUsedStep: { lt: step } }],
        },
        data: { totpLastUsedStep: step },
      });
      return spent.count === 1;
    }
    if (!RECOVERY_CODE.test(code.toUpperCase())) return false;
    const hash = hashRecoveryCode(code);
    if (!user.recoveryCodeHashes.includes(hash)) return false;
    // Conditional update, so two concurrent requests cannot spend the same code.
    const spent = await this.prisma.user.updateMany({
      where: { id: userId, recoveryCodeHashes: { has: hash } },
      data: { recoveryCodeHashes: user.recoveryCodeHashes.filter((h) => h !== hash) },
    });
    return spent.count === 1;
  }
}
