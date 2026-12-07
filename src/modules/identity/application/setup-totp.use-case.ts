import { Inject, Injectable } from '@nestjs/common';
import { CIPHER, type Cipher } from '../../../shared/application/cipher';
import { DomainError } from '../../../shared/domain/domain-error';
import { TOTP_ISSUER, TOTP_SECRET_CONTEXT } from '../domain/totp-codes';
import { TOTP, type Totp } from './ports/totp';
import { USER_REPOSITORY, type UserRepository } from './ports/user.repository';

/** Starts (or restarts) the setup: a new secret, inactive until a code confirms it. */
@Injectable()
export class SetupTotp {
  constructor(
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    @Inject(CIPHER) private readonly cipher: Cipher,
    @Inject(TOTP) private readonly totp: Totp,
  ) {}

  async execute(userId: string): Promise<{ secret: string; otpauthUrl: string }> {
    const user = await this.users.findById(userId);
    if (!user) throw new DomainError('not_found', 'user_not_found');
    if (user.totpEnabledAt) throw new DomainError('conflict', 'totp_already_enabled');

    const secret = this.totp.generateSecret();
    await this.users.startTotpSetup(user.id, this.cipher.encrypt(secret, TOTP_SECRET_CONTEXT));
    return { secret, otpauthUrl: this.totp.otpauthUrl(secret, user.email, TOTP_ISSUER) };
  }
}
