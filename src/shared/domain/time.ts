import type { IsoDate, YearMonth } from '../../tax-engine';

/** Dates and months follow Brazilian time: tax deadlines and "this month" are local. */
export const TIME_ZONE = 'America/Sao_Paulo';

const formatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Today in São Paulo as `YYYY-MM-DD`. */
export function today(now: Date): IsoDate {
  return formatter.format(now);
}

/** The current month in São Paulo as `YYYY-MM`. */
export function currentMonth(now: Date): YearMonth {
  return today(now).slice(0, 7);
}
