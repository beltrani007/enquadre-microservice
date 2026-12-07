import { Inject, Injectable } from '@nestjs/common';
import { CIPHER, type Cipher } from '../../../shared/application/cipher';
import { CLOCK, type Clock } from '../../../shared/application/clock';
import { TOKEN_GENERATOR, type TokenGenerator } from '../../../shared/application/token-generator';
import { TOTP_SECRET_CONTEXT, parseLoginCode } from '../domain/totp-codes';
import { hasTotp } from '../domain/user';
import { TOTP, type Totp } from './ports/totp';
import { USER_REPOSITORY, type UserRepository } from './ports/user.repository';

/**
 * Checks a code typed by a user with TOTP: a valid TOTP code from a step not
 * used yet, or an unused recovery code. A valid code is spent on success.
 */
@Injectable()
export class TotpCodeChecker {
  constructor(
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    @Inject(CIPHER) private readonly cipher: Cipher,
    @Inject(TOTP) private readonly totp: Totp,
    @Inject(TOKEN_GENERATOR) private readonly tokens: TokenGenerator,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async check(userId: string, rawCode: string): Promise<boolean> {
    const user = await this.users.findById(userId);
    const code = parseLoginCode(rawCode);
    if (!user || !hasTotp(user) || !code) return false;

    if (code.kind === 'recovery') {
      return this.users.spendRecoveryCode(userId, this.tokens.hash(code.canonical));
    }
    const secret = this.cipher.decrypt(user.totpSecretEncrypted, TOTP_SECRET_CONTEXT);
    const step = this.totp.matchStep(secret, code.code, this.clock.now());
    return step !== null && this.users.spendTotpStep(userId, step);
  }
}
