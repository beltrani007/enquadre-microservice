import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { AccountModule } from './modules/account/account.module';
import { IdentityModule } from './modules/identity/identity.module';
import { CalculationsModule } from './modules/calculations/calculations.module';
import { RateLimitModule } from './shared/rate-limit.module';
import { SharedModule } from './shared/shared.module';
import { CompanyModule } from './modules/company/company.module';
import { ConfigModule, ENV } from './shared/infrastructure/config/config.module';
import type { Env } from './shared/infrastructure/config/env';
import { HealthController } from './shared/presentation/health.controller';
import { DeadlinesModule } from './modules/deadlines/deadlines.module';
import { InvoicesModule } from './modules/invoices/invoices.module';
import { MailModule } from './shared/infrastructure/mail/mail.module';
import { BookkeepingModule } from './modules/bookkeeping/bookkeeping.module';
import { RemindersModule } from './modules/reminders/reminders.module';
import { PatientsModule } from './modules/patients/patients.module';
import { PrismaModule } from './shared/infrastructure/prisma/prisma.module';

/** Strips the query string and the secret token from calendar feed URLs before logging. */
export function sanitizeLoggedUrl(url: string): string {
  const path = url.split('?')[0] ?? '';
  return path.replace(/\/calendar\/[^/]+\.ics$/, '/calendar/***.ics');
}

@Module({
  imports: [
    ConfigModule,
    LoggerModule.forRootAsync({
      inject: [ENV],
      useFactory: (env: Env) => ({
        pinoHttp: {
          level: env.LOG_LEVEL,
          // Never log request bodies, cookies or tokens (PRD RNF-03 and RNF-04).
          redact: {
            paths: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
            remove: true,
          },
          serializers: {
            req: (req: { id: unknown; method: string; url: string }) => ({
              id: req.id,
              method: req.method,
              url: sanitizeLoggedUrl(req.url),
            }),
          },
          autoLogging: { ignore: (req) => req.url === '/health' },
        },
      }),
    }),
    PrismaModule,
    SharedModule,
    MailModule,
    IdentityModule,
    // After the identity module: the rate limit counts per session.
    RateLimitModule,
    CompanyModule,
    PatientsModule,
    InvoicesModule,
    BookkeepingModule,
    DeadlinesModule,
    CalculationsModule,
    RemindersModule,
    AccountModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
