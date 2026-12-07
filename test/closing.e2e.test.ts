import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { uniqueEmail } from './helpers/database';
import { createTestApp, decemberScreenUser, type TestApp } from './helpers/app';

let t: TestApp;

beforeAll(async () => {
  t = await createTestApp();
});

afterAll(async () => {
  await t.app.close();
});

interface Closing {
  month: string;
  closedAt: string | null;
  revenue: { cents: number; source: 'reported' | 'patients' | null };
  checklist: { key: 'invoices_issued' | 'pro_labore_paid'; done: boolean; pending?: number }[];
  projectedFactorR: { month: string; ratio: string; annex: 'III' | 'V' };
  warnings: { code: string }[];
}

async function closing(cookie: string, month = '2026-12') {
  const res = await request(t.server).get(`/v1/closing/${month}`).set('Cookie', cookie).expect(200);
  return res.body as Closing;
}

async function issueAllInvoices(cookie: string) {
  const list = await request(t.server)
    .get('/v1/invoices/2026-12')
    .set('Cookie', cookie)
    .expect(200);
  for (const item of (list.body as { items: { patientId: string }[] }).items) {
    await request(t.server)
      .patch(`/v1/invoices/2026-12/${item.patientId}`)
      .set('Cookie', cookie)
      .send({ invoiceIssued: true })
      .expect(200);
  }
}

describe('closing the month', () => {
  it('shows what is left to do and the Fator R of next month', async () => {
    const body = await closing(await decemberScreenUser(t, uniqueEmail()));

    expect(body).toMatchObject({
      month: '2026-12',
      closedAt: null,
      revenue: { cents: 1_120_000, source: 'patients' },
      checklist: [
        { key: 'invoices_issued', done: false, pending: 2 },
        { key: 'pro_labore_paid', done: false },
      ],
      projectedFactorR: { month: '2027-01', annex: 'III' },
    });
    expect(body.projectedFactorR.ratio.startsWith('0.2800')).toBe(true);
  });

  it('ticks the checklist as invoices are issued and the pró-labore is paid', async () => {
    const cookie = await decemberScreenUser(t, uniqueEmail());
    await issueAllInvoices(cookie);
    await request(t.server)
      .post('/v1/pro-labore/2026-12/payment')
      .set('Cookie', cookie)
      .send({})
      .expect(200);

    const body = await closing(cookie);

    expect(body.checklist).toEqual([
      { key: 'invoices_issued', done: true, pending: 0 },
      { key: 'pro_labore_paid', done: true },
    ]);
  });

  it('closes the month, freezing the forecast revenue and blocking edits', async () => {
    const cookie = await decemberScreenUser(t, uniqueEmail());

    const res = await request(t.server)
      .post('/v1/closing/2026-12')
      .set('Cookie', cookie)
      .send({})
      .expect(200);
    expect(res.body).toMatchObject({
      closedAt: '2026-12-06T12:00:00.000Z',
      revenue: { cents: 1_120_000, source: 'patients' },
    });

    // The checklist no longer moves the revenue of a closed month.
    const list = await request(t.server)
      .get('/v1/invoices/2026-12')
      .set('Cookie', cookie)
      .expect(200);
    const patientId = (list.body as { items: { patientId: string }[] }).items[0]!.patientId;
    const edit = await request(t.server)
      .patch(`/v1/invoices/2026-12/${patientId}`)
      .set('Cookie', cookie)
      .send({ sessions: 1 })
      .expect(409);
    expect(edit.body).toMatchObject({ code: 'month_closed' });

    for (const [method, path, body] of [
      ['put', '/v1/monthly-records/2026-12', { revenueCents: 1 }],
      ['post', '/v1/pro-labore/2026-12/payment', {}],
      ['post', '/v1/closing/2026-12', {}],
    ] as const) {
      const blocked = await request(t.server)
        [method](path)
        .set('Cookie', cookie)
        .send(body)
        .expect(409);
      expect(blocked.body).toMatchObject({ code: 'month_closed' });
    }

    const records = await request(t.server)
      .get('/v1/monthly-records?from=2026-12&to=2026-12')
      .set('Cookie', cookie)
      .expect(200);
    expect(records.body).toMatchObject([
      { month: '2026-12', revenueCents: 1_120_000, revenueSource: 'patients' },
    ]);
  });

  it('only closes months that have started', async () => {
    const cookie = await decemberScreenUser(t, uniqueEmail());

    const res = await request(t.server)
      .post('/v1/closing/2027-01')
      .set('Cookie', cookie)
      .send({})
      .expect(400);
    expect(res.body).toMatchObject({ code: 'month_out_of_range' });
  });
});
