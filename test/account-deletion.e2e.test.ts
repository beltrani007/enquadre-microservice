import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { generateTotp } from '../src/modules/identity/infrastructure/rfc6238-totp';
import { uniqueEmail } from './helpers/database';
import { createPatient, createTestApp, onboardedUser, type TestApp } from './helpers/app';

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

const MINUTE = 60_000;

async function companyIdOf(email: string): Promise<string> {
  const user = await t.prisma.user.findUniqueOrThrow({
    where: { email },
    include: { company: true },
  });
  return user.company!.id;
}

describe('account deletion (PRD RNF-03)', () => {
  it('deletes the whole account at once, right after a magic link login', async () => {
    const email = uniqueEmail();
    const cookie = await onboardedUser(t, email);
    await createPatient(t, cookie, {
      nickname: 'Ana',
      sessionFeeCents: 20_000,
      defaultSessionsPerMonth: 4,
    });
    await request(t.server).get('/v1/invoices/2026-12').set('Cookie', cookie).expect(200);
    await request(t.server).put('/v1/deadlines/das/2026-11/done').set('Cookie', cookie).expect(200);
    await request(t.server).post('/v1/calendar/link/renew').set('Cookie', cookie).expect(200);
    const companyId = await companyIdOf(email);
    const keep = uniqueEmail();
    await onboardedUser(t, keep);

    const res = await request(t.server).delete('/v1/account').set('Cookie', cookie).expect(204);

    expect(String(res.headers['set-cookie'])).toContain('enquadre_session=;');
    expect(await t.prisma.user.findUnique({ where: { email } })).toBeNull();
    const where = { companyId };
    expect(await t.prisma.company.count({ where: { id: companyId } })).toBe(0);
    expect(await t.prisma.monthlyRecord.count({ where })).toBe(0);
    expect(await t.prisma.patient.count({ where })).toBe(0);
    expect(await t.prisma.patientMonth.count({ where: { patient: { companyId } } })).toBe(0);
    expect(await t.prisma.obligationStatus.count({ where })).toBe(0);
    expect(await t.prisma.session.count({ where: { user: { email } } })).toBe(0);
    await request(t.server).get('/v1/auth/me').set('Cookie', cookie).expect(401);
    expect(await t.prisma.user.findUnique({ where: { email: keep } })).not.toBeNull();
  });

  it('asks for a new magic link once the login is older than 15 minutes', async () => {
    const email = uniqueEmail();
    const cookie = await onboardedUser(t, email);
    t.clock.advance(16 * MINUTE);

    const res = await request(t.server).delete('/v1/account').set('Cookie', cookie).expect(403);

    expect(res.body).toMatchObject({
      code: 'reauthentication_required',
      methods: ['magic_link'],
      maxLoginAgeMinutes: 15,
    });
    expect(await t.prisma.user.findUnique({ where: { email } })).not.toBeNull();
  });

  it('accepts a TOTP code instead, and refuses a wrong one', async () => {
    const email = uniqueEmail();
    const cookie = await onboardedUser(t, email);
    const setup = await request(t.server)
      .post('/v1/auth/totp/setup')
      .set('Cookie', cookie)
      .expect(200);
    const { secret } = setup.body as { secret: string };
    await request(t.server)
      .post('/v1/auth/totp/enable')
      .set('Cookie', cookie)
      .send({ code: generateTotp(secret, t.clock.now()) })
      .expect(200);
    t.clock.advance(60 * MINUTE);

    const wrong = await request(t.server)
      .delete('/v1/account')
      .set('Cookie', cookie)
      .send({ code: '000000' })
      .expect(403);
    expect(wrong.body).toMatchObject({ code: 'invalid_code' });

    await request(t.server)
      .delete('/v1/account')
      .set('Cookie', cookie)
      .send({ code: generateTotp(secret, t.clock.now()) })
      .expect(204);
    expect(await t.prisma.user.findUnique({ where: { email } })).toBeNull();
  });

  it('needs a session', async () => {
    await request(t.server).delete('/v1/account').expect(401);
  });
});
