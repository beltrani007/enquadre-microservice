import { DomainError } from '../../../shared/domain/domain-error';
import type { YearMonth } from '../../../tax-engine';

export type DocumentType = 'nfse' | 'nfse_receipt';

/** One patient in one month of the invoice checklist (PRD RF-10). */
export interface PatientMonth {
  patientId: string;
  month: YearMonth;
  sessions: number;
  /** The patient's fee when the month was opened: later changes do not reach it. */
  sessionFeeCents: number;
  invoiceIssuedAt: Date | null;
  invoiceNumber: string | null;
  receiptIssuedAt: Date | null;
}

/** What opening a month needs from an active patient. */
export interface BillablePatient {
  id: string;
  sessionFeeCents: number;
  defaultSessionsPerMonth: number;
  /** `YYYY-MM-DD`; the patient joins from its month. Null joins every month. */
  startDate: string | null;
}

export interface ChecklistPatch {
  sessions?: number | undefined;
  invoiceIssued?: boolean | undefined;
  invoiceNumber?: string | undefined;
  receiptIssued?: boolean | undefined;
}

export function totalCents(row: Pick<PatientMonth, 'sessions' | 'sessionFeeCents'>): number {
  return row.sessions * row.sessionFeeCents;
}

/**
 * Rows the month gets when it is opened: one per active patient still
 * without one and already started, with the default sessions and the current
 * fee as a snapshot.
 */
export function openingRows(
  month: YearMonth,
  existing: readonly PatientMonth[],
  active: readonly BillablePatient[],
): PatientMonth[] {
  const present = new Set(existing.filter((r) => r.month === month).map((r) => r.patientId));
  return active
    .filter((p) => !present.has(p.id) && (p.startDate === null || p.startDate.slice(0, 7) <= month))
    .map((p) => ({
      patientId: p.id,
      month,
      sessions: p.defaultSessionsPerMonth,
      sessionFeeCents: p.sessionFeeCents,
      invoiceIssuedAt: null,
      invoiceNumber: null,
      receiptIssuedAt: null,
    }));
}

/**
 * The fields an edit changes; ticking a document records when, unticking clears
 * it, the invoice number included.
 */
export function checklistChanges(
  documentType: DocumentType,
  patch: ChecklistPatch,
  now: Date,
): Partial<
  Pick<PatientMonth, 'sessions' | 'invoiceIssuedAt' | 'invoiceNumber' | 'receiptIssuedAt'>
> {
  if (patch.receiptIssued !== undefined && documentType !== 'nfse_receipt') {
    throw new DomainError('invalid', 'receipt_not_required');
  }
  return {
    ...(patch.sessions !== undefined ? { sessions: patch.sessions } : {}),
    ...(patch.invoiceIssued !== undefined
      ? { invoiceIssuedAt: patch.invoiceIssued ? now : null }
      : {}),
    ...(patch.invoiceNumber !== undefined ? { invoiceNumber: patch.invoiceNumber } : {}),
    ...(patch.invoiceIssued === false ? { invoiceNumber: null } : {}),
    ...(patch.receiptIssued !== undefined
      ? { receiptIssuedAt: patch.receiptIssued ? now : null }
      : {}),
  };
}

/** Revenue forecast per month: Σ sessions × fee (PRD RF-02). */
export function revenueByMonth(rows: readonly PatientMonth[]): Map<YearMonth, number> {
  const totals = new Map<YearMonth, number>();
  for (const row of rows) totals.set(row.month, (totals.get(row.month) ?? 0) + totalCents(row));
  return totals;
}
