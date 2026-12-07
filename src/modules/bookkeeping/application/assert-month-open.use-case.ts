import { Inject, Injectable } from '@nestjs/common';
import type { YearMonth } from '../../../tax-engine';
import { assertOpen } from '../domain/monthly-record';
import {
  MONTHLY_RECORD_REPOSITORY,
  type MonthlyRecordRepository,
} from './ports/monthly-record.repository';

/** Throws `month_closed` when the month was closed, so nothing in it changes. */
@Injectable()
export class AssertMonthOpen {
  constructor(
    @Inject(MONTHLY_RECORD_REPOSITORY) private readonly records: MonthlyRecordRepository,
  ) {}

  async execute(companyId: string, month: YearMonth): Promise<void> {
    assertOpen(await this.records.find(companyId, month));
  }
}
