import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CompanyRepository } from '../../src/modules/company/application/ports/company.repository';
import { PrismaCompanyRepository } from '../../src/modules/company/infrastructure/prisma-company.repository';
import type { PatientRepository } from '../../src/modules/patients/application/ports/patient.repository';
import { PrismaPatientRepository } from '../../src/modules/patients/infrastructure/prisma-patient.repository';
import { CIPHER, type Cipher } from '../../src/shared/application/cipher';
import { PrismaTransactionHost } from '../../src/shared/infrastructure/prisma/transaction-host';
import { InMemoryCompanyRepository } from '../fakes/company';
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

const implementations: [
  string,
  () => { companies: CompanyRepository; patients: PatientRepository },
][] = [
  [
    'in memory',
    () => ({
      companies: new InMemoryCompanyRepository(),
      patients: new InMemoryPatientRepository(),
    }),
  ],
  [
    'Prisma',
    () => {
      const host = t.app.get(PrismaTransactionHost);
      return {
        companies: new PrismaCompanyRepository(host),
        patients: new PrismaPatientRepository(host, t.app.get<Cipher>(CIPHER)),
      };
    },
  ],
];

const settings = {
  factorRTarget: 0.29,
  includeCppInPayroll: true,
  proLaboreDay: 10,
  invoiceMode: 'fixed_day' as const,
  invoiceDay: 15,
  irrfDependents: 2,
  emailReminders: false,
};

async function newUserId(): Promise<string> {
  const user = await t.prisma.user.create({ data: { email: uniqueEmail() } });
  return user.id;
}

describe.each(implementations)('company and patient repositories contract: %s', (name, make) => {
  it('creates, finds and updates a company', async () => {
    const { companies } = make();
    const userId = await newUserId();
    const createdAt = new Date('2026-12-06T12:00:00Z');

    const created = await companies.create({
      userId,
      tradeName: 'Consultório',
      activityStart: '2024-03-01',
      createdAt,
      ...settings,
    });

    expect(created).toEqual({
      id: expect.any(String),
      userId,
      tradeName: 'Consultório',
      activityStart: '2024-03-01',
      createdAt,
      ...settings,
    });
    expect(await companies.findById(created.id)).toEqual(created);
    expect(await companies.findByUserId(userId)).toEqual(created);
    expect(await companies.findByUserId(await newUserId())).toBeNull();
    expect(await companies.update(created.id, { tradeName: 'Novo', invoiceDay: null })).toEqual({
      ...created,
      tradeName: 'Novo',
      invoiceDay: null,
    });
  });

  it('stores the calendar token and finds the company by its hash', async () => {
    const { companies } = make();
    const created = await companies.create({
      userId: await newUserId(),
      tradeName: 'Consultório',
      activityStart: '2024-03-01',
      createdAt: new Date('2026-12-06T12:00:00Z'),
      ...settings,
    });
    const first = { hash: `first-${created.id}`, encrypted: 'sealed-first' };
    const second = { hash: `second-${created.id}`, encrypted: 'sealed-second' };

    expect(await companies.findCalendarToken(created.id)).toBeNull();
    await companies.setCalendarToken(created.id, first);
    expect(await companies.findCalendarToken(created.id)).toBe('sealed-first');
    expect(await companies.findByCalendarTokenHash(first.hash)).toEqual(created);

    // Renewing replaces the token: the old link stops working.
    await companies.setCalendarToken(created.id, second);
    expect(await companies.findCalendarToken(created.id)).toBe('sealed-second');
    expect(await companies.findByCalendarTokenHash(first.hash)).toBeNull();
    expect(await companies.findByCalendarTokenHash(second.hash)).toEqual(created);
  });

  it('lists the companies that want e-mail reminders', async () => {
    const { companies } = make();
    const base = {
      tradeName: 'Consultório',
      activityStart: '2024-03-01',
      createdAt: new Date('2026-12-06T12:00:00Z'),
    };
    const on = await companies.create({
      ...base,
      ...settings,
      userId: await newUserId(),
      emailReminders: true,
    });
    const off = await companies.create({
      ...base,
      ...settings,
      userId: await newUserId(),
      emailReminders: false,
    });

    const ids = (await companies.findWithEmailReminders()).map((c) => c.id);

    expect(ids).toContain(on.id);
    expect(ids).not.toContain(off.id);
  });

  it('keeps patients per company and updates them', async () => {
    const { companies, patients } = make();
    const company = await companies.create({
      userId: await newUserId(),
      tradeName: 'Consultório',
      activityStart: '2024-03-01',
      createdAt: new Date(),
      ...settings,
    });
    const other = await companies.create({
      userId: await newUserId(),
      tradeName: 'Outro',
      activityStart: '2024-03-01',
      createdAt: new Date(),
      ...settings,
    });
    const patient = await patients.create({
      companyId: company.id,
      name: 'Ana',
      cpf: '12345678909',
      payer: { name: 'Maria Souza', cpf: null },
      startDate: '2026-12-01',
      frequency: 'weekly',
      sessionFeeCents: 20_000,
      defaultSessionsPerMonth: 4,
      documentType: 'nfse_receipt',
    });

    expect(patient).toEqual({
      id: expect.any(String),
      companyId: company.id,
      name: 'Ana',
      cpf: '12345678909',
      payer: { name: 'Maria Souza', cpf: null },
      startDate: '2026-12-01',
      frequency: 'weekly',
      sessionFeeCents: 20_000,
      defaultSessionsPerMonth: 4,
      documentType: 'nfse_receipt',
      status: 'active',
      erasedAt: null,
    });
    expect(await patients.list(company.id)).toEqual([patient]);
    expect(await patients.find(company.id, patient.id)).toEqual(patient);
    expect(await patients.find(other.id, patient.id)).toBeNull();
    expect(await patients.list(company.id, ['paused'])).toEqual([]);
    expect(await patients.list(other.id)).toEqual([]);
    expect(await patients.update(other.id, patient.id, { status: 'archived' })).toBeNull();
    expect(
      await patients.update(company.id, patient.id, { status: 'paused', name: 'A. Souza' }),
    ).toEqual({
      ...patient,
      status: 'paused',
      name: 'A. Souza',
    });

    const erasedAt = new Date('2026-12-06T12:00:00Z');
    expect(
      await patients.update(company.id, patient.id, { cpf: null, payer: null, erasedAt }),
    ).toMatchObject({ cpf: null, payer: null, erasedAt });

    if (name === 'Prisma') {
      const row = await t.prisma.patient.findUniqueOrThrow({ where: { id: patient.id } });
      // A space never appears in the base64url ciphertext, so a match would be the plaintext.
      expect(row.nameEncrypted).not.toContain('A. Souza');
      expect(row.nameEncrypted).toMatch(/^v\d+\./);
      expect(row.cpfEncrypted).toBeNull();
      expect(row.payerEncrypted).toBeNull();
    }
  });
});
