import type { YearMonth } from '../../../../tax-engine';

export const MONTH_LOCK = Symbol('MONTH_LOCK');

/** Whether a month was closed: its checklist is then frozen. */
export interface MonthLock {
  isClosed(companyId: string, month: YearMonth): Promise<boolean>;
}
