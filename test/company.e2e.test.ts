import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { uniqueEmail } from './helpers/database';
import { createTestApp, login, onboardedUser, twelveMonths, type TestApp } from './helpers/app';

let t: TestApp;

beforeAll(async () => {
  t = await createTestApp();
});

afterAll(async () => {
  await t.app.close();
});

const onboarding = {
  tradeName: 'Consultório Ana',
  activityStart: '2024-03-01',
  termsVersion: '2026-12',
  history: twelveMonths(),
};

describe('POST /v1/onboarding', () => {
  it('creates the company with the plan defaults and the 12 previous months', async () => {
    const email = uniqueEmail();
    const cookie = await login(t, email);

    const res = await request(t.server)
      .post('/v1/onboarding')
      .set('Cookie', cookie)
      .send(onboarding)
      .expect(201);

    expect(res.body).toMatchObject({
      tradeName: 'Consultório Ana',
      activityStart: '2024-03-01',
      factorRTarget: 0.28,
      includeCppInPayroll: false,
      proLaboreDay: 5,
      invoiceMode: 'last_business_day',
      invoiceDay: null,
      irrfDependents: 0,
      emailReminders: true,
    });
    const user = await t.prisma.user.findUniqueOrThrow({
      where: { email },
      include: { company: { include: { monthlyRecords: true } } },
    });
    expect(user.termsVersion).toBe('2026-12');
    expect(user.termsAcceptedAt).toEqual(t.clock.now());
    expect(user.company?.monthlyRecords).toHaveLength(12);
    const me = await request(t.server).get('/v1/auth/me').set('Cookie', cookie).expect(200);
    expect(me.body).toMatchObject({ hasCompany: true });
  });

  it('accepts settings at onboarding', async () => {
    const cookie = await login(t, uniqueEmail());
    const res = await request(t.server)
      .post('/v1/onboarding')
      .set('Cookie', cookie)
      .send({
        ...onboarding,
        settings: { factorRTarget: 0.29, invoiceMode: 'fixed_day', invoiceDay: 10 },
      })
      .expect(201);

    expect(res.body).toMatchObject({
      factorRTarget: 0.29,
      invoiceMode: 'fixed_day',
      invoiceDay: 10,
    });
  });

  it('happens once per user', async () => {
    const cookie = await onboardedUser(t, uniqueEmail());
    await request(t.server)
      .post('/v1/onboarding')
      .set('Cookie', cookie)
      .send(onboarding)
      .expect(409);
  });

  it('is all or nothing', async () => {
    const email = uniqueEmail();
    const cookie = await login(t, email);
    const history = [...twelveMonths(), twelveMonths()[0]!];

    await request(t.server)
      .post('/v1/onboarding')
      .set('Cookie', cookie)
      .send({ ...onboarding, history })
      .expect(400);
    expect(await t.prisma.company.count({ where: { user: { email } } })).toBe(0);
  });

  it.each([
    [
      'a month that has not ended yet',
      { history: [{ month: '2026-12', revenueCents: 1, proLaboreCents: 1 }] },
    ],
    ['a month before the activity start', { activityStart: '2026-01-15' }],
    [
      'amounts in reais instead of cents',
      { history: [{ month: '2026-11', revenueCents: 10.5, proLaboreCents: 1 }] },
    ],
    ['a negative amount', { history: [{ month: '2026-11', revenueCents: -1, proLaboreCents: 1 }] }],
    ['a target outside 28% to 30%', { settings: { factorRTarget: 0.27 } }],
    ['fixed invoice day without the day', { settings: { invoiceMode: 'fixed_day' } }],
    ['a pró-labore day after the 28th', { settings: { proLaboreDay: 30 } }],
    ['no terms version', { termsVersion: undefined }],
  ])('rejects %s', async (_, override) => {
    const cookie = await login(t, uniqueEmail());
    await request(t.server)
      .post('/v1/onboarding')
      .set('Cookie', cookie)
      .send({ ...onboarding, ...override })
      .expect(400);
  });
});

describe('company settings', () => {
  it('answers 403 company_required before the onboarding', async () => {
    const cookie = await login(t, uniqueEmail());
    const res = await request(t.server).get('/v1/company').set('Cookie', cookie).expect(403);
    expect(res.body).toMatchObject({ code: 'company_required' });
  });

  it('reads and updates the settings', async () => {
    const cookie = await onboardedUser(t, uniqueEmail());

    const updated = await request(t.server)
      .patch('/v1/company')
      .set('Cookie', cookie)
      .send({ factorRTarget: 0.3, includeCppInPayroll: true, irrfDependents: 2, proLaboreDay: 10 })
      .expect(200);
    expect(updated.body).toMatchObject({
      factorRTarget: 0.3,
      includeCppInPayroll: true,
      irrfDependents: 2,
      proLaboreDay: 10,
    });

    const read = await request(t.server).get('/v1/company').set('Cookie', cookie).expect(200);
    expect(read.body).toEqual(updated.body);
  });

  it('keeps the invoice day consistent with the invoice mode', async () => {
    const cookie = await onboardedUser(t, uniqueEmail());

    await request(t.server)
      .patch('/v1/company')
      .set('Cookie', cookie)
      .send({ invoiceMode: 'fixed_day' })
      .expect(400);
    await request(t.server)
      .patch('/v1/company')
      .set('Cookie', cookie)
      .send({ invoiceMode: 'fixed_day', invoiceDay: 15 })
      .expect(200);
    const res = await request(t.server)
      .patch('/v1/company')
      .set('Cookie', cookie)
      .send({ invoiceMode: 'per_session' })
      .expect(200);
    expect(res.body).toMatchObject({ invoiceMode: 'per_session', invoiceDay: null });
  });

  it('rejects fields that are not settings', async () => {
    const cookie = await onboardedUser(t, uniqueEmail());
    await request(t.server)
      .patch('/v1/company')
      .set('Cookie', cookie)
      .send({ userId: '00000000-0000-0000-0000-000000000000' })
      .expect(400);
  });
});
