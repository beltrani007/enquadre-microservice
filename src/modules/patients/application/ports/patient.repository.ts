import type { Patient, PatientStatus } from '../../domain/patient';

export const PATIENT_REPOSITORY = Symbol('PATIENT_REPOSITORY');

export type NewPatient = Omit<Patient, 'id' | 'status' | 'erasedAt'>;
export type PatientUpdate = Partial<Omit<Patient, 'id' | 'companyId'>>;

/** Keeps the name, the CPF and the payer encrypted at rest; callers always see them in clear. */
export interface PatientRepository {
  /** Every patient of the company with one of `statuses` (all of them when omitted). */
  list(companyId: string, statuses?: readonly PatientStatus[]): Promise<Patient[]>;
  /** Null when the patient does not exist or belongs to another company. */
  find(companyId: string, id: string): Promise<Patient | null>;
  create(patient: NewPatient): Promise<Patient>;
  /** Null when the patient does not exist or belongs to another company. */
  update(companyId: string, id: string, patch: PatientUpdate): Promise<Patient | null>;
}
