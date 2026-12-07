import type { YearMonth } from '../../../../tax-engine';

export const HISTORY_IMPORTER = Symbol('HISTORY_IMPORTER');

/** One month before the onboarding, as the user reported it (PRD RF-01). */
export interface HistoryMonth {
  month: YearMonth;
  revenueCents: number;
  proLaboreCents: number;
  otherPayrollCents: number;
  actualDasCents: number | null;
}

/** Stores the months reported at the onboarding in the bookkeeping. */
export interface HistoryImporter {
  import(companyId: string, months: HistoryMonth[]): Promise<void>;
}
