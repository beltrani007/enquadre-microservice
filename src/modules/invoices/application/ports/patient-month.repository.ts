import type { YearMonth } from '../../../../tax-engine';
import type { PatientMonth } from '../../domain/patient-month';

export const PATIENT_MONTH_REPOSITORY = Symbol('PATIENT_MONTH_REPOSITORY');

/** Patient months, always scoped by the company their patients belong to. */
export interface PatientMonthRepository {
  listByMonths(companyId: string, months: readonly YearMonth[]): Promise<PatientMonth[]>;
  /** Null when there is no row or the patient belongs to another company. */
  find(companyId: string, patientId: string, month: YearMonth): Promise<PatientMonth | null>;
  /** Adds the rows, skipping any that already exist. */
  addMany(rows: readonly PatientMonth[]): Promise<void>;
  /** Replaces an existing row. */
  save(row: PatientMonth): Promise<void>;
}
