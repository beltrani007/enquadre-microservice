import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { UNIT_OF_WORK, type UnitOfWork } from '../src/shared/application/unit-of-work';
import { PrismaTransactionHost } from '../src/shared/infrastructure/prisma/transaction-host';
import { uniqueEmail } from './helpers/database';
import { createTestApp, type TestApp } from './helpers/app';

let t: TestApp;
let uow: UnitOfWork;
let host: PrismaTransactionHost;

beforeAll(async () => {
  t = await createTestApp();
  uow = t.app.get(UNIT_OF_WORK);
  host = t.app.get(PrismaTransactionHost);
});

afterAll(async () => {
  await t.app.close();
});

const userCount = (email: string) => t.prisma.user.count({ where: { email } });

describe('unit of work (repositories share one transaction)', () => {
  it('commits every write made through the host', async () => {
    const email = uniqueEmail();
    await uow.run(async () => {
      await host.client.user.create({ data: { email } });
    });
    expect(await userCount(email)).toBe(1);
  });

  it('rolls everything back when the work fails', async () => {
    const email = uniqueEmail();
    await expect(
      uow.run(async () => {
        await host.client.user.create({ data: { email } });
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect(await userCount(email)).toBe(0);
  });

  it('joins the outer transaction when units of work are nested', async () => {
    const email = uniqueEmail();
    await expect(
      uow.run(async () => {
        await uow.run(async () => {
          await host.client.user.create({ data: { email } });
        });
        throw new Error('outer fails');
      }),
    ).rejects.toThrow('outer fails');
    expect(await userCount(email)).toBe(0);
  });

  it('uses the plain client outside a unit of work', async () => {
    const email = uniqueEmail();
    await host.client.user.create({ data: { email } });
    expect(await userCount(email)).toBe(1);
  });
});
