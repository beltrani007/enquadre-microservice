import { Inject, Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/domain/domain-error';
import { USER_REPOSITORY, type UserRepository } from './ports/user.repository';
import { TotpCodeChecker } from './totp-code-checker';

@Injectable()
export class DisableTotp {
  constructor(
    private readonly checker: TotpCodeChecker,
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
  ) {}

  async execute(userId: string, code: string): Promise<void> {
    if (!(await this.checker.check(userId, code))) {
      throw new DomainError('invalid', 'invalid_totp_code');
    }
    await this.users.disableTotp(userId);
  }
}
