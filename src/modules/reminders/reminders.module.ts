import { Module } from '@nestjs/common';
import { CompanyModule } from '../company/company.module';
import { DeadlinesModule } from '../deadlines/deadlines.module';
import { IdentityModule } from '../identity/identity.module';
import { ENV } from '../../shared/infrastructure/config/config.module';
import type { Env } from '../../shared/infrastructure/config/env';
import { GetCalendarLink } from './application/get-calendar-link.use-case';
import { REMINDERS_CONFIG, type RemindersConfig } from './application/reminders-config';
import { SENT_REMINDER_REPOSITORY } from './application/ports/sent-reminder.repository';
import { RenewCalendarLink } from './application/renew-calendar-link.use-case';
import { SendDailyReminders } from './application/send-daily-reminders.use-case';
import { ViewCalendarFeed } from './application/view-calendar-feed.use-case';
import { PrismaSentReminderRepository } from './infrastructure/prisma-sent-reminder.repository';
import { CalendarController } from './presentation/calendar.controller';
import { JOBS_SECRET, JobSecretGuard } from './presentation/job-secret.guard';
import { JobsController } from './presentation/jobs.controller';

/** Reminders of the deadlines (PRD RF-14): the calendar feed and the daily e-mail. */
@Module({
  imports: [CompanyModule, DeadlinesModule, IdentityModule],
  controllers: [CalendarController, JobsController],
  providers: [
    GetCalendarLink,
    RenewCalendarLink,
    ViewCalendarFeed,
    SendDailyReminders,
    JobSecretGuard,
    { provide: SENT_REMINDER_REPOSITORY, useClass: PrismaSentReminderRepository },
    { provide: JOBS_SECRET, inject: [ENV], useFactory: (env: Env) => env.JOBS_SECRET },
    {
      provide: REMINDERS_CONFIG,
      inject: [ENV],
      useFactory: (env: Env): RemindersConfig => ({ apiUrl: env.API_URL, appUrl: env.APP_URL }),
    },
  ],
})
export class RemindersModule {}
