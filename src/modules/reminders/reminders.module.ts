import { Module } from '@nestjs/common';
import { CompanyModule } from '../company/company.module';
import { DeadlinesModule } from '../deadlines/deadlines.module';
import { ENV } from '../../shared/infrastructure/config/config.module';
import type { Env } from '../../shared/infrastructure/config/env';
import { GetCalendarLink } from './application/get-calendar-link.use-case';
import { REMINDERS_CONFIG, type RemindersConfig } from './application/reminders-config';
import { RenewCalendarLink } from './application/renew-calendar-link.use-case';
import { ViewCalendarFeed } from './application/view-calendar-feed.use-case';
import { CalendarController } from './presentation/calendar.controller';

/** Reminders of the deadlines (PRD RF-14): the calendar feed and the daily e-mail. */
@Module({
  imports: [CompanyModule, DeadlinesModule],
  controllers: [CalendarController],
  providers: [
    GetCalendarLink,
    RenewCalendarLink,
    ViewCalendarFeed,
    {
      provide: REMINDERS_CONFIG,
      inject: [ENV],
      useFactory: (env: Env): RemindersConfig => ({ apiUrl: env.API_URL }),
    },
  ],
})
export class RemindersModule {}
