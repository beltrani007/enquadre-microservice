import { Inject, Injectable } from '@nestjs/common';
import type { IsoDate, YearMonth } from '../../../tax-engine';
import {
  deadlinesIn,
  withStatus,
  type DeadlineCompany,
  type DeadlineItem,
} from '../domain/deadline';
import {
  OBLIGATION_STATUS_REPOSITORY,
  type ObligationStatusRepository,
} from './ports/obligation-status.repository';

export type { DeadlineCompany, DeadlineItem };

/** Deadlines due in the given months, sorted by due date. */
@Injectable()
export class ListDeadlines {
  constructor(
    @Inject(OBLIGATION_STATUS_REPOSITORY) private readonly statuses: ObligationStatusRepository,
  ) {}

  async execute(
    company: DeadlineCompany,
    months: readonly YearMonth[],
    today: IsoDate,
  ): Promise<DeadlineItem[]> {
    const deadlines = deadlinesIn(company, months);
    if (deadlines.length === 0) return [];
    const done = await this.statuses.findDone(company.id, deadlines);
    return withStatus(deadlines, done, today);
  }
}
