import { Inject, Injectable } from '@nestjs/common';
import type { AuthContext } from '../../../shared/application/auth-context';
import { DomainError } from '../../../shared/domain/domain-error';
import { MAX_MFA_FAILURES } from '../domain/session-policy';
import { SESSION_REPOSITORY, type SessionRepository } from './ports/session.repository';
import { TotpCodeChecker } from './totp-code-checker';

/** Completes a pending login with a TOTP or recovery code; 5 wrong codes end the session. */
@Injectable()
export class VerifyTotpLogin {
  constructor(
    private readonly checker: TotpCodeChecker,
    @Inject(SESSION_REPOSITORY) private readonly sessions: SessionRepository,
  ) {}

  async execute(auth: AuthContext, code: string): Promise<void> {
    if (!auth.mfaPending) throw new DomainError('conflict', 'mfa_not_pending');
    if (await this.checker.check(auth.userId, code)) {
      await this.sessions.completeMfa(auth.sessionId);
      return;
    }
    const failures = await this.sessions.recordMfaFailure(auth.sessionId);
    if (failures >= MAX_MFA_FAILURES) await this.sessions.delete(auth.sessionId);
    throw new DomainError('unauthorized', 'invalid_totp_code');
  }
}
