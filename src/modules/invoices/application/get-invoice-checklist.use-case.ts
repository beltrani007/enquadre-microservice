import { Inject, Injectable } from '@nestjs/common';
import type { YearMonth } from '../../../tax-engine';
import { ListPatients } from '../../patients/application/list-patients.use-case';
import { buildChecklist, checklistItem, type Checklist } from '../domain/checklist';
import { openingRows } from '../domain/patient-month';
import {
  PATIENT_MONTH_REPOSITORY,
  type PatientMonthRepository,
} from './ports/patient-month.repository';

/**
 * The checklist as it stands, without writing anything: active patients not
 * yet in the month show as the month would open them.
 */
@Injectable()
export class GetInvoiceChecklist {
  constructor(
    @Inject(PATIENT_MONTH_REPOSITORY) private readonly rows: PatientMonthRepository,
    private readonly patients: ListPatients,
  ) {}

  async execute(companyId: string, month: YearMonth): Promise<Checklist> {
    const [rows, patients] = await Promise.all([
      this.rows.listByMonths(companyId, [month]),
      this.patients.execute(companyId, 'all'),
    ]);
    const active = patients.filter((p) => p.status === 'active');
    const byId = new Map(patients.map((p) => [p.id, p]));
    const items = [...rows, ...openingRows(month, rows, active)].flatMap((row) => {
      const patient = byId.get(row.patientId);
      return patient ? [checklistItem(row, patient)] : [];
    });
    return buildChecklist(month, items);
  }
}
