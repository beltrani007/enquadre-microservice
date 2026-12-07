import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../shared/application/clock';
import type { CompanyRef } from '../../../shared/application/company-ref';
import { assertMonthInRange } from '../../../shared/domain/months';
import { currentMonth } from '../../../shared/domain/time';
import type { YearMonth } from '../../../tax-engine';
import {
  applyUpdate,
  emptyRecord,
  type MonthlyRecordUpdate,
  type ResolvedMonth,
} from '../domain/monthly-record';
import {
  MONTHLY_RECORD_REPOSITORY,
  type MonthlyRecordRepository,
} from './ports/monthly-record.repository';
import { AssertMonthOpen } from './assert-month-open.use-case';
import { ResolveMonthlyRecords } from './resolve-monthly-records.use-case';

/** Corrects a month that has started: revenue, pró-labore, other payroll and the actual DAS. */
@Injectable()
export class UpdateMonthlyRecord {
  constructor(
    @Inject(MONTHLY_RECORD_REPOSITORY) private readonly records: MonthlyRecordRepository,
    private readonly assertOpen: AssertMonthOpen,
    private readonly resolve: ResolveMonthlyRecords,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(
    company: CompanyRef,
    month: YearMonth,
    update: MonthlyRecordUpdate,
  ): Promise<ResolvedMonth> {
    assertMonthInRange(month, company.activityStartMonth, currentMonth(this.clock.now()));
    await this.assertOpen.execute(company.id, month);
    const record = await this.records.find(company.id, month);
    await this.records.save(applyUpdate(record ?? emptyRecord(company.id, month), update));
    const [resolved] = await this.resolve.execute(company, [month]);
    return resolved!;
  }
}
