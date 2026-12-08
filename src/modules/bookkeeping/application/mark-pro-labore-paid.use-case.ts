import { Inject, Injectable } from '@nestjs/common';
import type { YearMonth } from '../../../tax-engine';
import { proLaborePaidChanges } from '../domain/monthly-record';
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

  execute(companyId: string, month: YearMonth, amountCents: number, paidAt: Date): Promise<void> {
    return this.records.upsert(companyId, month, proLaborePaidChanges(amountCents, paidAt));
  }
}
