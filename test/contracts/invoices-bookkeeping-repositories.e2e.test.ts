import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { MonthlyRecordRepository } from '../../src/modules/bookkeeping/application/ports/monthly-record.repository';
import type { MonthlyRecord } from '../../src/modules/bookkeeping/domain/monthly-record';
import { PrismaMonthlyRecordRepository } from '../../src/modules/bookkeeping/infrastructure/prisma-monthly-record.repository';
import type { MonthLock } from '../../src/modules/invoices/application/ports/month-lock';
import type { PatientMonthRepository } from '../../src/modules/invoices/application/ports/patient-month.repository';
import type { PatientMonth } from '../../src/modules/invoices/domain/patient-month';
import { PrismaMonthLock } from '../../src/modules/invoices/infrastructure/prisma-month-lock';
import { PrismaPatientMonthRepository } from '../../src/modules/invoices/infrastructure/prisma-patient-month.repository';
import type { PatientRepository } from '../../src/modules/patients/application/ports/patient.repository';
import { PrismaPatientRepository } from '../../src/modules/patients/infrastructure/prisma-patient.repository';
import { CIPHER, type Cipher } from '../../src/shared/application/cipher';
import { PrismaTransactionHost } from '../../src/shared/infrastructure/prisma/transaction-host';
import { InMemoryMonthlyRecordRepository } from '../fakes/bookkeeping';
import { FakeMonthLock, InMemoryPatientMonthRepository } from '../fakes/invoices';
import { InMemoryPatientRepository } from '../fakes/patients';
import { uniqueEmail } from '../helpers/database';
import { createTestApp, type TestApp } from '../helpers/app';

let t: TestApp;

beforeAll(async () => {
  t = await createTestApp();
});

afterAll(async () => {
  await t.app.close();
});

interface Repositories {
  patients: PatientRepository;
  patientMonths: PatientMonthRepository;
  records: MonthlyRecordRepository;
  lock: MonthLock;
  /** Closes a month the way the closing screen does. */
  close(companyId: string, month: string): Promise<void>;
}

const implementations: [string, () => Repositories][] = [
  [
    'in memory',
    () => {
      const patients = new InMemoryPatientRepository();
      const records = new InMemoryMonthlyRecordRepository();
      const lock = new FakeMonthLock();
      return {
        patients,
        patientMonths: new InMemoryPatientMonthRepository(patients),
        records,
        lock,
        close: (companyId, month) => {
          lock.close(companyId, month);
          return Promise.resolve();
        },
      };
    },
  ],
  [
    'Prisma',
    () => {
      const host = t.app.get(PrismaTransactionHost);
      const records = new PrismaMonthlyRecordRepository(host);
      return {
        patients: new PrismaPatientRepository(host, t.app.get<Cipher>(CIPHER)),
        patientMonths: new PrismaPatientMonthRepository(host),
        records,
        lock: new PrismaMonthLock(host),
        close: async (companyId, month) => {
          await records.upsert(companyId, month, { closedAt: new Date() });
        },
      };
    },
  ],
];

/** Companies exist in Postgres for both implementations, so the foreign keys hold. */
async function newCompanyId(): Promise<string> {
  const user = await t.prisma.user.create({ data: { email: uniqueEmail() } });
  const company = await t.prisma.company.create({
    data: {
      userId: user.id,
      tradeName: 'Consultório',
      activityStart: new Date('2024-03-01'),
      factorRTarget: 0.28,
    },
  });
  return company.id;
}

const empty = (companyId: string, month: string): MonthlyRecord => ({
  companyId,
  month,
  revenueCents: null,
  revenueSource: 'reported',
  proLaboreCents: null,
  otherPayrollCents: 0,
  actualDasCents: null,
  proLaborePaidAt: null,
  closedAt: null,
});

describe.each(implementations)('invoices and bookkeeping repositories contract: %s', (_, make) => {
  it('keeps patient months per company, without duplicates', async () => {
    const { patients, patientMonths } = make();
    const companyId = await newCompanyId();
    const otherId = await newCompanyId();
    const ana = await patients.create({
      companyId,
      name: 'Ana',
      cpf: null,
      payer: null,
      startDate: null,
      frequency: null,
      sessionFeeCents: 20_000,
      defaultSessionsPerMonth: 4,
      documentType: 'nfse',
    });
    const row: PatientMonth = {
      patientId: ana.id,
      month: '2026-12',
      sessions: 4,
      sessionFeeCents: 20_000,
      invoiceIssuedAt: null,
      invoiceNumber: null,
      receiptIssuedAt: null,
    };

    await patientMonths.addMany([row]);
    await patientMonths.addMany([
      { ...row, sessions: 9 },
      { ...row, month: '2026-11' },
    ]);

    expect(await patientMonths.listByMonths(companyId, ['2026-12'])).toEqual([row]);
    expect(await patientMonths.listByMonths(companyId, ['2026-11', '2026-12'])).toHaveLength(2);
    expect(await patientMonths.listByMonths(otherId, ['2026-12'])).toEqual([]);
    expect(await patientMonths.find(companyId, ana.id, '2026-12')).toEqual(row);
    expect(await patientMonths.find(otherId, ana.id, '2026-12')).toBeNull();
    expect(await patientMonths.find(companyId, ana.id, '2026-10')).toBeNull();

    const issuedAt = new Date('2026-12-06T12:00:00Z');
    expect(await patientMonths.update(ana.id, '2026-12', { sessions: 5 })).toEqual({
      ...row,
      sessions: 5,
    });
    // Only the given fields change.
    expect(await patientMonths.update(ana.id, '2026-12', { invoiceIssuedAt: issuedAt })).toEqual({
      ...row,
      sessions: 5,
      invoiceIssuedAt: issuedAt,
    });
    expect(await patientMonths.find(companyId, ana.id, '2026-12')).toEqual({
      ...row,
      sessions: 5,
      invoiceIssuedAt: issuedAt,
    });
  });

  it('stores monthly records and tells closed months apart', async () => {
    const { records, lock, close } = make();
    const companyId = await newCompanyId();
    const otherId = await newCompanyId();
    const november: MonthlyRecord = {
      ...empty(companyId, '2026-11'),
      revenueCents: 1_000_000,
      proLaboreCents: 280_000,
    };

    await records.addMany([november, { ...november, month: '2026-10' }]);
    expect(await records.find(companyId, '2026-11')).toEqual(november);
    expect(await records.find(otherId, '2026-11')).toBeNull();
    expect(await records.findMany(companyId, ['2026-10', '2026-11', '2026-12'])).toHaveLength(2);

    const paidAt = new Date('2026-11-05T12:00:00Z');
    await records.upsert(companyId, '2026-11', { proLaborePaidAt: paidAt });
    await records.upsert(companyId, '2026-11', {
      revenueSource: 'patients',
      revenueCents: 130_000,
      otherPayrollCents: 5_000,
      actualDasCents: 63_000,
    });
    // Only the given fields change; a missing month starts empty.
    await records.upsert(companyId, '2026-12', { proLaboreCents: 314_000 });
    expect(await records.find(companyId, '2026-11')).toEqual({
      ...november,
      revenueSource: 'patients',
      revenueCents: 130_000,
      otherPayrollCents: 5_000,
      actualDasCents: 63_000,
      proLaborePaidAt: paidAt,
    });
    expect(await records.find(companyId, '2026-12')).toEqual({
      ...empty(companyId, '2026-12'),
      proLaboreCents: 314_000,
    });

    expect(await lock.isClosed(companyId, '2026-11')).toBe(false);
    await close(companyId, '2026-11');
    expect(await lock.isClosed(companyId, '2026-11')).toBe(true);
    expect(await lock.isClosed(otherId, '2026-11')).toBe(false);
  });
});
