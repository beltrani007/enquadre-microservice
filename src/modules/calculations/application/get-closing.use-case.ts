import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../shared/application/clock';
import type { CompanyRef } from '../../../shared/application/company-ref';
import { assertMonthInRange } from '../../../shared/domain/months';
import { currentMonth } from '../../../shared/domain/time';
import type { YearMonth } from '../../../tax-engine';
import { GetInvoiceChecklist } from '../../invoices/application/get-invoice-checklist.use-case';
import type { Closing } from '../domain/views';
import { AssessMonth } from './assess-month.use-case';

/** Closing screen: what is left in the month and the Fator R it leads to. Reads only. */
@Injectable()
export class GetClosing {
  constructor(
    private readonly assess: AssessMonth,
    private readonly invoices: GetInvoiceChecklist,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(company: CompanyRef, month: YearMonth): Promise<Closing> {
    // Only months that have started can be closed.
    assertMonthInRange(month, company.activityStartMonth, currentMonth(this.clock.now()));
    const [{ record, assessment }, invoices] = await Promise.all([
      this.assess.execute(company, month),
      this.invoices.execute(company.id, month),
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
}
