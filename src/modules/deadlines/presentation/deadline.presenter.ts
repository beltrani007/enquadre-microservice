import type { AnnualDeadlines } from '../application/view-annual-deadlines.use-case';
import type { DeadlineDetail, MonthDeadlines } from '../application/view-month-deadlines.use-case';

export type DeadlineResponse = Omit<DeadlineDetail, 'doneAt'> & { doneAt: string | null };

export function presentDeadline(item: DeadlineDetail): DeadlineResponse {
  return {
    type: item.type,
    reference: item.reference,
    frequency: item.frequency,
    nominalDate: item.nominalDate,
    dueDate: item.dueDate,
    adjustment: item.adjustment,
    status: item.status,
    daysUntil: item.daysUntil,
    doneAt: item.doneAt?.toISOString() ?? null,
  };
}

export function presentMonthDeadlines(view: MonthDeadlines) {
  return { month: view.month, items: view.items.map(presentDeadline) };
}

export function presentAnnualDeadlines(view: AnnualDeadlines) {
  return { year: view.year, items: view.items.map(presentDeadline) };
}
