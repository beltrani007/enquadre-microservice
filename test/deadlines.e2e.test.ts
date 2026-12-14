import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { uniqueEmail } from './helpers/database';
import { createTestApp, onboardedUser, type TestApp } from './helpers/app';

let t: TestApp;

beforeAll(async () => {
  t = await createTestApp();
});

afterAll(async () => {
  await t.app.close();
});

interface DeadlineView {
  type: string;
  reference: string;
  frequency: 'monthly' | 'annual';
  nominalDate: string;
  dueDate: string;
  adjustment: string;
  status: string;
  daysUntil: number;
  doneAt: string | null;
}

const items = (res: request.Response) => (res.body as { items: DeadlineView[] }).items;

describe('deadlines screen (PRD RF-12 and RF-13)', () => {
  it('lists the deadlines due in the month, adjusted to business days, with their status', async () => {
    const cookie = await onboardedUser(t, uniqueEmail());

    const res = await request(t.server)
      .get('/v1/deadlines/2026-12')
      .set('Cookie', cookie)
      .expect(200);

    expect(res.body).toMatchObject({ month: '2026-12' });
    expect(items(res)).toEqual([
      {
        type: 'pro_labore',
        reference: '2026-12',
        frequency: 'monthly',
        nominalDate: '2026-12-05',
        dueDate: '2026-12-05',
        adjustment: 'none',
        status: 'overdue',
        daysUntil: -1,
        doneAt: null,
      },
      {
        type: 'darf_inss_irrf',
        reference: '2026-11',
        frequency: 'monthly',
        nominalDate: '2026-12-20',
        dueDate: '2026-12-18',
        adjustment: 'previous_business_day',
        status: 'upcoming',
        daysUntil: 12,
        doneAt: null,
      },
      {
        type: 'das',
        reference: '2026-11',
        frequency: 'monthly',
        nominalDate: '2026-12-20',
        dueDate: '2026-12-21',
        adjustment: 'next_business_day',
        status: 'upcoming',
        daysUntil: 15,
        doneAt: null,
      },
      expect.objectContaining({ type: 'dctfweb', reference: '2026-11', dueDate: '2026-12-31' }),
      expect.objectContaining({ type: 'invoices', reference: '2026-12', dueDate: '2026-12-31' }),
    ]);
  });

  it('accepts months from the activity start to fifteen months ahead', async () => {
    const cookie = await onboardedUser(t, uniqueEmail());

    await request(t.server).get('/v1/deadlines/2024-03').set('Cookie', cookie).expect(200);
    await request(t.server).get('/v1/deadlines/2028-02').set('Cookie', cookie).expect(200);
    const before = await request(t.server)
      .get('/v1/deadlines/2024-02')
      .set('Cookie', cookie)
      .expect(400);
    expect(before.body).toMatchObject({
      code: 'month_out_of_range',
      allowed: { from: '2024-03', to: '2028-02' },
    });
    await request(t.server).get('/v1/deadlines/2028-03').set('Cookie', cookie).expect(400);
    await request(t.server).get('/v1/deadlines/2026-13').set('Cookie', cookie).expect(400);
  });

  it('lists the annual obligations of a year, this year by default', async () => {
    const cookie = await onboardedUser(t, uniqueEmail());

    const next = await request(t.server)
      .get('/v1/deadlines/annual?year=2027')
      .set('Cookie', cookie)
      .expect(200);
    expect(next.body).toMatchObject({ year: 2027 });
    expect(items(next).map((i) => [i.type, i.reference, i.dueDate, i.frequency])).toEqual([
      ['dmed', '2026', '2027-02-26', 'annual'],
      ['defis', '2026', '2027-03-31', 'annual'],
    ]);

    const current = await request(t.server)
      .get('/v1/deadlines/annual')
      .set('Cookie', cookie)
      .expect(200);
    expect(current.body).toMatchObject({ year: 2026 });
    expect(items(current).map((i) => [i.type, i.reference, i.status])).toEqual([
      ['dmed', '2025', 'overdue'],
      ['defis', '2025', 'overdue'],
    ]);

    // Annual items refer to the previous year, so 2024 has none for a company started in 2024.
    const first = await request(t.server)
      .get('/v1/deadlines/annual?year=2024')
      .set('Cookie', cookie)
      .expect(200);
    expect(items(first)).toEqual([]);

    for (const year of ['2023', '2028', 'abc']) {
      const res = await request(t.server)
        .get(`/v1/deadlines/annual?year=${year}`)
        .set('Cookie', cookie)
        .expect(400);
      expect(res.body).toMatchObject({ code: 'invalid_year' });
    }
  });

  it('marks a deadline as done and undoes it', async () => {
    const cookie = await onboardedUser(t, uniqueEmail());

    const done = await request(t.server)
      .put('/v1/deadlines/das/2026-11/done')
      .set('Cookie', cookie)
      .expect(200);
    expect(done.body).toMatchObject({
      type: 'das',
      reference: '2026-11',
      dueDate: '2026-12-21',
      status: 'done',
      doneAt: '2026-12-06T12:00:00.000Z',
    });
    const listed = await request(t.server)
      .get('/v1/deadlines/2026-12')
      .set('Cookie', cookie)
      .expect(200);
    expect(items(listed).find((i) => i.type === 'das')).toMatchObject({ status: 'done' });

    const undone = await request(t.server)
      .delete('/v1/deadlines/das/2026-11/done')
      .set('Cookie', cookie)
      .expect(200);
    expect(undone.body).toMatchObject({ type: 'das', status: 'upcoming', doneAt: null });
    // Undoing twice is harmless.
    await request(t.server)
      .delete('/v1/deadlines/das/2026-11/done')
      .set('Cookie', cookie)
      .expect(200);

    const annual = await request(t.server)
      .put('/v1/deadlines/dmed/2026/done')
      .set('Cookie', cookie)
      .expect(200);
    expect(annual.body).toMatchObject({ type: 'dmed', dueDate: '2027-02-26', status: 'done' });
  });

  it('keeps each company’s marks to itself', async () => {
    const mine = await onboardedUser(t, uniqueEmail());
    const theirs = await onboardedUser(t, uniqueEmail());

    await request(t.server).put('/v1/deadlines/das/2026-11/done').set('Cookie', mine).expect(200);

    const res = await request(t.server)
      .get('/v1/deadlines/2026-12')
      .set('Cookie', theirs)
      .expect(200);
    expect(items(res).find((i) => i.type === 'das')).toMatchObject({ status: 'upcoming' });
  });

  it('rejects unknown obligations, references in the wrong shape and periods out of range', async () => {
    const cookie = await onboardedUser(t, uniqueEmail());
    const put = (path: string) =>
      request(t.server).put(`/v1/deadlines/${path}/done`).set('Cookie', cookie);

    expect((await put('fgts/2026-11').expect(400)).body).toMatchObject({
      code: 'invalid_deadline_type',
    });
    expect((await put('das/2026').expect(400)).body).toMatchObject({ code: 'invalid_reference' });
    expect((await put('dmed/2026-11').expect(400)).body).toMatchObject({
      code: 'invalid_reference',
    });
    // Before the activity start (March 2024) and beyond the fifteen months ahead.
    expect((await put('das/2024-01').expect(400)).body).toMatchObject({
      code: 'month_out_of_range',
    });
    expect((await put('das/2028-02').expect(400)).body).toMatchObject({
      code: 'month_out_of_range',
    });
  });

  it('requires a session and a company', async () => {
    await request(t.server).get('/v1/deadlines/2026-12').expect(401);
  });
});
