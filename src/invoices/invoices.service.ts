import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { CLOCK, type Clock } from '../shared/application/clock';
import { CompanyMonths } from '../modules/company/application/company-months';
import type { DocumentType, PatientMonth } from '../generated/prisma/client';
import { CIPHER, type Cipher } from '../shared/application/cipher';
import { assertMonthOpen } from '../common/company-months';
import { decryptNickname } from '../modules/patients/infrastructure/nickname-cipher';
import { PrismaService } from '../shared/infrastructure/prisma/prisma.service';
import type { YearMonth } from '../tax-engine';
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
    @Inject(CIPHER) private readonly cipher: Cipher,
    private readonly months: CompanyMonths,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** PRD RF-10: the month's patients, totals and what is still to issue. */
  async checklist(companyId: string, month: YearMonth): Promise<Checklist> {
    // The checklist goes from the activity start to next month, to plan ahead.
    await this.months.assertInRange(companyId, month, 1);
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
    await this.months.assertInRange(companyId, month, 1);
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

  private toItem(row: Row): ChecklistItem {
    return {
      patientId: row.patientId,
      nickname: decryptNickname(this.cipher, row.patient.nicknameEncrypted),
      documentType: row.patient.documentType,
      sessions: row.sessions,
      sessionFeeCents: row.sessionFeeCents,
      totalCents: row.sessions * row.sessionFeeCents,
      invoiceIssuedAt: row.invoiceIssuedAt?.toISOString() ?? null,
      receiptIssuedAt: row.receiptIssuedAt?.toISOString() ?? null,
    };
  }
}
