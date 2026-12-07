import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { CLOCK, type Clock } from '../common/clock';
import { activityStartMonth, assertMonthInRange, assertMonthOpen } from '../common/company-months';
import { currentMonth } from '../common/time';
import type { DocumentType, PatientMonth } from '../generated/prisma/client';
import { PatientsService } from '../patients/patients.service';
import { PrismaService } from '../prisma/prisma.service';
import { addMonths, type YearMonth } from '../tax-engine';
import { PatientMonthsService } from './patient-months.service';

export interface ChecklistItem {
  patientId: string;
  nickname: string;
  documentType: DocumentType;
  sessions: number;
  sessionFeeCents: number;
  totalCents: number;
  invoiceIssuedAt: string | null;
  receiptIssuedAt: string | null;
}

export interface Checklist {
  month: YearMonth;
  totalCents: number;
  pendingInvoices: number;
  pendingReceipts: number;
  items: ChecklistItem[];
}

export interface ChecklistUpdate {
  sessions?: number | undefined;
  invoiceIssued?: boolean | undefined;
  receiptIssued?: boolean | undefined;
}

type Row = PatientMonth & { patient: { nicknameEncrypted: string; documentType: DocumentType } };

@Injectable()
export class InvoicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly patientMonths: PatientMonthsService,
    private readonly patients: PatientsService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** PRD RF-10: the month's patients, totals and what is still to issue. */
  async checklist(companyId: string, month: YearMonth): Promise<Checklist> {
    await this.assertMonth(companyId, month);
    await this.patientMonths.openMonth(companyId, month);
    const rows = await this.prisma.patientMonth.findMany({
      where: { month, patient: { companyId } },
      include: { patient: { select: { nicknameEncrypted: true, documentType: true } } },
    });
    const items = rows
      .map((row) => this.toItem(row))
      .sort((a, b) => a.nickname.localeCompare(b.nickname, 'pt-BR'));
    const billable = items.filter((i) => i.sessions > 0);
    return {
      month,
      totalCents: items.reduce((sum, i) => sum + i.totalCents, 0),
      pendingInvoices: billable.filter((i) => !i.invoiceIssuedAt).length,
      pendingReceipts: billable.filter(
        (i) => i.documentType === 'nfse_receipt' && !i.receiptIssuedAt,
      ).length,
      items,
    };
  }

  async update(
    companyId: string,
    month: YearMonth,
    patientId: string,
    patch: ChecklistUpdate,
  ): Promise<ChecklistItem> {
    await this.assertMonth(companyId, month);
    // The forecast of a closed month is frozen, so its checklist is read-only.
    await assertMonthOpen(this.prisma, companyId, month);
    const row = await this.prisma.patientMonth.findFirst({
      where: { patientId, month, patient: { companyId } },
      include: { patient: { select: { nicknameEncrypted: true, documentType: true } } },
    });
    if (!row) throw new NotFoundException({ statusCode: 404, code: 'patient_month_not_found' });
    if (patch.receiptIssued !== undefined && row.patient.documentType !== 'nfse_receipt') {
      throw new BadRequestException({ statusCode: 400, code: 'receipt_not_required' });
    }
    const now = this.clock.now();
    const updated = await this.prisma.patientMonth.update({
      where: { patientId_month: { patientId, month } },
      data: {
        ...(patch.sessions !== undefined ? { sessions: patch.sessions } : {}),
        ...(patch.invoiceIssued !== undefined
          ? { invoiceIssuedAt: patch.invoiceIssued ? now : null }
          : {}),
        ...(patch.receiptIssued !== undefined
          ? { receiptIssuedAt: patch.receiptIssued ? now : null }
          : {}),
      },
      include: { patient: { select: { nicknameEncrypted: true, documentType: true } } },
    });
    return this.toItem(updated);
  }

  /** The checklist goes from the activity start to next month, to plan ahead. */
  private async assertMonth(companyId: string, month: YearMonth): Promise<void> {
    const company = await this.prisma.company.findUniqueOrThrow({ where: { id: companyId } });
    const next = addMonths(currentMonth(this.clock.now()), 1);
    assertMonthInRange(month, activityStartMonth(company), next);
  }

  private toItem(row: Row): ChecklistItem {
    return {
      patientId: row.patientId,
      nickname: this.patients.decryptNickname(row.patient),
      documentType: row.patient.documentType,
      sessions: row.sessions,
      sessionFeeCents: row.sessionFeeCents,
      totalCents: row.sessions * row.sessionFeeCents,
      invoiceIssuedAt: row.invoiceIssuedAt?.toISOString() ?? null,
      receiptIssuedAt: row.receiptIssuedAt?.toISOString() ?? null,
    };
  }
}
