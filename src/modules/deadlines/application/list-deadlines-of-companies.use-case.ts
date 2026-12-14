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
  type ObligationRef,
  type ObligationStatusRepository,
} from './ports/obligation-status.repository';

/** The deadlines of many companies in the months, with one query for their marks. */
@Injectable()
export class ListDeadlinesOfCompanies {
  constructor(
    @Inject(OBLIGATION_STATUS_REPOSITORY) private readonly statuses: ObligationStatusRepository,
  ) {}

  async execute(
    companies: readonly DeadlineCompany[],
    months: readonly YearMonth[],
    today: IsoDate,
  ): Promise<Map<string, DeadlineItem[]>> {
    const deadlines = new Map(companies.map((c) => [c.id, deadlinesIn(c, months)]));
    const refs = new Map<string, ObligationRef>();
    for (const list of deadlines.values()) {
      for (const d of list) refs.set(`${d.type}:${d.reference}`, d);
    }
    const done = await this.statuses.findDoneOfCompanies([...deadlines.keys()], [...refs.values()]);
    return new Map(
      [...deadlines].map(([id, list]) => [
        id,
        withStatus(
          list,
          done.filter((s) => s.companyId === id),
          today,
        ),
      ]),
    );
  }
}
