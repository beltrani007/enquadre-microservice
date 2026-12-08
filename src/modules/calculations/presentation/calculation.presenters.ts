import type { Closing, Dashboard, ProLaboreView } from '../domain/views';

type WithIsoDates<T, K extends keyof T> = Omit<T, K> & { [P in K]: string | null };

export type ProLaboreResponse = WithIsoDates<ProLaboreView, 'paidAt'>;
export type ClosingResponse = WithIsoDates<Closing, 'closedAt'>;
export type DashboardResponse = Omit<Dashboard, 'proLabore'> & {
  proLabore: WithIsoDates<Dashboard['proLabore'], 'paidAt'>;
};

const iso = (date: Date | null) => date?.toISOString() ?? null;

export function presentProLabore(view: ProLaboreView): ProLaboreResponse {
  return { ...view, paidAt: iso(view.paidAt) };
}

export function presentClosing(closing: Closing): ClosingResponse {
  return { ...closing, closedAt: iso(closing.closedAt) };
}

export function presentDashboard(dashboard: Dashboard): DashboardResponse {
  return {
    ...dashboard,
    proLabore: { ...dashboard.proLabore, paidAt: iso(dashboard.proLabore.paidAt) },
  };
}
