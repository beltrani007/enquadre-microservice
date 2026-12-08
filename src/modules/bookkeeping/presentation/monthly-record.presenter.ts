import type { YearMonth } from '../../../tax-engine';
import type { ResolvedMonth, RevenueSource } from '../domain/monthly-record';

export interface MonthlyRecordResponse {
  month: YearMonth;
  revenueCents: number | null;
  revenueSource: RevenueSource | null;
  reportedRevenueCents: number | null;
  patientsRevenueCents: number | null;
  proLaboreCents: number | null;
  otherPayrollCents: number;
  actualDasCents: number | null;
  proLaborePaidAt: string | null;
  closedAt: string | null;
}

export function presentMonthlyRecord(month: ResolvedMonth): MonthlyRecordResponse {
  return {
    month: month.month,
    revenueCents: month.revenueCents,
    revenueSource: month.revenueSource,
    reportedRevenueCents: month.reportedRevenueCents,
    patientsRevenueCents: month.patientsRevenueCents,
    proLaboreCents: month.proLaboreCents,
    otherPayrollCents: month.otherPayrollCents,
    actualDasCents: month.actualDasCents,
    proLaborePaidAt: month.proLaborePaidAt?.toISOString() ?? null,
    closedAt: month.closedAt?.toISOString() ?? null,
  };
}
