import { DomainError } from '../../../shared/domain/domain-error';
import { monthRange } from '../../../shared/domain/months';
import { addMonths, compareYearMonths, type YearMonth } from '../../../tax-engine';

export type RevenueSource = 'reported' | 'patients';

/** What the company recorded for one month (PRD RF-01). */
export interface MonthlyRecord {
  companyId: string;
  month: YearMonth;
  /** Null follows the patients forecast; a closed month keeps it frozen here. */
  revenueCents: number | null;
  revenueSource: RevenueSource;
  proLaboreCents: number | null;
  otherPayrollCents: number;
  actualDasCents: number | null;
  proLaborePaidAt: Date | null;
  closedAt: Date | null;
}

export interface MonthlyRecordUpdate {
  /** null goes back to the patients forecast. */
  revenueCents?: number | null | undefined;
  proLaboreCents?: number | null | undefined;
  otherPayrollCents?: number | undefined;
  actualDasCents?: number | null | undefined;
}

/** A month as the screens and the calculations see it. */
export interface ResolvedMonth {
  month: YearMonth;
  /** Revenue used by the calculations: the stored one, else the patients forecast. */
  revenueCents: number | null;
  revenueSource: RevenueSource | null;
  reportedRevenueCents: number | null;
  patientsRevenueCents: number | null;
  proLaboreCents: number | null;
  otherPayrollCents: number;
  actualDasCents: number | null;
  proLaborePaidAt: Date | null;
  closedAt: Date | null;
}

export const MAX_RANGE_MONTHS = 36;

export function emptyRecord(companyId: string, month: YearMonth): MonthlyRecord {
  return {
    companyId,
    month,
    revenueCents: null,
    revenueSource: 'reported',
    proLaboreCents: null,
    otherPayrollCents: 0,
    actualDasCents: null,
    proLaborePaidAt: null,
    closedAt: null,
  };
}

/** Throws `month_closed` when the month was closed on the closing screen. */
export function assertOpen(record: Pick<MonthlyRecord, 'closedAt'> | null): void {
  if (record?.closedAt) throw new DomainError('conflict', 'month_closed');
}

/** The fields a correction changes; an omitted field keeps its value. */
export function updateChanges(
  update: MonthlyRecordUpdate,
): Partial<Omit<MonthlyRecord, 'companyId' | 'month'>> {
  return {
    ...(update.revenueCents !== undefined
      ? {
          revenueCents: update.revenueCents,
          revenueSource: update.revenueCents === null ? 'patients' : 'reported',
        }
      : {}),
    ...(update.proLaboreCents !== undefined ? { proLaboreCents: update.proLaboreCents } : {}),
    ...(update.otherPayrollCents !== undefined
      ? { otherPayrollCents: update.otherPayrollCents }
      : {}),
    ...(update.actualDasCents !== undefined ? { actualDasCents: update.actualDasCents } : {}),
  };
}

export function resolveMonth(
  month: YearMonth,
  record: MonthlyRecord | undefined,
  patientsRevenueCents: number | null,
): ResolvedMonth {
  // A closed month keeps its forecast frozen in revenueCents, with the source "patients".
  const stored = record?.revenueCents ?? null;
  const revenueSource =
    stored !== null
      ? (record?.revenueSource ?? 'reported')
      : patientsRevenueCents !== null
        ? 'patients'
        : null;
  return {
    month,
    revenueCents: stored ?? patientsRevenueCents,
    revenueSource,
    reportedRevenueCents: revenueSource === 'reported' ? stored : null,
    patientsRevenueCents,
    proLaboreCents: record?.proLaboreCents ?? null,
    otherPayrollCents: record?.otherPayrollCents ?? 0,
    actualDasCents: record?.actualDasCents ?? null,
    proLaborePaidAt: record?.proLaborePaidAt ?? null,
    closedAt: record?.closedAt ?? null,
  };
}

/** Months of the history screen; defaults to the 12 months ending in `current`. */
export function historyMonths(current: YearMonth, from?: YearMonth, to?: YearMonth): YearMonth[] {
  const last = to ?? current;
  const first = from ?? addMonths(last, -11);
  const months = compareYearMonths(first, last) <= 0 ? monthRange(first, last) : [];
  if (months.length === 0 || months.length > MAX_RANGE_MONTHS) {
    throw new DomainError('invalid', 'invalid_range', { maxMonths: MAX_RANGE_MONTHS });
  }
  return months;
}

export function proLaborePaidChanges(
  amountCents: number,
  paidAt: Date,
): Pick<MonthlyRecord, 'proLaboreCents' | 'proLaborePaidAt'> {
  return { proLaboreCents: amountCents, proLaborePaidAt: paidAt };
}

/**
 * Closes the month. A revenue still forecast from the patients is frozen, so
 * later edits to the checklist cannot change it.
 */
export function closingChanges(
  record: Pick<MonthlyRecord, 'closedAt'> | null,
  resolved: Pick<ResolvedMonth, 'revenueCents' | 'revenueSource'>,
  closedAt: Date,
): Partial<Pick<MonthlyRecord, 'revenueCents' | 'revenueSource' | 'closedAt'>> {
  assertOpen(record);
  const frozen =
    resolved.revenueSource === 'patients'
      ? { revenueCents: resolved.revenueCents, revenueSource: 'patients' as const }
      : {};
  return { ...frozen, closedAt };
}
