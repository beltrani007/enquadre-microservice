import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { uniqueEmail } from './helpers/database';
import { createPatient, createTestApp, onboardedUser, type TestApp } from './helpers/app';

let t: TestApp;

beforeAll(async () => {
  t = await createTestApp();
});

afterAll(async () => {
  await t.app.close();
});

interface MonthlyRecord {
  month: string;
  revenueCents: number | null;
  revenueSource: 'reported' | 'patients' | null;
  reportedRevenueCents: number | null;
  patientsRevenueCents: number | null;
  proLaboreCents: number | null;
  otherPayrollCents: number;
  actualDasCents: number | null;
  proLaborePaidAt: string | null;
  closedAt: string | null;
}

async function records(cookie: string, query = '') {
  const res = await request(t.server)
    .get(`/v1/monthly-records${query}`)
    .set('Cookie', cookie)
    .expect(200);
  return res.body as MonthlyRecord[];
}

async function withPatients() {
  const cookie = await onboardedUser(t, uniqueEmail());
  await createPatient(t, cookie, {
    nickname: 'Ana',
    sessionFeeCents: 20_000,
    defaultSessionsPerMonth: 4,
  });
  await createPatient(t, cookie, {
    nickname: 'Bia',
    sessionFeeCents: 25_000,
    defaultSessionsPerMonth: 2,
  });
  return cookie;
}

describe('monthly records (PRD RF-01 and RF-02)', () => {
  it('lists the last 12 months by default, ending in the current month', async () => {
    const cookie = await onboardedUser(t, uniqueEmail());
    const list = await records(cookie);

    expect(list.map((r) => r.month)).toEqual([
      '2026-01',
      '2026-02',
      '2026-03',
      '2026-04',
      '2026-05',
      '2026-06',
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
      '2026-11',
      '2026-12',
    ]);
    expect(list[10]).toMatchObject({
      month: '2026-11',
      revenueCents: 1_000_000,
      revenueSource: 'reported',
      proLaboreCents: 280_000,
      otherPayrollCents: 0,
    });
  });

  it('forecasts the revenue of the month from the patients (sessions × fee)', async () => {
    const cookie = await withPatients();

    const [december] = await records(cookie, '?from=2026-12&to=2026-12');

    expect(december).toMatchObject({
      month: '2026-12',
      revenueCents: 130_000,
      revenueSource: 'patients',
      reportedRevenueCents: null,
      patientsRevenueCents: 130_000,
      proLaboreCents: null,
    });
  });

  it('follows the checklist when sessions change', async () => {
    const cookie = await withPatients();
    const list = (
      await request(t.server).get('/v1/invoices/2026-12').set('Cookie', cookie).expect(200)
    ).body as {
      items: { patientId: string }[];
    };
    await request(t.server)
      .patch(`/v1/invoices/2026-12/${list.items[0]!.patientId}`)
      .set('Cookie', cookie)
      .send({ sessions: 5 })
      .expect(200);

    const [december] = await records(cookie, '?from=2026-12&to=2026-12');
    expect(december).toMatchObject({ revenueCents: 150_000, revenueSource: 'patients' });
  });

  it('lets the user override the forecast and go back to it', async () => {
    const cookie = await withPatients();

    const put = await request(t.server)
      .put('/v1/monthly-records/2026-12')
      .set('Cookie', cookie)
      .send({ revenueCents: 1_120_000, proLaboreCents: 314_000, otherPayrollCents: 5_000 })
      .expect(200);
    expect(put.body).toMatchObject({
      month: '2026-12',
      revenueCents: 1_120_000,
      revenueSource: 'reported',
      reportedRevenueCents: 1_120_000,
      patientsRevenueCents: 130_000,
      proLaboreCents: 314_000,
      otherPayrollCents: 5_000,
    });

    const back = await request(t.server)
      .put('/v1/monthly-records/2026-12')
      .set('Cookie', cookie)
      .send({ revenueCents: null })
      .expect(200);
    expect(back.body).toMatchObject({
      revenueCents: 130_000,
      revenueSource: 'patients',
      proLaboreCents: 314_000,
    });
  });

  it('corrects a past month, including the actual DAS', async () => {
    const cookie = await onboardedUser(t, uniqueEmail());

    await request(t.server)
      .put('/v1/monthly-records/2026-03')
      .set('Cookie', cookie)
      .send({ revenueCents: 1_050_000, actualDasCents: 63_000 })
      .expect(200);

    const [march] = await records(cookie, '?from=2026-03&to=2026-03');
    expect(march).toMatchObject({
      revenueCents: 1_050_000,
      proLaboreCents: 280_000,
      actualDasCents: 63_000,
    });
  });

  it('shows months without data as empty', async () => {
    const cookie = await onboardedUser(t, uniqueEmail());
    const [month] = await records(cookie, '?from=2025-06&to=2025-06');
    expect(month).toMatchObject({
      month: '2025-06',
      revenueCents: null,
      revenueSource: null,
      proLaboreCents: null,
    });
  });

  it.each([
    ['a future month', '/v1/monthly-records/2027-01', { revenueCents: 1 }],
    ['a month before the activity start', '/v1/monthly-records/2024-02', { revenueCents: 1 }],
    ['an invalid month', '/v1/monthly-records/2026-13', { revenueCents: 1 }],
    ['amounts in reais', '/v1/monthly-records/2026-11', { revenueCents: 10.5 }],
  ])('rejects %s', async (_, path, body) => {
    const cookie = await onboardedUser(t, uniqueEmail());
    await request(t.server).put(path).set('Cookie', cookie).send(body).expect(400);
  });

  it('rejects ranges that are inverted or longer than 36 months', async () => {
    const cookie = await onboardedUser(t, uniqueEmail());
    await request(t.server)
      .get('/v1/monthly-records?from=2026-12&to=2026-01')
      .set('Cookie', cookie)
      .expect(400);
    await request(t.server)
      .get('/v1/monthly-records?from=2023-01&to=2026-12')
      .set('Cookie', cookie)
      .expect(400);
  });
});
