import { Inject, Injectable } from '@nestjs/common';
import { CIPHER, type Cipher } from '../../../shared/application/cipher';
import { CLOCK, type Clock } from '../../../shared/application/clock';
import { TOKEN_GENERATOR, type TokenGenerator } from '../../../shared/application/token-generator';
import { DomainError } from '../../../shared/domain/domain-error';
import {
  RECOVERY_CODE_COUNT,
  TOTP_SECRET_CONTEXT,
  canonicalRecoveryCode,
} from '../domain/totp-codes';
import {
  RECOVERY_CODE_GENERATOR,
  type RecoveryCodeGenerator,
} from './ports/recovery-code-generator';
import { TOTP, type Totp } from './ports/totp';
import { USER_REPOSITORY, type UserRepository } from './ports/user.repository';

/** Turns TOTP on once a code from the new secret is valid; returns the 10 recovery codes. */
@Injectable()
export class EnableTotp {
  constructor(
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    @Inject(CIPHER) private readonly cipher: Cipher,
    @Inject(TOTP) private readonly totp: Totp,
    @Inject(RECOVERY_CODE_GENERATOR) private readonly recoveryCodes: RecoveryCodeGenerator,
    @Inject(TOKEN_GENERATOR) private readonly tokens: TokenGenerator,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(userId: string, code: string): Promise<{ recoveryCodes: string[] }> {
    const user = await this.users.findById(userId);
    if (!user || user.totpEnabledAt || !user.totpSecretEncrypted) {
      throw new DomainError('conflict', 'totp_setup_not_started');
    }
    const secret = this.cipher.decrypt(user.totpSecretEncrypted, TOTP_SECRET_CONTEXT);
    const step = this.totp.matchStep(secret, code.trim(), this.clock.now());
    if (step === null) throw new DomainError('invalid', 'invalid_totp_code');

    const recoveryCodes = Array.from({ length: RECOVERY_CODE_COUNT }, () =>
      this.recoveryCodes.generate(),
    );
    await this.users.enableTotp(user.id, {
      enabledAt: this.clock.now(),
      lastUsedStep: step,
      recoveryCodeHashes: recoveryCodes.map((c) => this.tokens.hash(canonicalRecoveryCode(c))),
    });
    return { recoveryCodes };
  }
}
