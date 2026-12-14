import { Inject, Injectable } from '@nestjs/common';
import type { AuthContext } from '../../../shared/application/auth-context';
import { CLOCK, type Clock } from '../../../shared/application/clock';
import { DomainError } from '../../../shared/domain/domain-error';
import { isRecentLogin, MAX_LOGIN_AGE_MINUTES } from '../domain/reauthentication';
import { hasTotp } from '../domain/user';
import { USER_REPOSITORY, type UserRepository } from './ports/user.repository';
import { TotpCodeChecker } from './totp-code-checker';

/**
 * Deletes the account for real, at once (PRD RNF-03). It needs proof that the
 * user is at the keyboard: a TOTP or recovery code, or a magic link login from
 * the last 15 minutes. A code that is sent must be valid.
 */
@Injectable()
export class DeleteAccount {
  constructor(
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    private readonly codes: TotpCodeChecker,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(auth: AuthContext, code?: string): Promise<void> {
    const user = await this.users.findById(auth.userId);
    if (!user) throw new DomainError('not_found', 'user_not_found');

    if (code !== undefined) {
      if (!(await this.codes.check(user.id, code))) {
        throw new DomainError('forbidden', 'invalid_code');
      }
    } else if (!isRecentLogin(auth.authenticatedAt, this.clock.now())) {
      throw new DomainError('forbidden', 'reauthentication_required', {
        methods: hasTotp(user) ? ['totp', 'magic_link'] : ['magic_link'],
        maxLoginAgeMinutes: MAX_LOGIN_AGE_MINUTES,
      });
    }
    await this.users.delete(user.id);
  }
}
