import { Injectable } from '@nestjs/common';
import { PrismaTransactionHost } from '../../../shared/infrastructure/prisma/transaction-host';
import type { IsoDate } from '../../../tax-engine';
import type {
  ObligationDone,
  ObligationRef,
  ObligationStatusRepository,
} from '../application/ports/obligation-status.repository';

@Injectable()
export class PrismaObligationStatusRepository implements ObligationStatusRepository {
  constructor(private readonly host: PrismaTransactionHost) {}

  async findDone(companyId: string, refs: readonly ObligationRef[]): Promise<ObligationDone[]> {
    if (refs.length === 0) return [];
    return this.host.client.obligationStatus.findMany({
      where: { companyId, OR: refs.map((r) => ({ type: r.type, reference: r.reference })) },
      select: { type: true, reference: true, doneAt: true },
    });
  }

  async findDoneOfCompanies(
    companyIds: readonly string[],
    refs: readonly ObligationRef[],
  ): Promise<(ObligationDone & { companyId: string })[]> {
    if (companyIds.length === 0 || refs.length === 0) return [];
    return this.host.client.obligationStatus.findMany({
      where: {
        companyId: { in: [...companyIds] },
        OR: refs.map((r) => ({ type: r.type, reference: r.reference })),
      },
      select: { companyId: true, type: true, reference: true, doneAt: true },
    });
  }

  async markDone(
    companyId: string,
    obligation: ObligationRef & { dueDate: IsoDate },
    doneAt: Date,
  ): Promise<void> {
    const { type, reference } = obligation;
    await this.host.client.obligationStatus.upsert({
      where: { companyId_type_reference: { companyId, type, reference } },
      create: {
        companyId,
        type,
        reference,
        dueDate: new Date(`${obligation.dueDate}T00:00:00Z`),
        doneAt,
      },
      update: { doneAt },
    });
  }

  async unmarkDone(companyId: string, obligation: ObligationRef): Promise<void> {
    await this.host.client.obligationStatus.deleteMany({
      where: { companyId, type: obligation.type, reference: obligation.reference },
    });
  }
}
