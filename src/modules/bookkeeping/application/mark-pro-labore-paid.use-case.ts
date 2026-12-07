import { Inject, Injectable } from '@nestjs/common';
import type { YearMonth } from '../../../tax-engine';
import { emptyRecord, markProLaborePaid } from '../domain/monthly-record';
import {
  MONTHLY_RECORD_REPOSITORY,
  type MonthlyRecordRepository,
} from './ports/monthly-record.repository';

/** Records the pró-labore paid in a month; joins the caller's unit of work. */
@Injectable()
export class MarkProLaborePaid {
  constructor(
    @Inject(MONTHLY_RECORD_REPOSITORY) private readonly records: MonthlyRecordRepository,
  ) {}

  async execute(
    companyId: string,
    month: YearMonth,
    amountCents: number,
    paidAt: Date,
  ): Promise<void> {
    const record = (await this.records.find(companyId, month)) ?? emptyRecord(companyId, month);
    await this.records.save(markProLaborePaid(record, amountCents, paidAt));
  }
}
