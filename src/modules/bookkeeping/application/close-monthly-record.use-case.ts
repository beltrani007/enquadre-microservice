import { Inject, Injectable } from '@nestjs/common';
import type { CompanyRef } from '../../../shared/application/company-ref';
import type { YearMonth } from '../../../tax-engine';
import { closeRecord, emptyRecord } from '../domain/monthly-record';
import {
  MONTHLY_RECORD_REPOSITORY,
  type MonthlyRecordRepository,
} from './ports/monthly-record.repository';
import { ResolveMonthlyRecords } from './resolve-monthly-records.use-case';

/** Closes a month, freezing a forecast revenue; joins the caller's unit of work. */
@Injectable()
export class CloseMonthlyRecord {
  constructor(
    @Inject(MONTHLY_RECORD_REPOSITORY) private readonly records: MonthlyRecordRepository,
    private readonly resolve: ResolveMonthlyRecords,
  ) {}

  async execute(company: CompanyRef, month: YearMonth, closedAt: Date): Promise<void> {
    const [record, [resolved]] = await Promise.all([
      this.records.find(company.id, month),
      this.resolve.execute(company, [month]),
    ]);
    const current = record ?? emptyRecord(company.id, month);
    await this.records.save(closeRecord(current, resolved!, closedAt));
  }
}
