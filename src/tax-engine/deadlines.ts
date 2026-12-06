import {
  daysBetween,
  dayOfMonth,
  lastBusinessDayOfMonth,
  nextBusinessDay,
  previousBusinessDay,
  type IsoDate,
} from './calendar';
import { TaxEngineError } from './errors';
import { addMonths, parseYearMonth, type YearMonth } from './year-month';

export type DeadlineType =
  'pro_labore' | 'invoices' | 'das' | 'darf_inss_irrf' | 'dctfweb' | 'dmed' | 'defis';

export type InvoiceMode = 'per_session' | 'fixed_day' | 'last_business_day';

export type DayAdjustment = 'none' | 'next_business_day' | 'previous_business_day';

export interface Deadline {
  type: DeadlineType;
  /** Period the obligation refers to: `YYYY-MM` for monthly items, `YYYY` for annual ones. */
  reference: string;
  /** Date before any business-day adjustment. */
  nominalDate: IsoDate;
  dueDate: IsoDate;
  adjustment: DayAdjustment;
  frequency: 'monthly' | 'annual';
}

export interface DeadlineSettings {
  /** Day of the month the pró-labore is paid (1 to 28; PRD default 5). */
  proLaboreDay: number;
  invoiceMode: InvoiceMode;
  /** Day used when `invoiceMode` is `fixed_day` (1 to 28). */
  invoiceDay?: number | null;
}

function assertDay(day: number | null | undefined, name: string): number {
  if (day == null || !Number.isInteger(day) || day < 1 || day > 28) {
    throw new TaxEngineError('invalid_settings', `${name} must be an integer from 1 to 28`);
  }
  return day;
}

function monthly(
  type: DeadlineType,
  reference: YearMonth,
  nominalDate: IsoDate,
  adjustment: DayAdjustment,
): Deadline {
  const dueDate =
    adjustment === 'next_business_day'
      ? nextBusinessDay(nominalDate)
      : adjustment === 'previous_business_day'
        ? previousBusinessDay(nominalDate)
        : nominalDate;
  return { type, reference, nominalDate, dueDate, adjustment, frequency: 'monthly' };
}

/**
 * RF-12: obligations whose due date falls in `month`, already adjusted for
 * business days (weekends only; holidays are out of the MVP). Monthly tax
 * items refer to the previous competence; annual ones to the previous year.
 */
export function generateDeadlines(month: YearMonth, settings: DeadlineSettings): Deadline[] {
  const { year, month: m } = parseYearMonth(month);
  const previous = addMonths(month, -1);
  const proLaboreDay = assertDay(settings.proLaboreDay, 'proLaboreDay');

  let invoiceDate: IsoDate;
  if (settings.invoiceMode === 'fixed_day') {
    invoiceDate = dayOfMonth(month, assertDay(settings.invoiceDay, 'invoiceDay'));
  } else {
    // "per_session" reminds on each session; the month's catch-all is its last business day.
    invoiceDate = lastBusinessDayOfMonth(month);
  }

  const deadlines: Deadline[] = [
    monthly('pro_labore', month, dayOfMonth(month, proLaboreDay), 'none'),
    monthly('invoices', month, invoiceDate, 'none'),
    monthly('das', previous, dayOfMonth(month, 20), 'next_business_day'),
    monthly('darf_inss_irrf', previous, dayOfMonth(month, 20), 'previous_business_day'),
    monthly('dctfweb', previous, lastBusinessDayOfMonth(month), 'none'),
  ];

  const previousYear = String(year - 1);
  if (m === 2) {
    const dueDate = lastBusinessDayOfMonth(month);
    deadlines.push({
      type: 'dmed',
      reference: previousYear,
      nominalDate: dueDate,
      dueDate,
      adjustment: 'none',
      frequency: 'annual',
    });
  }
  if (m === 3) {
    const dueDate = dayOfMonth(month, 31);
    deadlines.push({
      type: 'defis',
      reference: previousYear,
      nominalDate: dueDate,
      dueDate,
      adjustment: 'none',
      frequency: 'annual',
    });
  }
  return deadlines.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

export type DeadlineStatus = 'done' | 'overdue' | 'due_today' | 'upcoming';

/** RF-13: status of a deadline on `today`; `daysUntil` is negative when overdue. */
export function deadlineStatus(
  dueDate: IsoDate,
  today: IsoDate,
  doneAt?: string | null,
): { status: DeadlineStatus; daysUntil: number } {
  const daysUntil = daysBetween(today, dueDate);
  if (doneAt) return { status: 'done', daysUntil };
  if (daysUntil < 0) return { status: 'overdue', daysUntil };
  if (daysUntil === 0) return { status: 'due_today', daysUntil };
  return { status: 'upcoming', daysUntil };
}
