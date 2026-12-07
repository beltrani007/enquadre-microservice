import { Injectable } from '@nestjs/common';
import { PrismaTransactionHost } from '../../../shared/infrastructure/prisma/transaction-host';
import type { YearMonth } from '../../../tax-engine';
import type { MonthLock } from '../application/ports/month-lock';

/**
 * Reads the closing date from the monthly records, owned by the bookkeeping
 * module. Read-only: bookkeeping depends on the invoices forecast, so asking
 * its use case here would make the two modules depend on each other.
 */
@Injectable()
export class PrismaMonthLock implements MonthLock {
  constructor(private readonly host: PrismaTransactionHost) {}

  async isClosed(companyId: string, month: YearMonth): Promise<boolean> {
    const record = await this.host.client.monthlyRecord.findUnique({
      where: { companyId_month: { companyId, month } },
      select: { closedAt: true },
    });
    return record?.closedAt != null;
  }
}
