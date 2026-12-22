import type { YearMonth } from '../../../tax-engine';
import type { Checklist, ChecklistItem } from '../domain/checklist';
import type { DocumentType } from '../domain/patient-month';

export interface ChecklistItemResponse {
  patientId: string;
  name: string;
  documentType: DocumentType;
  sessions: number;
  sessionFeeCents: number;
  totalCents: number;
  invoiceIssuedAt: string | null;
  invoiceNumber: string | null;
  receiptIssuedAt: string | null;
}

export interface ChecklistResponse {
  month: YearMonth;
  totalCents: number;
  pendingInvoices: number;
  pendingReceipts: number;
  items: ChecklistItemResponse[];
}

export function presentChecklistItem(item: ChecklistItem): ChecklistItemResponse {
  return {
    patientId: item.patientId,
    name: item.name,
    documentType: item.documentType,
    sessions: item.sessions,
    sessionFeeCents: item.sessionFeeCents,
    totalCents: item.totalCents,
    invoiceIssuedAt: item.invoiceIssuedAt?.toISOString() ?? null,
    invoiceNumber: item.invoiceNumber,
    receiptIssuedAt: item.receiptIssuedAt?.toISOString() ?? null,
  };
}

export function presentChecklist(checklist: Checklist): ChecklistResponse {
  return {
    month: checklist.month,
    totalCents: checklist.totalCents,
    pendingInvoices: checklist.pendingInvoices,
    pendingReceipts: checklist.pendingReceipts,
    items: checklist.items.map(presentChecklistItem),
  };
}
