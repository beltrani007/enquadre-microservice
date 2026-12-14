import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../shared/application/clock';
import { DomainError } from '../../../shared/domain/domain-error';
import { monthRange } from '../../../shared/domain/months';
import { currentMonth, today } from '../../../shared/domain/time';
import { FindCompanyByCalendarToken } from '../../company/application/find-company-by-calendar-token.use-case';
import { ListDeadlines } from '../../deadlines/application/list-deadlines.use-case';
import { lastPlannedMonth } from '../../deadlines/application/planning-horizon';
import { calendarEvents, renderCalendar } from '../domain/calendar-feed';

/**
 * The public .ics feed (PRD RF-14): the deadlines of the next fifteen months,
 * generated on every fetch so it always follows the current settings.
 */
@Injectable()
export class ViewCalendarFeed {
  constructor(
    private readonly companies: FindCompanyByCalendarToken,
    private readonly deadlines: ListDeadlines,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(token: string): Promise<string> {
    const company = await this.companies.execute(token);
    if (!company) throw new DomainError('not_found', 'calendar_not_found');
    const now = this.clock.now();
    const day = today(now);
    const months = monthRange(currentMonth(now), lastPlannedMonth(day));
    const items = await this.deadlines.execute(company, months, day);
    return renderCalendar(calendarEvents(company.id, items), now);
  }
}
