import { Injectable } from '@nestjs/common';
import { PrismaTransactionHost } from '../../../shared/infrastructure/prisma/transaction-host';
import type { HistoryImporter, HistoryMonth } from '../application/ports/history-importer';

/**
 * Writes the onboarding months as reported monthly records. Temporary: the
 * bookkeeping module takes over this port when it is rewritten (R3).
 */
@Injectable()
export class PrismaHistoryImporter implements HistoryImporter {
  constructor(private readonly host: PrismaTransactionHost) {}

  async import(companyId: string, months: HistoryMonth[]): Promise<void> {
    if (months.length === 0) return;
    await this.host.client.monthlyRecord.createMany({
      data: months.map((m) => ({ companyId, ...m, revenueSource: 'reported' as const })),
    });
  }
}
