import type { YearMonth } from '../../tax-engine';

/**
 * The company a request works on, resolved from the session: its id and the
 * first month of activity, which bounds the months every screen may touch.
 */
export interface CompanyRef {
  id: string;
  activityStartMonth: YearMonth;
}
