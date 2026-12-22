import { randomUUID } from 'node:crypto';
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

describe('privacy (PRD RNF-03 and RNF-04)', () => {
  it('keeps patient names, CPFs and payers out of e-mails, the calendar feed and the database in clear text', async () => {
    const name = `Paciente ${randomUUID().slice(0, 8)}`;
    const email = uniqueEmail();
    t.clock.set('2026-12-06T12:00:00Z');
    const cookie = await onboardedUser(t, email);
    const payerName = `Pagador ${randomUUID().slice(0, 8)}`;
    const patient = await createPatient(t, cookie, {
      name,
      cpf: '123.456.789-09',
      payer: { name: payerName, cpf: '529.982.247-25' },
      sessionFeeCents: 20_000,
      defaultSessionsPerMonth: 4,
    });
    const personal = [name, payerName, '12345678909', '123.456.789-09', '52998224725'];
    // Touch every screen that reads the name, then every outgoing channel.
    await request(t.server).get('/v1/invoices/2026-12').set('Cookie', cookie).expect(200);
    await request(t.server)
      .patch(`/v1/invoices/2026-12/${patient.id}`)
      .set('Cookie', cookie)
      .send({ invoiceIssued: true })
      .expect(200);
    await request(t.server)
      .get(`/v1/patients/${patient.id}/invoice-recipient`)
      .set('Cookie', cookie)
      .expect(200);
    const link = await request(t.server)
      .post('/v1/calendar/link/renew')
      .set('Cookie', cookie)
      .expect(200);
    const feed = await request(t.server)
      .get(new URL((link.body as { url: string }).url).pathname)
      .expect(200);
    // Days no other test file runs the job on: the job covers every company in the shared database.
    for (const day of ['2026-12-30', '2026-12-31']) {
      t.clock.set(`${day}T11:00:00Z`);
      await request(t.server)
        .post('/v1/internal/jobs/reminders')
        .set('X-Job-Secret', process.env['JOBS_SECRET']!)
        .expect(200);
    }

    const mails = t.mailer.sent.filter((m) => m.to === email);
    expect(mails.length).toBeGreaterThanOrEqual(2);
    for (const value of personal) {
      for (const mail of mails) {
        expect(`${mail.subject}\n${mail.text}`).not.toContain(value);
      }
      expect(feed.text).not.toContain(value);
    }

    const tables = await t.prisma.$queryRaw<{ table_name: string }[]>`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`;
    expect(tables.length).toBeGreaterThan(5);
    for (const { table_name } of tables) {
      for (const value of personal) {
        const [{ hits }] = await t.prisma.$queryRawUnsafe<[{ hits: bigint }]>(
          `SELECT count(*) AS hits FROM "${table_name}" t WHERE row_to_json(t)::text LIKE $1`,
          `%${value}%`,
        );
        expect({ table: table_name, value, hits: Number(hits) }).toEqual({
          table: table_name,
          value,
          hits: 0,
        });
      }
    }
  });
});
