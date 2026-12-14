import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { uniqueEmail } from './helpers/database';
import { createTestApp, onboardedUser, type TestApp } from './helpers/app';

let t: TestApp;

beforeAll(async () => {
  t = await createTestApp();
});

afterAll(async () => {
  await t.app.close();
});

beforeEach(() => {
  t.clock.set('2026-12-06T12:00:00Z');
});

const SECRET = process.env['JOBS_SECRET']!;

/**
 * Runs the daily job at 8 a.m. in São Paulo on `day`. The job covers every company in the
 * shared database, so the privacy test runs it on other days (December 30 and 31).
 */
async function runJobOn(day: string) {
  t.clock.set(`${day}T11:00:00Z`);
  const res = await request(t.server)
    .post('/v1/internal/jobs/reminders')
    .set('X-Job-Secret', SECRET)
    .expect(200);
  return res.body as { sent: number; failed: number };
}

/** The e-mails sent to `email`; the database is shared with the other test files. */
const mailsTo = (email: string) => t.mailer.sent.filter((m) => m.to === email);

describe('daily reminder e-mails (PRD RF-14)', () => {
  it('e-mails the deadlines due tomorrow, then those due today, once each', async () => {
    const email = uniqueEmail();
    await onboardedUser(t, email);
    const before = t.mailer.sent.length;

    const first = await runJobOn('2026-12-17');
    expect(first.sent).toBeGreaterThanOrEqual(1);
    expect(t.mailer.sent.length).toBeGreaterThan(before);
    const tomorrow = mailsTo(email).filter((m) => m.subject.includes('amanhã'));
    expect(tomorrow).toHaveLength(1);
    expect(tomorrow[0]!.subject).toBe('PSIEnquadre: 1 prazo vence amanhã');
    expect(tomorrow[0]!.text).toContain('- Pagar o DARF de INSS e IRRF de 11/2026');

    await runJobOn('2026-12-17');
    expect(mailsTo(email).filter((m) => m.subject.includes('amanhã'))).toHaveLength(1);

    await runJobOn('2026-12-18');
    const today = mailsTo(email).filter((m) => m.subject.includes('hoje'));
    expect(today).toHaveLength(1);
    expect(today[0]!.text).toContain('- Pagar o DARF de INSS e IRRF de 11/2026');
  });

  it('skips deadlines marked as done and companies that turned the e-mail off', async () => {
    const done = uniqueEmail();
    const off = uniqueEmail();
    const doneCookie = await onboardedUser(t, done);
    const offCookie = await onboardedUser(t, off);
    await request(t.server)
      .put('/v1/deadlines/das/2026-11/done')
      .set('Cookie', doneCookie)
      .expect(200);
    await request(t.server)
      .patch('/v1/company')
      .set('Cookie', offCookie)
      .send({ emailReminders: false })
      .expect(200);

    await runJobOn('2026-12-20');

    expect(mailsTo(done).filter((m) => m.subject.includes('prazo'))).toEqual([]);
    expect(mailsTo(off).filter((m) => m.subject.includes('prazo'))).toEqual([]);
  });

  it('refuses calls without the job secret', async () => {
    for (const secret of [undefined, 'wrong', `${SECRET}x`]) {
      const call = request(t.server).post('/v1/internal/jobs/reminders');
      const res = await (secret === undefined ? call : call.set('X-Job-Secret', secret)).expect(
        401,
      );
      expect(res.body).toMatchObject({ code: 'invalid_job_secret' });
    }
  });
});
