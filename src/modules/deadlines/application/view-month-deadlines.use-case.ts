import { Inject, Injectable } from '@nestjs/common';
import type { CompanyRef } from '../../../shared/application/company-ref';
import { CLOCK, type Clock } from '../../../shared/application/clock';
import { assertMonthInRange } from '../../../shared/domain/months';
import { today } from '../../../shared/domain/time';
import type { YearMonth } from '../../../tax-engine';
import { GetCompany } from '../../company/application/get-company.use-case';
import {
  deadlinesIn,
  lastPlannedMonth,
  withDetails,
  type DeadlineDetail,
} from '../domain/deadline';
import {
  OBLIGATION_STATUS_REPOSITORY,
  type ObligationStatusRepository,
} from './ports/obligation-status.repository';

export type { DeadlineDetail };

export interface MonthDeadlines {
  month: YearMonth;
  items: DeadlineDetail[];
}

/** Deadlines screen: what is due in a month, from the activity start to the planning horizon. */
@Injectable()
export class ViewMonthDeadlines {
  constructor(
    private readonly companies: GetCompany,
    @Inject(OBLIGATION_STATUS_REPOSITORY) private readonly statuses: ObligationStatusRepository,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(ref: CompanyRef, month: YearMonth): Promise<MonthDeadlines> {
    const day = today(this.clock.now());
    assertMonthInRange(month, ref.activityStartMonth, lastPlannedMonth(day));
    const company = await this.companies.execute(ref.id);
    const deadlines = deadlinesIn(company, [month]);
    const done = await this.statuses.findDone(company.id, deadlines);
    return { month, items: withDetails(deadlines, done, day) };
  }
}
