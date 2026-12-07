import { Inject, Injectable } from '@nestjs/common';
import type { YearMonth } from '../../../tax-engine';
import { emptyRecord } from '../domain/monthly-record';
import {
  MONTHLY_RECORD_REPOSITORY,
  type MonthlyRecordRepository,
} from './ports/monthly-record.repository';

/** A month before the onboarding, as the user reported it (PRD RF-01). */
export interface ReportedMonth {
  month: YearMonth;
  revenueCents: number;
  proLaboreCents: number;
  otherPayrollCents: number;
  actualDasCents: number | null;
}

/** Stores the months reported at the onboarding; joins the onboarding's unit of work. */
@Injectable()
export class ImportHistory {
  constructor(
    @Inject(MONTHLY_RECORD_REPOSITORY) private readonly records: MonthlyRecordRepository,
  ) {}

  async import(companyId: string, months: readonly ReportedMonth[]): Promise<void> {
    if (months.length === 0) return;
    await this.records.addMany(
      months.map((m) => ({ ...emptyRecord(companyId, m.month), ...m, revenueSource: 'reported' })),
    );
  }
}
