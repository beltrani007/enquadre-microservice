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

interface CalendarLink {
  url: string | null;
  webcalUrl: string | null;
}

/** The feed path of a link, as the calendar app requests it. */
const feedPath = (link: CalendarLink) => new URL(link.url!).pathname;

async function renew(cookie: string): Promise<CalendarLink> {
  const res = await request(t.server)
    .post('/v1/calendar/link/renew')
    .set('Cookie', cookie)
    .expect(200);
  return res.body as CalendarLink;
}

describe('calendar feed (PRD RF-14)', () => {
  it('creates a secret link the settings screen can show again', async () => {
    const cookie = await onboardedUser(t, uniqueEmail());

    const none = await request(t.server).get('/v1/calendar/link').set('Cookie', cookie).expect(200);
    expect(none.body).toEqual({ url: null, webcalUrl: null });

    const link = await renew(cookie);
    expect(link.url).toMatch(/^http:\/\/localhost:3000\/v1\/calendar\/[A-Za-z0-9_-]{43}\.ics$/);
    expect(link.webcalUrl).toBe(link.url!.replace(/^http:/, 'webcal:'));

    const again = await request(t.server)
      .get('/v1/calendar/link')
      .set('Cookie', cookie)
      .expect(200);
    expect(again.body).toEqual(link);
  });

  it('stores only the hash and an encrypted copy of the token', async () => {
    const email = uniqueEmail();
    const cookie = await onboardedUser(t, email);
    const link = await renew(cookie);
    const token = /\/calendar\/(.+)\.ics$/.exec(link.url!)![1]!;

    const row = await t.prisma.company.findFirstOrThrow({ where: { user: { email } } });
    expect(row.calendarTokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.calendarTokenHash).not.toBe(token);
    expect(row.calendarTokenEncrypted).not.toContain(token);
  });

  it('serves the deadlines as an .ics feed, with no session and no patient data', async () => {
    const cookie = await onboardedUser(t, uniqueEmail());
    await createPatient(t, cookie, {
      nickname: 'Joana Sigilo',
      sessionFeeCents: 20_000,
      defaultSessionsPerMonth: 4,
    });
    const link = await renew(cookie);

    const res = await request(t.server).get(feedPath(link)).expect(200);

    expect(res.headers['content-type']).toBe('text/calendar; charset=utf-8');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.text.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(res.text).toContain('SUMMARY:Pagar o DAS de 11/2026\r\n');
    expect(res.text).toContain('DTSTART;VALUE=DATE:20261221\r\n');
    expect(res.text).not.toContain('Joana');
    expect(res.text).not.toContain('Consultório Ana');
  });

  it('stops serving the old link once it is renewed', async () => {
    const cookie = await onboardedUser(t, uniqueEmail());
    const old = await renew(cookie);
    const current = await renew(cookie);

    expect(current.url).not.toBe(old.url);
    const gone = await request(t.server).get(feedPath(old)).expect(404);
    expect(gone.body).toMatchObject({ code: 'calendar_not_found' });
    await request(t.server).get(feedPath(current)).expect(200);
  });

  it('answers 404 for an unknown token and 401 for the link without a session', async () => {
    await request(t.server)
      .get(`/v1/calendar/${'a'.repeat(43)}.ics`)
      .expect(404);
    await request(t.server).get('/v1/calendar/link').expect(401);
    await request(t.server).post('/v1/calendar/link/renew').expect(401);
  });
});
