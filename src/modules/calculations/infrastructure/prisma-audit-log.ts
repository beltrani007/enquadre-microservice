import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { PrismaTransactionHost } from '../../../shared/infrastructure/prisma/transaction-host';
import type { AuditLog } from '../application/ports/audit-log';
import type { AuditEntry } from '../domain/audit';

/** Plain data to a JSON column; the domain already chose every field. */
function toJson(value: AuditEntry['inputs'] | AuditEntry['result']): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

@Injectable()
export class PrismaAuditLog implements AuditLog {
  constructor(private readonly host: PrismaTransactionHost) {}

  async record(entry: AuditEntry): Promise<void> {
    await this.host.client.auditedCalculation.create({
      data: {
        companyId: entry.companyId,
        month: entry.month,
        inputs: toJson(entry.inputs),
        result: toJson(entry.result),
        taxTableIds: entry.taxTableIds,
        engineVersion: entry.engineVersion,
      },
    });
  }
}
