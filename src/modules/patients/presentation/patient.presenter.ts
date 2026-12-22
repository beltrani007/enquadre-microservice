import type { IsoDate } from '../../../tax-engine';
import { maskCpf } from '../domain/cpf';
import type {
  DocumentType,
  Frequency,
  InvoiceRecipient,
  Patient,
  PatientStatus,
} from '../domain/patient';

export interface PatientResponse {
  id: string;
  name: string;
  /** Only the mask: the full CPF is in the invoice recipient alone. */
  cpfMasked: string | null;
  payer: { name: string; cpfMasked: string | null } | null;
  startDate: IsoDate | null;
  frequency: Frequency | null;
  sessionFeeCents: number;
  defaultSessionsPerMonth: number;
  documentType: DocumentType;
  status: PatientStatus;
  erasedAt: string | null;
}

const masked = (cpf: string | null) => (cpf === null ? null : maskCpf(cpf));

/** Personal data leaves the backend only in responses to the logged-in user. */
export function presentPatient(patient: Patient): PatientResponse {
  return {
    id: patient.id,
    name: patient.name,
    cpfMasked: masked(patient.cpf),
    payer: patient.payer
      ? { name: patient.payer.name, cpfMasked: masked(patient.payer.cpf) }
      : null,
    startDate: patient.startDate,
    frequency: patient.frequency,
    sessionFeeCents: patient.sessionFeeCents,
    defaultSessionsPerMonth: patient.defaultSessionsPerMonth,
    documentType: patient.documentType,
    status: patient.status,
    erasedAt: patient.erasedAt?.toISOString() ?? null,
  };
}

export type InvoiceRecipientResponse = InvoiceRecipient;

export function presentInvoiceRecipient(recipient: InvoiceRecipient): InvoiceRecipientResponse {
  return { name: recipient.name, cpf: recipient.cpf, payer: recipient.payer };
}
