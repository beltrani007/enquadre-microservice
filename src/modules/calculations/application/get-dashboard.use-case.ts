import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../shared/application/clock';
import type { CompanyRef } from '../../../shared/application/company-ref';
import { assertMonthInRange, monthRange } from '../../../shared/domain/months';
import { currentMonth, today } from '../../../shared/domain/time';
import { addDays, addMonths, type YearMonth } from '../../../tax-engine';
import { ResolveMonthlyRecords } from '../../bookkeeping/application/resolve-monthly-records.use-case';
import { ListDeadlines } from '../../deadlines/application/list-deadlines.use-case';
import { ListTrackedDeadlines } from '../../deadlines/application/list-tracked-deadlines.use-case';
import { UPCOMING_DAYS, type Dashboard } from '../domain/views';
import { AssessMonth } from './assess-month.use-case';

/** PRD dashboard: everything the screen shows for a month, already calculated. */
@Injectable()
export class GetDashboard {
  constructor(
    private readonly assess: AssessMonth,
    private readonly records: ResolveMonthlyRecords,
    private readonly deadlines: ListDeadlines,
    private readonly tracked: ListTrackedDeadlines,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(ref: CompanyRef, month: YearMonth): Promise<Dashboard> {
    const now = this.clock.now();
    // From the activity start to next month, to plan ahead.
    assertMonthInRange(month, ref.activityStartMonth, addMonths(currentMonth(now), 1));
    const { company, record, assessment } = await this.assess.execute(ref, month);
    const day = today(now);
    const year = month.slice(0, 4);
    const [ofMonth, tracked, series] = await Promise.all([
      this.deadlines.execute(company, [month], day),
      this.tracked.execute(company, day, UPCOMING_DAYS),
      this.records.execute(ref, monthRange(`${year}-01`, `${year}-12`)),
    ]);
    const horizon = addDays(day, UPCOMING_DAYS);

    return {
      month,
      revenue: { cents: record.revenueCents ?? 0, source: record.revenueSource },
      factorR: assessment.factorR,
      das: assessment.das,
      minimumProLabore: assessment.minimumProLabore,
      proLabore: {
        amountCents: assessment.evaluatedProLabore.amountCents,
        source: assessment.evaluatedProLabore.source,
        paidAt: record.proLaborePaidAt,
      },
      projectedFactorR: assessment.projectedFactorR,
      warnings: assessment.warnings,
      tasks: {
        done: ofMonth.filter((d) => d.status === 'done').length,
        total: ofMonth.length,
      },
      deadlines: {
        overdue: tracked.filter((d) => d.status === 'overdue'),
        upcoming: tracked.filter((d) => d.dueDate >= day && d.dueDate <= horizon),
      },
      series: series.map((r) => ({
        month: r.month,
        revenueCents: r.revenueCents,
        proLaboreCents: r.proLaboreCents,
      })),
      tables: assessment.tables,
      trail: assessment.trail,
    };
  }
}
