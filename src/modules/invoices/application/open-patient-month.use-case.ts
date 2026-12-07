import { Inject, Injectable } from '@nestjs/common';
import type { YearMonth } from '../../../tax-engine';
import { ListPatients } from '../../patients/application/list-patients.use-case';
import { openingRows } from '../domain/patient-month';
import {
  PATIENT_MONTH_REPOSITORY,
  type PatientMonthRepository,
} from './ports/patient-month.repository';

/**
 * Opens a month: every active patient without a row gets one, with the fee of
 * today frozen in it. Idempotent, so patients added later join on the next call.
 */
@Injectable()
export class OpenPatientMonth {
  constructor(
    @Inject(PATIENT_MONTH_REPOSITORY) private readonly rows: PatientMonthRepository,
    private readonly patients: ListPatients,
  ) {}

  async execute(companyId: string, month: YearMonth): Promise<void> {
    const [existing, active] = await Promise.all([
      this.rows.listByMonths(companyId, [month]),
      this.patients.execute(companyId, 'active'),
    ]);
    const missing = openingRows(month, existing, active);
    if (missing.length > 0) await this.rows.addMany(missing);
  }
}
