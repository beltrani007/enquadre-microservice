import type { Patient, PatientStatus } from '../../domain/patient';

export const PATIENT_REPOSITORY = Symbol('PATIENT_REPOSITORY');

export type NewPatient = Omit<Patient, 'id' | 'status'>;
export type PatientUpdate = Partial<Omit<Patient, 'id' | 'companyId'>>;

/** Keeps nicknames encrypted at rest; callers always see them in clear. */
export interface PatientRepository {
  /** Every patient of the company with one of `statuses` (all of them when omitted). */
  list(companyId: string, statuses?: readonly PatientStatus[]): Promise<Patient[]>;
  create(patient: NewPatient): Promise<Patient>;
  /** Null when the patient does not exist or belongs to another company. */
  update(companyId: string, id: string, patch: PatientUpdate): Promise<Patient | null>;
}
