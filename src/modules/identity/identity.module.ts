import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ENV } from '../../shared/infrastructure/config/config.module';
import type { Env } from '../../shared/infrastructure/config/env';
import { AcceptTerms } from './application/accept-terms.use-case';
import { AuthenticateSession } from './application/authenticate-session.use-case';
import { DisableTotp } from './application/disable-totp.use-case';
import { EnableTotp } from './application/enable-totp.use-case';
import { GetProfile } from './application/get-profile.use-case';
import { IDENTITY_CONFIG, type IdentityConfig } from './application/identity-config';
import { DeleteAccount } from './application/delete-account.use-case';
import { GetUserEmails } from './application/get-user-emails.use-case';
import { Logout } from './application/logout.use-case';
import { MAGIC_LINK_REPOSITORY } from './application/ports/magic-link.repository';
import { RECOVERY_CODE_GENERATOR } from './application/ports/recovery-code-generator';
import { SESSION_REPOSITORY } from './application/ports/session.repository';
import { TOTP } from './application/ports/totp';
import { USER_REPOSITORY } from './application/ports/user.repository';
import { RequestMagicLink } from './application/request-magic-link.use-case';
import { SetupTotp } from './application/setup-totp.use-case';
import { TotpCodeChecker } from './application/totp-code-checker';
import { VerifyMagicLink } from './application/verify-magic-link.use-case';
import { VerifyTotpLogin } from './application/verify-totp-login.use-case';
import { PrismaMagicLinkRepository } from './infrastructure/prisma-magic-link.repository';
import { PrismaSessionRepository } from './infrastructure/prisma-session.repository';
import { PrismaUserRepository } from './infrastructure/prisma-user.repository';
import { RandomRecoveryCodeGenerator } from './infrastructure/random-recovery-code-generator';
import { Rfc6238Totp } from './infrastructure/rfc6238-totp';
import { AccountController } from './presentation/account.controller';
import { AuthController } from './presentation/auth.controller';
import { HTTP_SESSION_OPTIONS, type HttpSessionOptions } from './presentation/http-session-options';
import { SessionGuard } from './presentation/session.guard';
import { TotpController } from './presentation/totp.controller';

/** Login without passwords: magic links, rolling sessions and optional TOTP. */
@Module({
  controllers: [AuthController, TotpController, AccountController],
  providers: [
    GetUserEmails,
    DeleteAccount,
    AcceptTerms,
    RequestMagicLink,
    VerifyMagicLink,
    AuthenticateSession,
    Logout,
    GetProfile,
    TotpCodeChecker,
    SetupTotp,
    EnableTotp,
    VerifyTotpLogin,
    DisableTotp,
    { provide: USER_REPOSITORY, useClass: PrismaUserRepository },
    { provide: SESSION_REPOSITORY, useClass: PrismaSessionRepository },
    { provide: MAGIC_LINK_REPOSITORY, useClass: PrismaMagicLinkRepository },
    { provide: TOTP, useClass: Rfc6238Totp },
    { provide: RECOVERY_CODE_GENERATOR, useClass: RandomRecoveryCodeGenerator },
    {
      provide: IDENTITY_CONFIG,
      inject: [ENV],
      useFactory: (env: Env): IdentityConfig => ({
        appUrl: env.APP_URL,
        magicLinksPerHour: env.MAGIC_LINKS_PER_HOUR,
      }),
    },
    {
      provide: HTTP_SESSION_OPTIONS,
      inject: [ENV],
      useFactory: (env: Env): HttpSessionOptions => ({
        secureCookie: env.NODE_ENV === 'production',
        allowBearer: env.NODE_ENV !== 'production',
      }),
    },
    { provide: APP_GUARD, useClass: SessionGuard },
  ],
  exports: [AcceptTerms, GetUserEmails],
})
export class IdentityModule {}
