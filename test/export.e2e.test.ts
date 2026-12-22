import { unzipSync } from 'fflate';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { uniqueEmail } from './helpers/database';
import {
  createPatient,
  createTestApp,
  decemberScreenUser,
  login,
  onboardedUser,
  type TestApp,
} from './helpers/app';

let t: TestApp;

beforeAll(async () => {
  t = await createTestApp();
});

afterAll(async () => {
  await t.app.close();
});

interface AccountExport {
  exportedAt: string;
  user: { email: string; totpEnabled: boolean };
  company: { tradeName: string; activityStart: string } | null;
  monthlyRecords: { month: string; proLaboreCents: number | null }[];
  patients: { nickname: string }[];
  patientMonths: unknown[];
  obligations: { type: string; reference: string; doneAt: string }[];
  auditedCalculations: { month: string }[];
  sentReminders: unknown[];
}

/** Decodes UTF-8 and keeps the byte order mark, which TextDecoder drops by default. */
const strFromU8 = (bytes: Uint8Array) =>
  new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);

/** Reads a binary response body as a Buffer. */
function binary(res: request.Response, callback: (err: Error | null, body: Buffer) => void) {
  const chunks: Buffer[] = [];
  res.on('data', (chunk: Buffer) => chunks.push(chunk));
  res.on('end', () => {
    callback(null, Buffer.concat(chunks));
  });
}

describe('data export (PRD RNF-07)', () => {
  it('downloads every piece of the account as JSON, nicknames readable, secrets left out', async () => {
    const email = uniqueEmail();
    const cookie = await decemberScreenUser(t, email);
    await request(t.server).post('/v1/pro-labore/2026-12/payment').set('Cookie', cookie).send({});
    const link = await request(t.server)
      .post('/v1/calendar/link/renew')
      .set('Cookie', cookie)
      .expect(200);
    const other = await onboardedUser(t, uniqueEmail());
    await createPatient(t, other, {
      nickname: 'Alguém de outra conta',
      sessionFeeCents: 10_000,
      defaultSessionsPerMonth: 1,
    });

    const res = await request(t.server).get('/v1/export').set('Cookie', cookie).expect(200);

    expect(res.headers['content-type']).toBe('application/json; charset=utf-8');
    expect(res.headers['content-disposition']).toBe(
      'attachment; filename="psienquadre-2026-12-06.json"',
    );
    expect(res.headers['cache-control']).toBe('no-store');
    const body = res.body as AccountExport;
    expect(body.exportedAt).toBe('2026-12-06T12:00:00.000Z');
    expect(body.user).toMatchObject({ email, totpEnabled: false });
    expect(body.company).toMatchObject({
      tradeName: 'Consultório Ana',
      activityStart: '2024-03-01',
    });
    expect(body.monthlyRecords.map((r) => r.month)).toContain('2026-12');
    expect(body.patients.map((p) => p.nickname).sort()).toEqual(['Ana', 'Bia']);
    expect(body.obligations).toEqual([
      expect.objectContaining({ type: 'pro_labore', reference: '2026-12' }),
    ]);
    expect(body.auditedCalculations).toEqual([expect.objectContaining({ month: '2026-12' })]);

    const text = res.text;
    const token = /\/calendar\/(.+)\.ics$/.exec((link.body as { url: string }).url)![1]!;
    expect(text).not.toContain(token);
    expect(text).not.toContain('Alguém de outra conta');
    for (const secret of [
      'totpSecret',
      'recoveryCode',
      'calendarToken',
      'tokenHash',
      'userAgent',
    ]) {
      expect(text).not.toContain(secret);
    }
  });

  it('downloads the same data as CSV files in a .zip', async () => {
    const cookie = await decemberScreenUser(t, uniqueEmail());

    const res = await request(t.server)
      .get('/v1/export?format=csv')
      .set('Cookie', cookie)
      .buffer(true)
      .parse(binary)
      .expect(200);

    expect(res.headers['content-type']).toBe('application/zip');
    expect(res.headers['content-disposition']).toBe(
      'attachment; filename="psienquadre-2026-12-06.zip"',
    );
    const files = unzipSync(new Uint8Array(res.body as Buffer));
    expect(Object.keys(files).sort()).toEqual([
      'audited-calculations.csv',
      'company.csv',
      'monthly-records.csv',
      'obligations.csv',
      'patient-months.csv',
      'patients.csv',
      'sent-reminders.csv',
      'user.csv',
    ]);
    const patients = strFromU8(files['patients.csv']!);
    expect(patients.startsWith('\uFEFFid,nickname,')).toBe(true);
    expect(patients).toContain(',Ana,40000,16,');
    expect(strFromU8(files['monthly-records.csv']!).split('\r\n')).toHaveLength(14);
  });

  it('works before the onboarding, with no company data', async () => {
    const email = uniqueEmail();
    const cookie = await login(t, email);

    const res = await request(t.server).get('/v1/export').set('Cookie', cookie).expect(200);

    expect(res.body).toMatchObject({
      user: { email },
      company: null,
      monthlyRecords: [],
      patients: [],
      obligations: [],
    });
  });

  it('refuses an unknown format and calls without a session', async () => {
    const cookie = await login(t, uniqueEmail());
    const res = await request(t.server)
      .get('/v1/export?format=xlsx')
      .set('Cookie', cookie)
      .expect(400);
    expect(res.body).toMatchObject({ code: 'invalid_format', allowed: ['json', 'csv'] });
    await request(t.server).get('/v1/export').expect(401);
  });
});
