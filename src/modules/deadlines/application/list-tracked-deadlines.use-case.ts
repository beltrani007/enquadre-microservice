import { Injectable } from '@nestjs/common';
import { addDays, type IsoDate } from '../../../tax-engine';
import { trackedMonths, type DeadlineCompany, type DeadlineItem } from '../domain/deadline';
import { ListDeadlines } from './list-deadlines.use-case';

/** Deadlines from the month of the onboarding until `days` after today. */
@Injectable()
export class ListTrackedDeadlines {
  constructor(private readonly deadlines: ListDeadlines) {}

  execute(company: DeadlineCompany, today: IsoDate, days: number): Promise<DeadlineItem[]> {
    return this.deadlines.execute(company, trackedMonths(company, addDays(today, days)), today);
  }
}
