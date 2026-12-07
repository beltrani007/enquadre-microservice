import { Injectable } from '@nestjs/common';
import type { MonthlyRecord as MonthlyRecordRow } from '../../../generated/prisma/client';
import { PrismaTransactionHost } from '../../../shared/infrastructure/prisma/transaction-host';
import type { YearMonth } from '../../../tax-engine';
import type {
  MonthlyRecordChanges,
  MonthlyRecordRepository,
} from '../application/ports/monthly-record.repository';
import type { MonthlyRecord } from '../domain/monthly-record';

function toRecord(row: MonthlyRecordRow): MonthlyRecord {
  return {
    companyId: row.companyId,
    month: row.month,
    revenueCents: row.revenueCents,
    revenueSource: row.revenueSource,
    proLaboreCents: row.proLaboreCents,
    otherPayrollCents: row.otherPayrollCents,
    actualDasCents: row.actualDasCents,
    proLaborePaidAt: row.proLaborePaidAt,
    closedAt: row.closedAt,
  };
}

@Injectable()
export class PrismaMonthlyRecordRepository implements MonthlyRecordRepository {
  constructor(private readonly host: PrismaTransactionHost) {}

  async find(companyId: string, month: YearMonth): Promise<MonthlyRecord | null> {
    const row = await this.host.client.monthlyRecord.findUnique({
      where: { companyId_month: { companyId, month } },
    });
    return row ? toRecord(row) : null;
  }

  async findMany(companyId: string, months: readonly YearMonth[]): Promise<MonthlyRecord[]> {
    const rows = await this.host.client.monthlyRecord.findMany({
      where: { companyId, month: { in: [...months] } },
    });
    return rows.map(toRecord);
  }

  async upsert(companyId: string, month: YearMonth, changes: MonthlyRecordChanges): Promise<void> {
    await this.host.client.monthlyRecord.upsert({
      where: { companyId_month: { companyId, month } },
      create: { companyId, month, ...changes },
      update: changes,
    });
  }

  async addMany(records: readonly MonthlyRecord[]): Promise<void> {
    if (records.length === 0) return;
    await this.host.client.monthlyRecord.createMany({ data: [...records] });
  }
}
