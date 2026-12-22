import { DomainError } from '../../../shared/domain/domain-error';
import type { IsoDate } from '../../../tax-engine';
import { checkCpf } from './cpf';
import { nameProblem } from './name';

export type DocumentType = 'nfse' | 'nfse_receipt';
export type Frequency = 'weekly' | 'biweekly' | 'monthly' | 'occasional';
export type PatientStatus = 'active' | 'paused' | 'archived';
export type PatientFilter = 'current' | 'active' | 'paused' | 'archived' | 'all';

/** Who pays the sessions when it is not the patient, e.g. a parent; the invoice goes to them. */
export interface Payer {
  name: string;
  cpf: string | null;
}

/**
 * Only what the NFS-e, the health receipt and the DMED need: no clinical data
 * and no contact details (LGPD, art. 6, III). Name, CPF and payer are
 * personal data of the patient and stay encrypted at rest.
 */
export interface Patient {
  id: string;
  companyId: string;
  name: string;
  /** The 11 digits. */
  cpf: string | null;
  payer: Payer | null;
  /** The patient joins the checklist from this month; null joins every month. */
  startDate: IsoDate | null;
  frequency: Frequency | null;
  sessionFeeCents: number;
  defaultSessionsPerMonth: number;
  documentType: DocumentType;
  status: PatientStatus;
  /** When the personal data was erased; the months stay for the fiscal history. */
  erasedAt: Date | null;
}

/** The name an erased patient keeps in the checklists of past months. */
export const ERASED_NAME = 'Paciente removido';

const FILTERS: Record<PatientFilter, readonly PatientStatus[] | undefined> = {
  current: ['active', 'paused'],
  active: ['active'],
  paused: ['paused'],
  archived: ['archived'],
  all: undefined,
};

/** Statuses a filter shows; undefined shows every patient. */
export function statusesFor(filter: PatientFilter): readonly PatientStatus[] | undefined {
  return FILTERS[filter];
}

/**
 * The name as stored: trimmed, and refused when it looks like a CPF or an
 * e-mail. `field` goes in the error when it is not the patient's own name.
 */
export function checkName(raw: string, field?: string): string {
  const problem = nameProblem(raw);
  if (problem) {
    throw new DomainError('invalid', 'invalid_name', field ? { problem, field } : { problem });
  }
  return raw.trim();
}

/** The CPF digits, or null when none was given. */
export function checkOptionalCpf(raw: string | null | undefined, field: string): string | null {
  return raw === null || raw === undefined ? null : checkCpf(raw, field);
}

/** The payer as stored, or null when the patient pays. */
export function checkPayer(
  raw: { name: string; cpf?: string | null } | null | undefined,
): Payer | null {
  if (!raw) return null;
  return { name: checkName(raw.name, 'payer.name'), cpf: checkOptionalCpf(raw.cpf, 'payer.cpf') };
}

/** An erased patient's data cannot come back or change. */
export function assertNotErased(patient: Pick<Patient, 'erasedAt'>): void {
  if (patient.erasedAt) throw new DomainError('conflict', 'patient_erased');
}

/** What the invoice needs of whoever receives it: the payer when there is one. */
export interface InvoiceRecipient {
  name: string;
  cpf: string | null;
  payer: boolean;
}

export function invoiceRecipient(
  patient: Pick<Patient, 'name' | 'cpf' | 'payer'>,
): InvoiceRecipient {
  return patient.payer
    ? { name: patient.payer.name, cpf: patient.payer.cpf, payer: true }
    : { name: patient.name, cpf: patient.cpf, payer: false };
}

export function byName(a: Patient, b: Patient): number {
  return a.name.localeCompare(b.name, 'pt-BR');
}
