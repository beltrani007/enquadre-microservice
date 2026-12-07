import type {
  DasEstimate,
  DeadlineStatus,
  DeadlineType,
  FactorR,
  IsoDate,
  MinimumProLabore,
  ProLaboreCost,
  TrailStep,
  Warning,
  YearMonth,
} from '../../../tax-engine';

export type RevenueSource = 'reported' | 'patients';

export interface Revenue {
  cents: number;
  source: RevenueSource | null;
}

/** PRD RF-05 and RF-06: the pró-labore screen. */
export interface ProLaboreView {
  month: YearMonth;
  /** The reported pró-labore, else the minimum one. */
  amountCents: number;
  source: 'reported' | 'minimum';
  paidAt: Date | null;
  /** Day the pró-labore is due, from the company settings. */
  dueDate: IsoDate;
  minimumProLabore: MinimumProLabore;
  cost: Omit<ProLaboreCost, 'trail'>;
  projectedFactorR: FactorR;
  warnings: Warning[];
  trail: TrailStep[];
}

export type ClosingItem =
  | { key: 'invoices_issued'; done: boolean; pending: number }
  | { key: 'pro_labore_paid'; done: boolean };

/** Closing screen: what is left in the month and the Fator R it leads to. */
export interface Closing {
  month: YearMonth;
  closedAt: Date | null;
  revenue: Revenue;
  checklist: ClosingItem[];
  /** Fator R of the next month with the month as it stands. */
  projectedFactorR: FactorR;
  warnings: Warning[];
}

export interface DashboardDeadline {
  type: DeadlineType;
  reference: string;
  dueDate: IsoDate;
  status: DeadlineStatus;
  daysUntil: number;
}

/** PRD dashboard: everything the screen shows for a month, already calculated. */
export interface Dashboard {
  month: YearMonth;
  revenue: Revenue;
  factorR: FactorR;
  das: { current: DasEstimate; annexIII: DasEstimate; annexV: DasEstimate; savingCents: number };
  minimumProLabore: MinimumProLabore;
  /** The reported pró-labore, else the minimum one. */
  proLabore: { amountCents: number; source: 'reported' | 'minimum'; paidAt: Date | null };
  /** Fator R of the next month if this pró-labore is paid. */
  projectedFactorR: FactorR;
  warnings: Warning[];
  /** Deadlines due in the month that are done ("1 of 5 tasks"). */
  tasks: { done: number; total: number };
  deadlines: { overdue: DashboardDeadline[]; upcoming: DashboardDeadline[] };
  /** Revenue and pró-labore of each month of the year, for the chart. */
  series: { month: YearMonth; revenueCents: number | null; proLaboreCents: number | null }[];
  tables: { simples: string; payroll: string };
  trail: TrailStep[];
}

/** How far ahead the dashboard lists deadlines. */
export const UPCOMING_DAYS = 30;

/** The pró-labore cost without its steps, which are already in the assessment trail. */
export function costWithoutTrail(full: ProLaboreCost): Omit<ProLaboreCost, 'trail'> {
  const cost: Omit<ProLaboreCost, 'trail'> & { trail?: unknown } = { ...full };
  delete cost.trail;
  return cost;
}
