import { BadRequestException, ConflictException, Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../common/clock';
import { activityStartMonth, assertMonthInRange, monthRange } from '../common/company-months';
import { currentMonth } from '../common/time';
import type { MonthlyRecord } from '../generated/prisma/client';
import { PatientMonthsService } from '../invoices/patient-months.service';
import { PrismaService } from '../prisma/prisma.service';
import { addMonths, compareYearMonths, type YearMonth } from '../tax-engine';

export const MAX_RANGE_MONTHS = 36;

export interface MonthlyRecordResponse {
  month: YearMonth;
  /** Revenue used by the calculations: the reported one, else the patients forecast. */
  revenueCents: number | null;
  revenueSource: 'reported' | 'patients' | null;
  reportedRevenueCents: number | null;
  patientsRevenueCents: number | null;
  proLaboreCents: number | null;
  otherPayrollCents: number;
  actualDasCents: number | null;
  proLaborePaidAt: string | null;
  closedAt: string | null;
}

export interface MonthlyRecordUpdate {
  /** null goes back to the patients forecast. */
  revenueCents?: number | null | undefined;
  proLaboreCents?: number | null | undefined;
  otherPayrollCents?: number | undefined;
  actualDasCents?: number | null | undefined;
}

function toResponse(
  month: YearMonth,
  record: MonthlyRecord | undefined,
  patientsRevenueCents: number | null,
): MonthlyRecordResponse {
  const reported = record?.revenueCents ?? null;
  const revenueSource =
    reported !== null ? 'reported' : patientsRevenueCents !== null ? 'patients' : null;
  return {
    month,
    revenueCents: reported ?? patientsRevenueCents,
    revenueSource,
    reportedRevenueCents: reported,
    patientsRevenueCents,
    proLaboreCents: record?.proLaboreCents ?? null,
    otherPayrollCents: record?.otherPayrollCents ?? 0,
    actualDasCents: record?.actualDasCents ?? null,
    proLaborePaidAt: record?.proLaborePaidAt?.toISOString() ?? null,
    closedAt: record?.closedAt?.toISOString() ?? null,
  };
}

@Injectable()
export class MonthlyRecordsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly patientMonths: PatientMonthsService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** History screen; defaults to the 12 months ending in the current one. */
  async list(
    companyId: string,
    from?: YearMonth,
    to?: YearMonth,
  ): Promise<MonthlyRecordResponse[]> {
    const thisMonth = currentMonth(this.clock.now());
    const last = to ?? thisMonth;
    const first = from ?? addMonths(last, -11);
    const months = compareYearMonths(first, last) <= 0 ? monthRange(first, last) : [];
    if (months.length === 0 || months.length > MAX_RANGE_MONTHS) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'invalid_range',
        maxMonths: MAX_RANGE_MONTHS,
      });
    }
    return this.build(companyId, months);
  }

  async put(
    companyId: string,
    month: YearMonth,
    update: MonthlyRecordUpdate,
  ): Promise<MonthlyRecordResponse> {
    const company = await this.prisma.company.findUniqueOrThrow({ where: { id: companyId } });
    assertMonthInRange(month, activityStartMonth(company), currentMonth(this.clock.now()));
    const existing = await this.prisma.monthlyRecord.findUnique({
      where: { companyId_month: { companyId, month } },
    });
    if (existing?.closedAt) throw new ConflictException({ statusCode: 409, code: 'month_closed' });

    const data = {
      ...(update.revenueCents !== undefined
        ? {
            revenueCents: update.revenueCents,
            revenueSource:
              update.revenueCents === null ? ('patients' as const) : ('reported' as const),
          }
        : {}),
      ...(update.proLaboreCents !== undefined ? { proLaboreCents: update.proLaboreCents } : {}),
      ...(update.otherPayrollCents !== undefined
        ? { otherPayrollCents: update.otherPayrollCents }
        : {}),
      ...(update.actualDasCents !== undefined ? { actualDasCents: update.actualDasCents } : {}),
    };
    await this.prisma.monthlyRecord.upsert({
      where: { companyId_month: { companyId, month } },
      create: { companyId, month, ...data },
      update: data,
    });
    const [record] = await this.build(companyId, [month]);
    return record!;
  }

  private async build(companyId: string, months: YearMonth[]): Promise<MonthlyRecordResponse[]> {
    // The current month is opened so its forecast exists before the checklist is visited.
    const company = await this.prisma.company.findUniqueOrThrow({ where: { id: companyId } });
    const thisMonth = currentMonth(this.clock.now());
    if (
      months.includes(thisMonth) &&
      compareYearMonths(thisMonth, activityStartMonth(company)) >= 0
    ) {
      await this.patientMonths.openMonth(companyId, thisMonth);
    }
    const [records, forecasts] = await Promise.all([
      this.prisma.monthlyRecord.findMany({ where: { companyId, month: { in: months } } }),
      this.patientMonths.revenueByMonth(companyId, months),
    ]);
    const byMonth = new Map(records.map((r) => [r.month, r]));
    return months.map((m) => toResponse(m, byMonth.get(m), forecasts.get(m) ?? null));
  }
}
