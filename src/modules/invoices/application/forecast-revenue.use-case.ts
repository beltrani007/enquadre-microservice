import { Inject, Injectable } from '@nestjs/common';
import type { YearMonth } from '../../../tax-engine';
import { ListPatients } from '../../patients/application/list-patients.use-case';
import { openingRows, revenueByMonth } from '../domain/patient-month';
import {
  PATIENT_MONTH_REPOSITORY,
  type PatientMonthRepository,
} from './ports/patient-month.repository';

/** Revenue forecast from the checklists of the given months, without writing anything. */
@Injectable()
export class ForecastRevenue {
  constructor(
    @Inject(PATIENT_MONTH_REPOSITORY) private readonly rows: PatientMonthRepository,
    private readonly patients: ListPatients,
  ) {}

  /**
   * Months without rows have no forecast, except `projected` (usually the
   * current month), which also counts the active patients it would open with.
   */
  async execute(
    companyId: string,
    months: readonly YearMonth[],
    projected?: YearMonth,
  ): Promise<Map<YearMonth, number>> {
    const rows = await this.rows.listByMonths(companyId, months);
    if (projected === undefined || !months.includes(projected)) return revenueByMonth(rows);
    const active = await this.patients.execute(companyId, 'active');
    return revenueByMonth([...rows, ...openingRows(projected, rows, active)]);
  }
}
