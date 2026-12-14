import { Inject, Injectable } from '@nestjs/common';
import type { CompanyRef } from '../../../shared/application/company-ref';
import { RenewCalendarToken } from '../../company/application/renew-calendar-token.use-case';
import { calendarLink, type CalendarLink } from '../domain/calendar-link';
import { REMINDERS_CONFIG, type RemindersConfig } from './reminders-config';

/** Creates the calendar link, or replaces it so the previous one stops working. */
@Injectable()
export class RenewCalendarLink {
  constructor(
    private readonly tokens: RenewCalendarToken,
    @Inject(REMINDERS_CONFIG) private readonly config: Pick<RemindersConfig, 'apiUrl'>,
  ) {}

  async execute(ref: CompanyRef): Promise<CalendarLink> {
    return calendarLink(this.config.apiUrl, await this.tokens.execute(ref.id));
  }
}
