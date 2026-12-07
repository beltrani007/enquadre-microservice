import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../common/clock';
import { activityStartMonth, assertMonthInRange, assertMonthOpen } from '../common/company-months';
import { currentMonth } from '../common/time';
import { InvoicesService } from '../invoices/invoices.service';
import { PrismaService } from '../prisma/prisma.service';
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
    private readonly assessments: AssessmentService,
    private readonly invoices: InvoicesService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async get(companyId: string, month: YearMonth): Promise<Closing> {
    await this.assertMonth(companyId, month);
    const [{ record, assessment }, invoices] = await Promise.all([
      this.assessments.assess(companyId, month),
      this.invoices.checklist(companyId, month),
    ]);
    const pending = invoices.pendingInvoices + invoices.pendingReceipts;
    return {
      month,
      closedAt: record.closedAt,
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
    await this.assertMonth(companyId, month);
    await assertMonthOpen(this.prisma, companyId, month);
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

  /** Only months that have started can be closed. */
  private async assertMonth(companyId: string, month: YearMonth): Promise<void> {
    const company = await this.prisma.company.findUniqueOrThrow({ where: { id: companyId } });
    assertMonthInRange(month, activityStartMonth(company), currentMonth(this.clock.now()));
  }
}
