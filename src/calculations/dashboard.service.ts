import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../common/clock';
import { activityStartMonth, assertMonthInRange, monthRange } from '../common/company-months';
import { currentMonth, today } from '../common/time';
import { DeadlinesService, type DeadlineItem } from '../deadlines/deadlines.service';
import { MonthlyRecordsService } from '../monthly-records/monthly-records.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  addDays,
  addMonths,
  type DasEstimate,
  type FactorR,
  type MinimumProLabore,
  type TrailStep,
  type Warning,
  type YearMonth,
} from '../tax-engine';
import { AssessmentService } from './assessment.service';

/** How far ahead the dashboard lists deadlines. */
export const UPCOMING_DAYS = 30;

export interface Dashboard {
  month: YearMonth;
  revenue: { cents: number; source: 'reported' | 'patients' | null };
  factorR: FactorR;
  das: { current: DasEstimate; annexIII: DasEstimate; annexV: DasEstimate; savingCents: number };
  minimumProLabore: MinimumProLabore;
  /** The reported pró-labore, else the minimum one. */
  proLabore: { amountCents: number; source: 'reported' | 'minimum'; paidAt: string | null };
  /** Fator R of the next month if this pró-labore is paid. */
  projectedFactorR: FactorR;
  warnings: Warning[];
  /** Deadlines due in the month that are done ("1 of 5 tasks"). */
  tasks: { done: number; total: number };
  deadlines: { overdue: DeadlineItem[]; upcoming: DeadlineItem[] };
  /** Revenue and pró-labore of each month of the year, for the chart. */
  series: { month: YearMonth; revenueCents: number | null; proLaboreCents: number | null }[];
  tables: { simples: string; payroll: string };
  trail: TrailStep[];
}

/** PRD dashboard: everything the screen shows for a month, already calculated. */
@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly assessments: AssessmentService,
    private readonly records: MonthlyRecordsService,
    private readonly deadlines: DeadlinesService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async get(companyId: string, month: YearMonth): Promise<Dashboard> {
    const now = this.clock.now();
    const company = await this.prisma.company.findUniqueOrThrow({ where: { id: companyId } });
    assertMonthInRange(month, activityStartMonth(company), addMonths(currentMonth(now), 1));

    const { record, assessment } = await this.assessments.assess(companyId, month);
    const day = today(now);
    const [ofMonth, tracked, series] = await Promise.all([
      this.deadlines.dueIn(company, [month], day),
      this.trackedDeadlines(company, day),
      this.records.resolve(
        companyId,
        monthRange(`${month.slice(0, 4)}-01`, `${month.slice(0, 4)}-12`),
      ),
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

  /** Deadlines from the month of the onboarding (the app did not track earlier ones) to the horizon. */
  private trackedDeadlines(
    company: Parameters<DeadlinesService['dueIn']>[0] & { createdAt: Date },
    day: string,
  ): Promise<DeadlineItem[]> {
    const from = currentMonth(company.createdAt);
    const to = addDays(day, UPCOMING_DAYS).slice(0, 7);
    return this.deadlines.dueIn(company, monthRange(from, to), day);
  }
}
