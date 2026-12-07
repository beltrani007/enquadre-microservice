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

interface DeadlineItem {
  type: string;
  reference: string;
  dueDate: string;
  status: 'done' | 'overdue' | 'due_today' | 'upcoming';
  daysUntil: number;
}

interface Dashboard {
  month: string;
  revenue: { cents: number; source: 'reported' | 'patients' | null };
  factorR: { ratio: string; annex: 'III' | 'V' };
  das: {
    current: { annex: string; dasCents: number };
    annexIII: { dasCents: number };
    annexV: { dasCents: number };
    savingCents: number;
  };
  minimumProLabore: { amountCents: number; floorApplied: boolean };
  proLabore: { amountCents: number; source: 'reported' | 'minimum'; paidAt: string | null };
  projectedFactorR: { ratio: string; annex: 'III' | 'V' };
  warnings: { code: string; values: Record<string, unknown> }[];
  tasks: { done: number; total: number };
  deadlines: { overdue: DeadlineItem[]; upcoming: DeadlineItem[] };
  series: { month: string; revenueCents: number | null; proLaboreCents: number | null }[];
  tables: { simples: string; payroll: string };
  trail: { key: string }[];
}

async function dashboard(cookie: string, month = '2026-12') {
  const res = await request(t.server)
    .get(`/v1/dashboard/${month}`)
    .set('Cookie', cookie)
    .expect(200);
  return res.body as Dashboard;
}

describe('dashboard (PRD RF-03 to RF-08)', () => {
  it('reproduces the numbers of the December 2026 screen', async () => {
    const body = await dashboard(await decemberScreenUser(t, uniqueEmail()));

    expect(body.month).toBe('2026-12');
    expect(body.revenue).toEqual({ cents: 1_120_000, source: 'patients' });
    expect(body.factorR).toMatchObject({ ratio: '0.28', annex: 'III' });
    expect(body.das.current).toMatchObject({ annex: 'III', dasCents: 67_200 });
    expect(body.das.annexIII.dasCents).toBe(67_200);
    expect(body.das.savingCents).toBe(106_400);
    expect(body.minimumProLabore).toMatchObject({ amountCents: 314_000, floorApplied: false });
    expect(body.proLabore).toEqual({ amountCents: 314_000, source: 'minimum', paidAt: null });
    // (30,800 + 3,140) / 121,200 = 28.0%
    expect(body.projectedFactorR.ratio.startsWith('0.2800')).toBe(true);
    expect(body.projectedFactorR.annex).toBe('III');
    expect(body.warnings).toEqual([]);
    expect(body.tables).toEqual({ simples: expect.any(String), payroll: expect.any(String) });
    expect(body.trail.map((s) => s.key)).toContain('minimum_pro_labore');
  });

  it('lists the overdue deadlines and the next 30 days, and counts the tasks of the month', async () => {
    const body = await dashboard(await decemberScreenUser(t, uniqueEmail()));

    // Today is 2026-12-06; the December pró-labore was due on the 5th.
    expect(body.deadlines.overdue).toEqual([
      {
        type: 'pro_labore',
        reference: '2026-12',
        dueDate: '2026-12-05',
        status: 'overdue',
        daysUntil: -1,
      },
    ]);
    expect(body.deadlines.upcoming.map((d) => [d.type, d.reference, d.dueDate])).toEqual([
      ['darf_inss_irrf', '2026-11', '2026-12-18'],
      ['das', '2026-11', '2026-12-21'],
      ['dctfweb', '2026-11', '2026-12-31'],
      ['invoices', '2026-12', '2026-12-31'],
      ['pro_labore', '2027-01', '2027-01-05'],
    ]);
    expect(body.tasks).toEqual({ done: 0, total: 5 });
  });

  it('shows the revenue and pró-labore of each month of the year for the chart', async () => {
    const body = await dashboard(await decemberScreenUser(t, uniqueEmail()));

    expect(body.series.map((s) => s.month)).toEqual([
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
    expect(body.series[0]).toEqual({
      month: '2026-01',
      revenueCents: 920_000,
      proLaboreCents: 270_000,
    });
    // December: the patients forecast and, until it is reported, the minimum pró-labore.
    expect(body.series[11]).toEqual({
      month: '2026-12',
      revenueCents: 1_120_000,
      proLaboreCents: null,
    });
  });

  it('uses the reported revenue and pró-labore and warns when the pró-labore is too low', async () => {
    const cookie = await decemberScreenUser(t, uniqueEmail());
    await request(t.server)
      .put('/v1/monthly-records/2026-12')
      .set('Cookie', cookie)
      .send({ revenueCents: 1_200_000, proLaboreCents: 280_000 })
      .expect(200);

    const body = await dashboard(cookie);

    expect(body.revenue).toEqual({ cents: 1_200_000, source: 'reported' });
    expect(body.proLabore).toMatchObject({ amountCents: 280_000, source: 'reported' });
    expect(body.warnings.map((w) => w.code)).toContain('pro_labore_below_minimum');
  });

  it('warns about a high revenue month (RF-08)', async () => {
    const cookie = await onboardedUser(t, uniqueEmail());
    await request(t.server)
      .put('/v1/monthly-records/2026-12')
      .set('Cookie', cookie)
      .send({ revenueCents: 1_500_000 })
      .expect(200);

    const body = await dashboard(cookie);

    expect(body.warnings).toContainEqual({
      code: 'high_revenue_month',
      values: {
        revenueCents: 1_500_000,
        averageRevenueCents: 1_000_000,
        extraProLaboreCents: 140_000,
      },
    });
  });

  it('warns about an incomplete history when months are missing', async () => {
    const cookie = await onboardedUser(t, uniqueEmail(), {
      activityStart: '2025-06-01',
      history: [{ month: '2026-11', revenueCents: 1_000_000, proLaboreCents: 280_000 }],
    });

    const body = await dashboard(cookie);

    expect(body.warnings.map((w) => w.code)).toContain('incomplete_history');
  });

  it('rejects months before the activity start or after next month', async () => {
    const cookie = await onboardedUser(t, uniqueEmail());

    for (const month of ['2024-02', '2027-02']) {
      const res = await request(t.server)
        .get(`/v1/dashboard/${month}`)
        .set('Cookie', cookie)
        .expect(400);
      expect(res.body).toMatchObject({ code: 'month_out_of_range' });
    }
    await request(t.server).get('/v1/dashboard/2026-13').set('Cookie', cookie).expect(400);
  });

  it('requires a session and a company', async () => {
    await request(t.server).get('/v1/dashboard/2026-12').expect(401);
  });
});
