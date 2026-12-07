import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../shared/application/clock';
import { CompanyMonths } from '../modules/company/application/company-months';
import { AssertMonthOpen } from '../modules/bookkeeping/application/assert-month-open.use-case';
import { GetInvoiceChecklist } from '../modules/invoices/application/get-invoice-checklist.use-case';
import { OpenPatientMonth } from '../modules/invoices/application/open-patient-month.use-case';
import { currentMonth } from '../shared/domain/time';
import { PrismaService } from '../shared/infrastructure/prisma/prisma.service';
import type { FactorR, Warning, YearMonth } from '../tax-engine';
import { AssessmentService } from './assessment.service';

export type ClosingItem =
  | { key: 'invoices_issued'; done: boolean; pending: number }
  | { key: 'pro_labore_paid'; done: boolean };

export interface Closing {
  month: YearMonth;
  closedAt: string | null;
  revenue: { cents: number; source: 'reported' | 'patients' | null };
  checklist: ClosingItem[];
  /** Fator R of the next month with the month as it stands. */
  projectedFactorR: FactorR;
  warnings: Warning[];
}

/** Closing screen: what is left in the month and the Fator R it leads to. */
@Injectable()
export class ClosingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly months: CompanyMonths,
    private readonly assessments: AssessmentService,
    private readonly invoices: GetInvoiceChecklist,
    private readonly openPatientMonth: OpenPatientMonth,
    private readonly monthOpen: AssertMonthOpen,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async get(companyId: string, month: YearMonth): Promise<Closing> {
    // Only months that have started can be closed.
    await this.months.assertInRange(companyId, month, 0);
    const [{ record, assessment }, invoices] = await Promise.all([
      this.assessments.assess(companyId, month),
      this.invoices.execute(companyId, month),
    ]);
    const pending = invoices.pendingInvoices + invoices.pendingReceipts;
    return {
      month,
      closedAt: record.closedAt?.toISOString() ?? null,
      revenue: { cents: record.revenueCents ?? 0, source: record.revenueSource },
      checklist: [
        { key: 'invoices_issued', done: pending === 0, pending },
        { key: 'pro_labore_paid', done: record.proLaborePaidAt !== null },
      ],
      projectedFactorR: assessment.projectedFactorR,
      warnings: assessment.warnings,
    };
  }

  /**
   * Closes the month. Nothing on the checklist is required; a revenue still
   * forecast from the patients is frozen, so later edits cannot change it.
   */
  async close(companyId: string, month: YearMonth): Promise<Closing> {
    await this.months.assertInRange(companyId, month, 0);
    await this.monthOpen.execute(companyId, month);
    // The current month is forecast from its active patients: opening it freezes
    // their fees in the checklist, matching the revenue frozen below.
    if (month === currentMonth(this.clock.now())) {
      await this.openPatientMonth.execute(companyId, month);
    }
    const { record } = await this.assessments.assess(companyId, month);
    const frozen =
      record.revenueSource === 'patients'
        ? { revenueCents: record.revenueCents, revenueSource: 'patients' as const }
        : {};
    const closedAt = this.clock.now();
    await this.prisma.monthlyRecord.upsert({
      where: { companyId_month: { companyId, month } },
      create: { companyId, month, ...frozen, closedAt },
      update: { ...frozen, closedAt },
    });
    return this.get(companyId, month);
  }
}
