import { Injectable } from '@nestjs/common';
import { PrismaService } from '../shared/infrastructure/prisma/prisma.service';
import type { YearMonth } from '../tax-engine';

@Injectable()
export class PatientMonthsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Opens a month: every active patient without a row gets one, with the
   * default sessions and the current fee copied as a snapshot. Idempotent,
   * so patients added later join the month on the next call.
   */
  async openMonth(companyId: string, month: YearMonth): Promise<void> {
    const patients = await this.prisma.patient.findMany({
      where: { companyId, status: 'active', months: { none: { month } } },
      select: { id: true, defaultSessionsPerMonth: true, sessionFeeCents: true },
    });
    if (patients.length === 0) return;
    await this.prisma.patientMonth.createMany({
      data: patients.map((p) => ({
        patientId: p.id,
        month,
        sessions: p.defaultSessionsPerMonth,
        sessionFeeCents: p.sessionFeeCents,
      })),
      skipDuplicates: true,
    });
  }

  /** Revenue forecast per month from the checklist: Σ sessions × fee (PRD RF-02). */
  async revenueByMonth(companyId: string, months: YearMonth[]): Promise<Map<YearMonth, number>> {
    const rows = await this.prisma.patientMonth.findMany({
      where: { month: { in: months }, patient: { companyId } },
      select: { month: true, sessions: true, sessionFeeCents: true },
    });
    const totals = new Map<YearMonth, number>();
    for (const row of rows) {
      totals.set(row.month, (totals.get(row.month) ?? 0) + row.sessions * row.sessionFeeCents);
    }
    return totals;
  }
}
