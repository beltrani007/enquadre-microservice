import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { AuthModule } from './auth/auth.module';
import { CalculationsModule } from './calculations/calculations.module';
import { CommonModule } from './common/common.module';
import { CompanyModule } from './company/company.module';
import { ConfigModule, ENV } from './config/config.module';
import type { Env } from './config/env';
import { HealthController } from './health/health.controller';
import { InvoicesModule } from './invoices/invoices.module';
import { MailModule } from './mail/mail.module';
import { MonthlyRecordsModule } from './monthly-records/monthly-records.module';
import { PatientsModule } from './patients/patients.module';
import { PrismaModule } from './prisma/prisma.module';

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
    CommonModule,
    MailModule,
    AuthModule,
    CompanyModule,
    PatientsModule,
    InvoicesModule,
    MonthlyRecordsModule,
    CalculationsModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
