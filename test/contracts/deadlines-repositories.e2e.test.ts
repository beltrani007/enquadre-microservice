import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ObligationStatusRepository } from '../../src/modules/deadlines/application/ports/obligation-status.repository';
import { PrismaObligationStatusRepository } from '../../src/modules/deadlines/infrastructure/prisma-obligation-status.repository';
import { PrismaTransactionHost } from '../../src/shared/infrastructure/prisma/transaction-host';
import { InMemoryObligationStatusRepository } from '../fakes/deadlines';
import { uniqueEmail } from '../helpers/database';
import { createTestApp, type TestApp } from '../helpers/app';

let t: TestApp;

beforeAll(async () => {
  t = await createTestApp();
});

afterAll(async () => {
  await t.app.close();
});

const implementations: [string, () => ObligationStatusRepository][] = [
  ['in memory', () => new InMemoryObligationStatusRepository()],
  ['Prisma', () => new PrismaObligationStatusRepository(t.app.get(PrismaTransactionHost))],
];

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

describe.each(implementations)('obligation status repository contract: %s', (_, make) => {
  it('marks obligations as done per company and updates the date', async () => {
    const statuses = make();
    const companyId = await newCompanyId();
    const otherId = await newCompanyId();
    const proLabore = { type: 'pro_labore' as const, reference: '2026-12' };
    const first = new Date('2026-12-06T12:00:00Z');
    const second = new Date('2026-12-07T09:00:00Z');

    expect(await statuses.findDone(companyId, [proLabore])).toEqual([]);
    await statuses.markDone(companyId, { ...proLabore, dueDate: '2026-12-05' }, first);
    await statuses.markDone(
      companyId,
      { type: 'defis', reference: '2025', dueDate: '2026-03-31' },
      first,
    );

    expect(
      await statuses.findDone(companyId, [proLabore, { type: 'das', reference: '2026-11' }]),
    ).toEqual([{ ...proLabore, doneAt: first }]);
    expect(await statuses.findDone(otherId, [proLabore])).toEqual([]);
    expect(await statuses.findDone(companyId, [])).toEqual([]);

    await statuses.markDone(companyId, { ...proLabore, dueDate: '2026-12-05' }, second);
    expect(await statuses.findDone(companyId, [proLabore])).toEqual([
      { ...proLabore, doneAt: second },
    ]);
  });

  it('undoes a mark of its own company only', async () => {
    const statuses = make();
    const companyId = await newCompanyId();
    const otherId = await newCompanyId();
    const das = { type: 'das' as const, reference: '2026-11', dueDate: '2026-12-21' };
    const at = new Date('2026-12-06T12:00:00Z');
    await statuses.markDone(companyId, das, at);
    await statuses.markDone(otherId, das, at);

    await statuses.unmarkDone(companyId, das);
    await statuses.unmarkDone(companyId, das);

    expect(await statuses.findDone(companyId, [das])).toEqual([]);
    expect(await statuses.findDone(otherId, [das])).toHaveLength(1);
  });

  it('finds the marks of many companies at once', async () => {
    const statuses = make();
    const a = await newCompanyId();
    const b = await newCompanyId();
    const c = await newCompanyId();
    const das = { type: 'das' as const, reference: '2026-11', dueDate: '2026-12-21' };
    const at = new Date('2026-12-06T12:00:00Z');
    await statuses.markDone(a, das, at);
    await statuses.markDone(c, das, at);

    const done = await statuses.findDoneOfCompanies([a, b], [das]);

    expect(done).toEqual([{ companyId: a, type: 'das', reference: '2026-11', doneAt: at }]);
    expect(await statuses.findDoneOfCompanies([], [das])).toEqual([]);
    expect(await statuses.findDoneOfCompanies([a], [])).toEqual([]);
  });
});
