import { Inject, Injectable } from '@nestjs/common';
import type { CompanyRef } from '../../../shared/application/company-ref';
import { GetCalendarToken } from '../../company/application/get-calendar-token.use-case';
import { calendarLink, type CalendarLink } from '../domain/calendar-link';
import { REMINDERS_CONFIG, type RemindersConfig } from './reminders-config';

export type { CalendarLink };

/** The settings screen's calendar link, or null before the user creates one. */
@Injectable()
export class GetCalendarLink {
  constructor(
    private readonly tokens: GetCalendarToken,
    @Inject(REMINDERS_CONFIG) private readonly config: Pick<RemindersConfig, 'apiUrl'>,
  ) {}

  async execute(ref: CompanyRef): Promise<CalendarLink | null> {
    const token = await this.tokens.execute(ref.id);
    return token === null ? null : calendarLink(this.config.apiUrl, token);
  }
}
