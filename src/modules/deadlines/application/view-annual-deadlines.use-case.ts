import { Inject, Injectable } from '@nestjs/common';
import type { CompanyRef } from '../../../shared/application/company-ref';
import { CLOCK, type Clock } from '../../../shared/application/clock';
import { DomainError } from '../../../shared/domain/domain-error';
import { monthRange } from '../../../shared/domain/months';
import { today } from '../../../shared/domain/time';
import { GetCompany } from '../../company/application/get-company.use-case';
import { annualOnly, deadlinesIn, withDetails, type DeadlineDetail } from '../domain/deadline';
import {
  OBLIGATION_STATUS_REPOSITORY,
  type ObligationStatusRepository,
} from './ports/obligation-status.repository';

export interface AnnualDeadlines {
  year: number;
  items: DeadlineDetail[];
}

/** Deadlines screen: the annual obligations (DMED, DEFIS) due in a year, this year by default. */
@Injectable()
export class ViewAnnualDeadlines {
  constructor(
    private readonly companies: GetCompany,
    @Inject(OBLIGATION_STATUS_REPOSITORY) private readonly statuses: ObligationStatusRepository,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(ref: CompanyRef, year?: number): Promise<AnnualDeadlines> {
    const day = today(this.clock.now());
    const allowed = {
      from: Number(ref.activityStartMonth.slice(0, 4)),
      to: Number(day.slice(0, 4)) + 1,
    };
    const wanted = year ?? Number(day.slice(0, 4));
    if (!Number.isInteger(wanted) || wanted < allowed.from || wanted > allowed.to) {
      throw new DomainError('invalid', 'invalid_year', { allowed });
    }
    const company = await this.companies.execute(ref.id);
    const deadlines = annualOnly(deadlinesIn(company, monthRange(`${wanted}-01`, `${wanted}-12`)));
    const done = await this.statuses.findDone(company.id, deadlines);
    return { year: wanted, items: withDetails(deadlines, done, day) };
  }
}
