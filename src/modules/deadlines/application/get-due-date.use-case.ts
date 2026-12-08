import { Injectable } from '@nestjs/common';
import type { DeadlineType, IsoDate, YearMonth } from '../../../tax-engine';
import { dueDateOf, type DeadlineCompany } from '../domain/deadline';

/** Due date of a monthly obligation, from the company settings. */
@Injectable()
export class GetDueDate {
  execute(company: DeadlineCompany, type: DeadlineType, month: YearMonth): IsoDate {
    return dueDateOf(company, type, month);
  }
}
