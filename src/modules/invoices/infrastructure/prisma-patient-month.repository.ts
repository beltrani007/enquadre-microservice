import { Injectable } from '@nestjs/common';
import type { PatientMonth as PatientMonthRow } from '../../../generated/prisma/client';
import { PrismaTransactionHost } from '../../../shared/infrastructure/prisma/transaction-host';
import type { YearMonth } from '../../../tax-engine';
import type {
  PatientMonthChanges,
  PatientMonthRepository,
} from '../application/ports/patient-month.repository';
import type { PatientMonth } from '../domain/patient-month';

function toPatientMonth(row: PatientMonthRow): PatientMonth {
  return {
    patientId: row.patientId,
    month: row.month,
    sessions: row.sessions,
    sessionFeeCents: row.sessionFeeCents,
    invoiceIssuedAt: row.invoiceIssuedAt,
    invoiceNumber: row.invoiceNumber,
    receiptIssuedAt: row.receiptIssuedAt,
  };
}

@Injectable()
export class PrismaPatientMonthRepository implements PatientMonthRepository {
  constructor(private readonly host: PrismaTransactionHost) {}

  async listByMonths(companyId: string, months: readonly YearMonth[]): Promise<PatientMonth[]> {
    const rows = await this.host.client.patientMonth.findMany({
      where: { month: { in: [...months] }, patient: { companyId } },
    });
    return rows.map(toPatientMonth);
  }

  async find(companyId: string, patientId: string, month: YearMonth): Promise<PatientMonth | null> {
    const row = await this.host.client.patientMonth.findFirst({
      where: { patientId, month, patient: { companyId } },
    });
    return row ? toPatientMonth(row) : null;
  }

  async addMany(rows: readonly PatientMonth[]): Promise<void> {
    if (rows.length === 0) return;
    await this.host.client.patientMonth.createMany({ data: [...rows], skipDuplicates: true });
  }

  async update(
    patientId: string,
    month: YearMonth,
    changes: PatientMonthChanges,
  ): Promise<PatientMonth> {
    const row = await this.host.client.patientMonth.update({
      where: { patientId_month: { patientId, month } },
      data: changes,
    });
    return toPatientMonth(row);
  }
}
