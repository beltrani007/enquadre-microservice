import { afterAll, describe, expect, it } from 'vitest';
import { PAYROLL_TABLES, SIMPLES_TABLES } from '../src/tax-engine';
import { seedTaxTables } from '../src/shared/infrastructure/tax-tables/seed-tax-tables';
import { createTestPrisma, uniqueEmail } from './helpers/database';

const prisma = createTestPrisma();

afterAll(async () => {
  await prisma.$disconnect();
});

async function createCompany() {
  return prisma.user.create({
    data: {
      email: uniqueEmail(),
      company: { create: { tradeName: 'Consultório', activityStart: new Date('2024-03-01') } },
    },
    include: { company: true },
  });
}

describe('tax table seed', () => {
  it('stores every versioned JSON table and is idempotent', async () => {
    await seedTaxTables(prisma);
    await seedTaxTables(prisma);

    const ids = [...SIMPLES_TABLES, ...PAYROLL_TABLES].map((table) => table.id);
    const rows = await prisma.taxTable.findMany({ where: { id: { in: ids } } });
    expect(rows.map((row) => row.id).sort()).toEqual([...ids].sort());
    const payroll = rows.find((row) => row.kind === 'payroll');
    expect(payroll).toMatchObject({ validFrom: '2026-01', validTo: '2026-12' });
    expect(payroll?.data).toEqual(PAYROLL_TABLES[0]);
  });

  it('refuses to change a table already stored (a new validity is a new table)', async () => {
    await seedTaxTables(prisma);
    const table = PAYROLL_TABLES[0]!;
    const changed = { ...table, minimumWageCents: table.minimumWageCents + 1 };

    await expect(seedTaxTables(prisma, { payroll: [changed] })).rejects.toThrow(/payroll-2026/);
  });
});

describe('schema', () => {
  it('applies the company defaults from the plan', async () => {
    const { company } = await createCompany();

    expect(company).toMatchObject({
      includeCppInPayroll: false,
      proLaboreDay: 5,
      invoiceMode: 'last_business_day',
      irrfDependents: 0,
      emailReminders: true,
    });
    expect(company?.factorRTarget.toString()).toBe('0.28');
  });

  it('allows one company per user', async () => {
    const user = await createCompany();

    await expect(
      prisma.company.create({
        data: { userId: user.id, tradeName: 'Outra', activityStart: new Date('2025-01-01') },
      }),
    ).rejects.toThrow();
  });

  it('keeps one monthly record per company and month', async () => {
    const { company } = await createCompany();
    const record = { companyId: company!.id, month: '2026-11', revenueCents: 1_000_000 };
    await prisma.monthlyRecord.create({ data: record });

    await expect(prisma.monthlyRecord.create({ data: record })).rejects.toThrow();
  });

  it('deletes every row of the account when the user is deleted (RNF-03)', async () => {
    const user = await createCompany();
    const companyId = user.company!.id;
    await prisma.session.create({
      data: {
        userId: user.id,
        tokenHash: `hash-${user.id}`,
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    await prisma.monthlyRecord.create({ data: { companyId, month: '2026-11', revenueCents: 1 } });
    const patient = await prisma.patient.create({
      data: {
        companyId,
        nicknameEncrypted: 'v1.x.y',
        sessionFeeCents: 20_000,
        defaultSessionsPerMonth: 4,
      },
    });
    await prisma.patientMonth.create({
      data: { patientId: patient.id, month: '2026-11', sessions: 4, sessionFeeCents: 20_000 },
    });
    await prisma.obligationStatus.create({
      data: {
        companyId,
        type: 'das',
        reference: '2026-10',
        dueDate: new Date('2026-11-20'),
        doneAt: new Date(),
      },
    });
    await prisma.auditedCalculation.create({
      data: {
        companyId,
        month: '2026-11',
        inputs: {},
        result: {},
        taxTableIds: ['payroll-2026'],
        engineVersion: 'test',
      },
    });
    await prisma.sentReminder.create({
      data: {
        companyId,
        type: 'das',
        reference: '2026-10',
        moment: 'day_before',
        channel: 'email',
      },
    });

    await prisma.user.delete({ where: { id: user.id } });

    const counts = await Promise.all([
      prisma.company.count({ where: { id: companyId } }),
      prisma.session.count({ where: { userId: user.id } }),
      prisma.monthlyRecord.count({ where: { companyId } }),
      prisma.patient.count({ where: { companyId } }),
      prisma.patientMonth.count({ where: { patientId: patient.id } }),
      prisma.obligationStatus.count({ where: { companyId } }),
      prisma.auditedCalculation.count({ where: { companyId } }),
      prisma.sentReminder.count({ where: { companyId } }),
    ]);
    expect(counts).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
  });
});
