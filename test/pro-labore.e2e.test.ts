import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { uniqueEmail } from './helpers/database';
import { createTestApp, decemberScreenUser, onboardedUser, type TestApp } from './helpers/app';

let t: TestApp;

beforeAll(async () => {
  t = await createTestApp();
});

afterAll(async () => {
  await t.app.close();
});

interface ProLaboreView {
  month: string;
  amountCents: number;
  source: 'reported' | 'minimum';
  paidAt: string | null;
  dueDate: string;
  minimumProLabore: { amountCents: number };
  cost: {
    grossCents: number;
    inssCents: number;
    irrfCents: number;
    netCents: number;
    darfCents: number;
  };
  projectedFactorR: { ratio: string; annex: 'III' | 'V' };
  warnings: { code: string }[];
  trail: { key: string }[];
}

async function companyId(email: string): Promise<string> {
  const user = await t.prisma.user.findUniqueOrThrow({
    where: { email },
    include: { company: true },
  });
  return user.company!.id;
}

describe('pró-labore (PRD RF-05 and RF-06)', () => {
  it('shows the minimum pró-labore of December 2026 and its cost', async () => {
    const cookie = await decemberScreenUser(t, uniqueEmail());

    const res = await request(t.server)
      .get('/v1/pro-labore/2026-12')
      .set('Cookie', cookie)
      .expect(200);
    const body = res.body as ProLaboreView;

    expect(body).toMatchObject({
      month: '2026-12',
      amountCents: 314_000,
      source: 'minimum',
      paidAt: null,
      dueDate: '2026-12-05',
      minimumProLabore: { amountCents: 314_000 },
      cost: {
        grossCents: 314_000,
        inssCents: 34_540,
        irrfCents: 0,
        netCents: 279_460,
        darfCents: 34_540,
      },
    });
    expect(body.trail.map((s) => s.key)).toEqual(
      expect.arrayContaining(['minimum_pro_labore', 'projected_factor_r']),
    );
  });

  it('records the payment, marks the deadline as done and audits the calculation', async () => {
    const email = uniqueEmail();
    const cookie = await decemberScreenUser(t, email);

    const res = await request(t.server)
      .post('/v1/pro-labore/2026-12/payment')
      .set('Cookie', cookie)
      .send({})
      .expect(200);
    const body = res.body as ProLaboreView;

    expect(body).toMatchObject({ amountCents: 314_000, source: 'reported' });
    expect(body.paidAt).toBe('2026-12-06T12:00:00.000Z');

    const id = await companyId(email);
    const record = await t.prisma.monthlyRecord.findUniqueOrThrow({
      where: { companyId_month: { companyId: id, month: '2026-12' } },
    });
    expect(record.proLaboreCents).toBe(314_000);
    expect(record.proLaborePaidAt?.toISOString()).toBe('2026-12-06T12:00:00.000Z');

    const status = await t.prisma.obligationStatus.findUniqueOrThrow({
      where: {
        companyId_type_reference: { companyId: id, type: 'pro_labore', reference: '2026-12' },
      },
    });
    expect(status.dueDate.toISOString().slice(0, 10)).toBe('2026-12-05');

    const audits = await t.prisma.auditedCalculation.findMany({ where: { companyId: id } });
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      month: '2026-12',
      taxTableIds: expect.arrayContaining([expect.any(String)]),
      engineVersion: expect.stringMatching(/^\d+\.\d+\.\d+$/),
    });
    expect(audits[0]!.inputs).toMatchObject({
      month: '2026-12',
      current: { revenueCents: 1_120_000, proLaboreCents: 314_000 },
    });
    expect(audits[0]!.result).toMatchObject({
      evaluatedProLabore: { amountCents: 314_000, source: 'reported' },
    });

    const dashboard = await request(t.server)
      .get('/v1/dashboard/2026-12')
      .set('Cookie', cookie)
      .expect(200);
    expect(dashboard.body).toMatchObject({
      tasks: { done: 1, total: 5 },
      deadlines: { overdue: [] },
      proLabore: { amountCents: 314_000, source: 'reported' },
    });
  });

  it('accepts another amount and warns when it is below the minimum', async () => {
    const cookie = await decemberScreenUser(t, uniqueEmail());

    const res = await request(t.server)
      .post('/v1/pro-labore/2026-12/payment')
      .set('Cookie', cookie)
      .send({ amountCents: 300_000 })
      .expect(200);

    expect(res.body).toMatchObject({ amountCents: 300_000, source: 'reported' });
    expect((res.body as ProLaboreView).warnings.map((w) => w.code)).toContain(
      'pro_labore_below_minimum',
    );
  });

  it('keeps one audit per payment when the payment is corrected', async () => {
    const email = uniqueEmail();
    const cookie = await decemberScreenUser(t, email);
    for (const amountCents of [314_000, 320_000]) {
      await request(t.server)
        .post('/v1/pro-labore/2026-12/payment')
        .set('Cookie', cookie)
        .send({ amountCents })
        .expect(200);
    }

    const id = await companyId(email);
    expect(await t.prisma.auditedCalculation.count({ where: { companyId: id } })).toBe(2);
    const record = await t.prisma.monthlyRecord.findUniqueOrThrow({
      where: { companyId_month: { companyId: id, month: '2026-12' } },
    });
    expect(record.proLaboreCents).toBe(320_000);
  });

  it('rejects invalid amounts and future months', async () => {
    const cookie = await onboardedUser(t, uniqueEmail());

    await request(t.server)
      .post('/v1/pro-labore/2026-12/payment')
      .set('Cookie', cookie)
      .send({ amountCents: -1 })
      .expect(400);
    const res = await request(t.server)
      .post('/v1/pro-labore/2027-01/payment')
      .set('Cookie', cookie)
      .send({})
      .expect(400);
    expect(res.body).toMatchObject({ code: 'month_out_of_range' });
  });
});
