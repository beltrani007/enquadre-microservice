import { Inject, Injectable } from '@nestjs/common';
import { CIPHER, type Cipher } from '../../../shared/application/cipher';
import { PrismaTransactionHost } from '../../../shared/infrastructure/prisma/transaction-host';
import type { AccountDataReader } from '../application/ports/account-data.reader';
import type { AccountData } from '../domain/account-data';

/** Same contexts as the patients module's cipher; the export e2e test fails if they drift apart. */
const NAME_CONTEXT = 'patient.nickname';
const CPF_CONTEXT = 'patient.cpf';
const PAYER_CONTEXT = 'patient.payer';
const isoDate = (date: Date) => date.toISOString().slice(0, 10);

/**
 * Read-only view of every table of one account, for the export. It only reads:
 * each table is still written by the module that owns it.
 */
@Injectable()
export class PrismaAccountDataReader implements AccountDataReader {
  constructor(
    private readonly host: PrismaTransactionHost,
    @Inject(CIPHER) private readonly cipher: Cipher,
  ) {}

  async read(userId: string): Promise<AccountData | null> {
    const db = this.host.client;
    const user = await db.user.findUnique({ where: { id: userId }, include: { company: true } });
    if (!user) return null;
    const company = user.company;
    const companyId = company?.id ?? null;
    const where = { companyId: companyId ?? undefined };
    const [records, patients, months, statuses, audits, reminders] = companyId
      ? await Promise.all([
          db.monthlyRecord.findMany({ where, orderBy: { month: 'asc' } }),
          db.patient.findMany({ where, orderBy: { createdAt: 'asc' } }),
          db.patientMonth.findMany({
            where: { patient: { companyId } },
            orderBy: [{ month: 'asc' }, { patientId: 'asc' }],
          }),
          db.obligationStatus.findMany({ where, orderBy: [{ dueDate: 'asc' }, { type: 'asc' }] }),
          db.auditedCalculation.findMany({ where, orderBy: { createdAt: 'asc' } }),
          db.sentReminder.findMany({ where, orderBy: { sentAt: 'asc' } }),
        ])
      : [[], [], [], [], [], []];

    return {
      user: {
        email: user.email,
        createdAt: user.createdAt,
        totpEnabled: user.totpEnabledAt !== null,
        termsVersion: user.termsVersion,
        termsAcceptedAt: user.termsAcceptedAt,
      },
      company: company && {
        tradeName: company.tradeName,
        activityStart: isoDate(company.activityStart),
        createdAt: company.createdAt,
        factorRTarget: company.factorRTarget.toNumber(),
        includeCppInPayroll: company.includeCppInPayroll,
        proLaboreDay: company.proLaboreDay,
        invoiceMode: company.invoiceMode,
        invoiceDay: company.invoiceDay,
        irrfDependents: company.irrfDependents,
        emailReminders: company.emailReminders,
      },
      monthlyRecords: records.map((r) => ({
        month: r.month,
        revenueCents: r.revenueCents,
        revenueSource: r.revenueSource,
        proLaboreCents: r.proLaboreCents,
        proLaborePaidAt: r.proLaborePaidAt,
        otherPayrollCents: r.otherPayrollCents,
        actualDasCents: r.actualDasCents,
        closedAt: r.closedAt,
      })),
      patients: patients.map((p) => ({
        id: p.id,
        name: this.cipher.decrypt(p.nameEncrypted, NAME_CONTEXT),
        cpf: p.cpfEncrypted === null ? null : this.cipher.decrypt(p.cpfEncrypted, CPF_CONTEXT),
        payer:
          p.payerEncrypted === null
            ? null
            : (JSON.parse(this.cipher.decrypt(p.payerEncrypted, PAYER_CONTEXT)) as {
                name: string;
                cpf: string | null;
              }),
        startDate: p.startDate === null ? null : isoDate(p.startDate),
        frequency: p.frequency,
        sessionFeeCents: p.sessionFeeCents,
        defaultSessionsPerMonth: p.defaultSessionsPerMonth,
        documentType: p.documentType,
        status: p.status,
        createdAt: p.createdAt,
        erasedAt: p.erasedAt,
      })),
      patientMonths: months.map((m) => ({
        patientId: m.patientId,
        month: m.month,
        sessions: m.sessions,
        sessionFeeCents: m.sessionFeeCents,
        invoiceIssuedAt: m.invoiceIssuedAt,
        invoiceNumber: m.invoiceNumber,
        receiptIssuedAt: m.receiptIssuedAt,
      })),
      obligations: statuses.map((s) => ({
        type: s.type,
        reference: s.reference,
        dueDate: isoDate(s.dueDate),
        doneAt: s.doneAt,
      })),
      auditedCalculations: audits.map((a) => ({
        id: a.id,
        month: a.month,
        inputs: a.inputs,
        taxTableIds: a.taxTableIds,
        result: a.result,
        engineVersion: a.engineVersion,
        createdAt: a.createdAt,
      })),
      sentReminders: reminders.map((r) => ({
        type: r.type,
        reference: r.reference,
        moment: r.moment,
        channel: r.channel,
        sentAt: r.sentAt,
      })),
    };
  }
}
