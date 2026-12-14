import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { SentReminderRepository } from '../../src/modules/reminders/application/ports/sent-reminder.repository';
import { PrismaSentReminderRepository } from '../../src/modules/reminders/infrastructure/prisma-sent-reminder.repository';
import { PrismaTransactionHost } from '../../src/shared/infrastructure/prisma/transaction-host';
import { InMemorySentReminderRepository } from '../fakes/reminders';
import { uniqueEmail } from '../helpers/database';
import { createTestApp, type TestApp } from '../helpers/app';

let t: TestApp;

beforeAll(async () => {
  t = await createTestApp();
});

afterAll(async () => {
  await t.app.close();
});

const implementations: [string, () => SentReminderRepository][] = [
  ['in memory', () => new InMemorySentReminderRepository()],
  ['Prisma', () => new PrismaSentReminderRepository(t.app.get(PrismaTransactionHost))],
];

async function newCompanyId(): Promise<string> {
  const user = await t.prisma.user.create({ data: { email: uniqueEmail() } });
  const company = await t.prisma.company.create({
    data: { userId: user.id, tradeName: 'Consultório', activityStart: new Date('2024-03-01') },
  });
  return company.id;
}

const at = new Date('2026-12-17T11:00:00Z');
const darf = {
  type: 'darf_inss_irrf' as const,
  reference: '2026-11',
  moment: 'day_before' as const,
};
const das = { type: 'das' as const, reference: '2026-11', moment: 'day_before' as const };

describe.each(implementations)('sent reminder repository contract: %s', (_, make) => {
  it('claims each reminder once per company and moment', async () => {
    const sent = make();
    const a = await newCompanyId();
    const b = await newCompanyId();
    const of = (companyId: string, ...keys: (typeof darf | typeof das)[]) =>
      keys.map((k) => ({ companyId, ...k }));

    expect(await sent.claim(of(a, darf), at)).toEqual(of(a, darf));
    expect(await sent.claim([...of(a, darf, das), ...of(b, darf)], at)).toEqual(
      expect.arrayContaining([...of(a, das), ...of(b, darf)]),
    );
    expect(await sent.claim([...of(a, darf, das), ...of(b, darf)], at)).toEqual([]);
    expect(await sent.claim([{ companyId: a, ...darf, moment: 'same_day' }], at)).toHaveLength(1);
    expect(await sent.claim([], at)).toEqual([]);
  });

  it('gives a reminder to only one of two runs at the same time', async () => {
    const sent = make();
    const companyId = await newCompanyId();
    const keys = [darf, das].map((k) => ({ companyId, ...k }));

    const runs = await Promise.all([sent.claim(keys, at), sent.claim(keys, at)]);

    expect(runs.flat()).toHaveLength(2);
  });

  it('releases reminders so a later run can claim them again', async () => {
    const sent = make();
    const companyId = await newCompanyId();
    const keys = [darf, das].map((k) => ({ companyId, ...k }));
    await sent.claim(keys, at);

    await sent.release([keys[0]!]);
    await sent.release([]);

    expect(await sent.claim(keys, at)).toEqual([keys[0]]);
  });
});
