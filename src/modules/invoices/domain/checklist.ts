import type { YearMonth } from '../../../tax-engine';
import { totalCents, type DocumentType, type PatientMonth } from './patient-month';

/** What the checklist shows of a patient. */
export interface ChecklistPatient {
  id: string;
  name: string;
  documentType: DocumentType;
}

export interface ChecklistItem {
  patientId: string;
  name: string;
  documentType: DocumentType;
  sessions: number;
  sessionFeeCents: number;
  totalCents: number;
  invoiceIssuedAt: Date | null;
  invoiceNumber: string | null;
  receiptIssuedAt: Date | null;
}

export interface Checklist {
  month: YearMonth;
  totalCents: number;
  pendingInvoices: number;
  pendingReceipts: number;
  items: ChecklistItem[];
}

export function checklistItem(row: PatientMonth, patient: ChecklistPatient): ChecklistItem {
  return {
    patientId: row.patientId,
    name: patient.name,
    documentType: patient.documentType,
    sessions: row.sessions,
    sessionFeeCents: row.sessionFeeCents,
    totalCents: totalCents(row),
    invoiceIssuedAt: row.invoiceIssuedAt,
    invoiceNumber: row.invoiceNumber,
    receiptIssuedAt: row.receiptIssuedAt,
  };
}

/** The month's items by name, the total and what is still to issue. */
export function buildChecklist(month: YearMonth, items: readonly ChecklistItem[]): Checklist {
  const sorted = [...items].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  // A month without sessions has nothing to issue.
  const billable = sorted.filter((i) => i.sessions > 0);
  return {
    month,
    totalCents: sorted.reduce((sum, i) => sum + i.totalCents, 0),
    pendingInvoices: billable.filter((i) => !i.invoiceIssuedAt).length,
    pendingReceipts: billable.filter((i) => i.documentType === 'nfse_receipt' && !i.receiptIssuedAt)
      .length,
    items: sorted,
  };
}
