import { TaxEngineError } from './errors';
import { parseYearMonth, type YearMonth } from './year-month';

/** A calendar date as `YYYY-MM-DD`, with no time or time zone. */
export type IsoDate = string;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

function toUtc(date: IsoDate): number {
  const match = ISO_DATE.exec(date);
  if (!match) throw new TaxEngineError('invalid_date', `Expected YYYY-MM-DD, got "${date}"`);
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const utc = Date.UTC(year, month - 1, day);
  if (new Date(utc).getUTCDate() !== day) {
    throw new TaxEngineError('invalid_date', `"${date}" is not a valid date`);
  }
  return utc;
}

function fromUtc(utc: number): IsoDate {
  return new Date(utc).toISOString().slice(0, 10);
}

export function makeDate(year: number, month: number, day: number): IsoDate {
  return fromUtc(Date.UTC(year, month - 1, day));
}

export function addDays(date: IsoDate, days: number): IsoDate {
  return fromUtc(toUtc(date) + days * DAY_MS);
}

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: IsoDate, to: IsoDate): number {
  return Math.round((toUtc(to) - toUtc(from)) / DAY_MS);
}

/** 0 = Sunday ... 6 = Saturday. */
export function weekday(date: IsoDate): number {
  return new Date(toUtc(date)).getUTCDay();
}

/**
 * Business day = Monday to Friday. National holidays are out of the MVP
 * (PRD RF-12) and will enter as a holiday list in a later version.
 */
export function isBusinessDay(date: IsoDate): boolean {
  const day = weekday(date);
  return day !== 0 && day !== 6;
}

export function nextBusinessDay(date: IsoDate): IsoDate {
  let current = date;
  while (!isBusinessDay(current)) current = addDays(current, 1);
  return current;
}

export function previousBusinessDay(date: IsoDate): IsoDate {
  let current = date;
  while (!isBusinessDay(current)) current = addDays(current, -1);
  return current;
}

export function lastDayOfMonth(month: YearMonth): IsoDate {
  const { year, month: m } = parseYearMonth(month);
  return makeDate(year, m + 1, 0);
}

export function lastBusinessDayOfMonth(month: YearMonth): IsoDate {
  return previousBusinessDay(lastDayOfMonth(month));
}

export function dayOfMonth(month: YearMonth, day: number): IsoDate {
  const { year, month: m } = parseYearMonth(month);
  return makeDate(year, m, day);
}
