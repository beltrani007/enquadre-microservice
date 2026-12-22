import type { DocumentType, Patient, PatientStatus } from '../domain/patient';

export interface PatientResponse {
  id: string;
  name: string;
  sessionFeeCents: number;
  defaultSessionsPerMonth: number;
  documentType: DocumentType;
  status: PatientStatus;
}

/** Names leave the backend only in responses to the logged-in user. */
export function presentPatient(patient: Patient): PatientResponse {
  return {
    id: patient.id,
    name: patient.name,
    sessionFeeCents: patient.sessionFeeCents,
    defaultSessionsPerMonth: patient.defaultSessionsPerMonth,
    documentType: patient.documentType,
    status: patient.status,
  };
}
