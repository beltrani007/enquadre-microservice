import { DomainError } from '../../../shared/domain/domain-error';
import type { InvoiceMode, IsoDate, YearMonth } from '../../../tax-engine';

export interface CompanySettings {
  /** Fator R target for the minimum pró-labore: 0.28 to 0.30. */
  factorRTarget: number;
  includeCppInPayroll: boolean;
  /** Day of the month the pró-labore is paid (1 to 28). */
  proLaboreDay: number;
  invoiceMode: InvoiceMode;
  /** Only in the fixed-day mode (PRD RF-11). */
  invoiceDay: number | null;
  irrfDependents: number;
  emailReminders: boolean;
}

export interface Company extends CompanySettings {
  id: string;
  userId: string;
  tradeName: string;
  activityStart: IsoDate;
  /** When the onboarding happened; deadlines are tracked from that month on. */
  createdAt: Date;
}

export const DEFAULT_SETTINGS: CompanySettings = {
  factorRTarget: 0.28,
  includeCppInPayroll: false,
  proLaboreDay: 5,
  invoiceMode: 'last_business_day',
  invoiceDay: null,
  irrfDependents: 0,
  emailReminders: true,
};

/** The invoice day exists only in the fixed-day mode, where it is required. */
export function resolveInvoiceDay(
  mode: InvoiceMode,
  day: number | null | undefined,
): number | null {
  if (mode !== 'fixed_day') return null;
  if (day == null) throw new DomainError('invalid', 'invoice_day_required');
  return day;
}

export function activityStartMonth(company: Pick<Company, 'activityStart'>): YearMonth {
  return company.activityStart.slice(0, 7);
}
