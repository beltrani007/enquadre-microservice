import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { generateTotp } from '../src/modules/identity/infrastructure/rfc6238-totp';
import { uniqueEmail } from './helpers/database';
import { createTestApp, login, type TestApp } from './helpers/app';

let t: TestApp;

beforeAll(async () => {
  t = await createTestApp();
});

afterAll(async () => {
  await t.app.close();
});

const code = (secret: string) => generateTotp(secret, t.clock.now());

/** Logs in, sets up and enables TOTP; returns the secret and recovery codes. */
async function userWithTotp(email = uniqueEmail()) {
  const cookie = await login(t, email);
  const setup = await request(t.server)
    .post('/v1/auth/totp/setup')
    .set('Cookie', cookie)
    .expect(200);
  const { secret } = setup.body as { secret: string };
  const enabled = await request(t.server)
    .post('/v1/auth/totp/enable')
    .set('Cookie', cookie)
    .send({ code: code(secret) })
    .expect(200);
  // The enabling code is spent; move to the next 30-second step for the next one.
  t.clock.advance(30_000);
  return {
    email,
    cookie,
    secret,
    recoveryCodes: (enabled.body as { recoveryCodes: string[] }).recoveryCodes,
  };
}

describe('TOTP setup', () => {
  it('returns a secret and an otpauth URL and keeps the secret encrypted', async () => {
    const email = uniqueEmail();
    const cookie = await login(t, email);

    const res = await request(t.server)
      .post('/v1/auth/totp/setup')
      .set('Cookie', cookie)
      .expect(200);
    const body = res.body as { secret: string; otpauthUrl: string };

    expect(body.secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(body.otpauthUrl).toContain(`secret=${body.secret}`);
    expect(body.otpauthUrl).toContain('issuer=PSIEnquadre');
    const user = await t.prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.totpSecretEncrypted).toMatch(/^v1\./);
    expect(user.totpSecretEncrypted).not.toContain(body.secret);
    expect(user.totpEnabledAt).toBeNull();
  });

  it('enables TOTP only with a valid code and returns 10 recovery codes', async () => {
    const cookie = await login(t, uniqueEmail());
    const setup = await request(t.server)
      .post('/v1/auth/totp/setup')
      .set('Cookie', cookie)
      .expect(200);
    const { secret } = setup.body as { secret: string };

    await request(t.server)
      .post('/v1/auth/totp/enable')
      .set('Cookie', cookie)
      .send({ code: '000000' === code(secret) ? '111111' : '000000' })
      .expect(400);
    const res = await request(t.server)
      .post('/v1/auth/totp/enable')
      .set('Cookie', cookie)
      .send({ code: code(secret) })
      .expect(200);

    const { recoveryCodes } = res.body as { recoveryCodes: string[] };
    expect(recoveryCodes).toHaveLength(10);
    expect(new Set(recoveryCodes).size).toBe(10);
    for (const recovery of recoveryCodes) expect(recovery).toMatch(/^[A-Z2-7]{5}-[A-Z2-7]{5}$/);
    const me = await request(t.server).get('/v1/auth/me').set('Cookie', cookie).expect(200);
    expect(me.body).toMatchObject({ totpEnabled: true });
  });

  it('refuses enable without setup and setup when TOTP is already on', async () => {
    const cookie = await login(t, uniqueEmail());
    await request(t.server)
      .post('/v1/auth/totp/enable')
      .set('Cookie', cookie)
      .send({ code: '123456' })
      .expect(409);

    const user = await userWithTotp();
    await request(t.server).post('/v1/auth/totp/setup').set('Cookie', user.cookie).expect(409);
  });
});

describe('login with TOTP', () => {
  it('keeps the new session pending until the code is entered', async () => {
    const { email, secret } = await userWithTotp();
    await request(t.server).post('/v1/auth/magic-link').send({ email }).expect(202);
    const token = /#token=([\w-]+)/.exec(t.mailer.lastTo(email)!.text)![1]!;
    const verify = await request(t.server)
      .post('/v1/auth/magic-link/verify')
      .send({ token })
      .expect(200);
    expect(verify.body).toEqual({ mfaRequired: true });
    const cookie = (verify.headers['set-cookie'] as unknown as string[])[0]!.split(';')[0]!;

    const blocked = await request(t.server).get('/v1/auth/me').set('Cookie', cookie).expect(401);
    expect(blocked.body).toMatchObject({ code: 'mfa_required' });
    await request(t.server).post('/v1/auth/totp/setup').set('Cookie', cookie).expect(401);

    await request(t.server)
      .post('/v1/auth/totp/verify')
      .set('Cookie', cookie)
      .send({ code: code(secret) })
      .expect(200);
    await request(t.server).get('/v1/auth/me').set('Cookie', cookie).expect(200);
  });

  it('accepts each TOTP code once (no replay inside the 90-second window)', async () => {
    const { email, secret } = await userWithTotp();
    const used = code(secret);
    const first = await login(t, email);
    await request(t.server)
      .post('/v1/auth/totp/verify')
      .set('Cookie', first)
      .send({ code: used })
      .expect(200);

    const second = await login(t, email);
    await request(t.server)
      .post('/v1/auth/totp/verify')
      .set('Cookie', second)
      .send({ code: used })
      .expect(401);
    t.clock.advance(30_000);
    await request(t.server)
      .post('/v1/auth/totp/verify')
      .set('Cookie', second)
      .send({ code: code(secret) })
      .expect(200);
  });

  it('accepts each recovery code once', async () => {
    const { email, recoveryCodes } = await userWithTotp();
    const first = await login(t, email);
    await request(t.server)
      .post('/v1/auth/totp/verify')
      .set('Cookie', first)
      .send({ code: recoveryCodes[0]!.toLowerCase() })
      .expect(200);

    const second = await login(t, email);
    await request(t.server)
      .post('/v1/auth/totp/verify')
      .set('Cookie', second)
      .send({ code: recoveryCodes[0] })
      .expect(401);
  });

  it('ends the pending session after 5 wrong codes', async () => {
    const { email, secret } = await userWithTotp();
    const cookie = await login(t, email);
    const wrong = code(secret) === '000000' ? '111111' : '000000';

    for (let i = 0; i < 5; i++) {
      await request(t.server)
        .post('/v1/auth/totp/verify')
        .set('Cookie', cookie)
        .send({ code: wrong })
        .expect(401);
    }
    const res = await request(t.server)
      .post('/v1/auth/totp/verify')
      .set('Cookie', cookie)
      .send({ code: code(secret) })
      .expect(401);
    expect(res.body).toMatchObject({ code: 'unauthenticated' });
  });

  it('turns TOTP off with a valid code', async () => {
    const { email, cookie, secret } = await userWithTotp();

    await request(t.server)
      .delete('/v1/auth/totp')
      .set('Cookie', cookie)
      .send({ code: '12' })
      .expect(400);
    await request(t.server)
      .delete('/v1/auth/totp')
      .set('Cookie', cookie)
      .send({ code: code(secret) })
      .expect(204);

    const user = await t.prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user).toMatchObject({
      totpEnabledAt: null,
      totpSecretEncrypted: null,
      recoveryCodeHashes: [],
    });
    await request(t.server).post('/v1/auth/magic-link').send({ email }).expect(202);
    const token = /#token=([\w-]+)/.exec(t.mailer.lastTo(email)!.text)![1]!;
    const verify = await request(t.server).post('/v1/auth/magic-link/verify').send({ token });
    expect(verify.body).toEqual({ mfaRequired: false });
  });
});
