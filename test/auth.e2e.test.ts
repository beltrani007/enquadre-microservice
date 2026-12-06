import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { uniqueEmail } from './helpers/database';
import {
  createTestApp,
  login,
  magicLinkToken,
  sessionCookieFrom,
  type TestApp,
} from './helpers/app';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

let t: TestApp;

beforeAll(async () => {
  t = await createTestApp();
});

afterAll(async () => {
  await t.app.close();
});

describe('POST /v1/auth/magic-link', () => {
  it('e-mails a link to the frontend with the token in the fragment', async () => {
    const email = uniqueEmail();
    const res = await request(t.server).post('/v1/auth/magic-link').send({ email }).expect(202);

    expect(res.body).toEqual({ status: 'sent' });
    const message = t.mailer.lastTo(email);
    expect(message?.subject).toBe('Seu link de acesso ao PSIEnquadre');
    expect(message?.text).toMatch(/http:\/\/localhost:5173\/auth\/callback#token=[\w-]{43}/);
  });

  it('answers the same for any e-mail and creates no account before the link is used', async () => {
    const email = uniqueEmail();
    const res = await request(t.server).post('/v1/auth/magic-link').send({ email }).expect(202);

    expect(res.body).toEqual({ status: 'sent' });
    expect(await t.prisma.user.count({ where: { email } })).toBe(0);
  });

  it('stores only the hash of the token', async () => {
    const email = uniqueEmail();
    await request(t.server).post('/v1/auth/magic-link').send({ email }).expect(202);
    const token = magicLinkToken(t.mailer, email);

    const stored = await t.prisma.magicLinkToken.findMany({ where: { email } });
    expect(stored).toHaveLength(1);
    expect(stored[0]?.tokenHash).not.toBe(token);
    expect(stored[0]?.tokenHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('rejects an invalid e-mail', async () => {
    await request(t.server).post('/v1/auth/magic-link').send({ email: 'nope' }).expect(400);
    await request(t.server).post('/v1/auth/magic-link').send({}).expect(400);
  });
});

describe('POST /v1/auth/magic-link/verify', () => {
  it('creates the account on first use and opens a session in an HttpOnly cookie', async () => {
    const email = uniqueEmail();
    await request(t.server).post('/v1/auth/magic-link').send({ email }).expect(202);

    const res = await request(t.server)
      .post('/v1/auth/magic-link/verify')
      .send({ token: magicLinkToken(t.mailer, email) })
      .expect(200);

    expect(res.body).toEqual({ mfaRequired: false });
    const setCookie = (res.headers['set-cookie'] as unknown as string[])[0];
    expect(setCookie).toMatch(
      /^enquadre_session=[\w-]+; Path=\/; Expires=.+; HttpOnly; SameSite=Lax$/,
    );
    expect(await t.prisma.user.count({ where: { email } })).toBe(1);
  });

  it('normalizes the e-mail, so case and spaces lead to the same account', async () => {
    const email = uniqueEmail();
    await login(t, email);
    await login(t, `  ${email.toUpperCase()} `);

    expect(await t.prisma.user.count({ where: { email } })).toBe(1);
  });

  it('accepts each link only once', async () => {
    const email = uniqueEmail();
    await request(t.server).post('/v1/auth/magic-link').send({ email }).expect(202);
    const token = magicLinkToken(t.mailer, email);

    await request(t.server).post('/v1/auth/magic-link/verify').send({ token }).expect(200);
    await request(t.server).post('/v1/auth/magic-link/verify').send({ token }).expect(401);
  });

  it('expires the link after 15 minutes', async () => {
    const email = uniqueEmail();
    await request(t.server).post('/v1/auth/magic-link').send({ email }).expect(202);
    const token = magicLinkToken(t.mailer, email);

    t.clock.advance(15 * MINUTE + 1000);
    await request(t.server).post('/v1/auth/magic-link/verify').send({ token }).expect(401);
  });

  it('rejects unknown and missing tokens', async () => {
    await request(t.server)
      .post('/v1/auth/magic-link/verify')
      .send({ token: 'x'.repeat(43) })
      .expect(401);
    await request(t.server).post('/v1/auth/magic-link/verify').send({}).expect(400);
  });
});

describe('sessions', () => {
  it('protects routes by default and identifies the user', async () => {
    const email = uniqueEmail();
    await request(t.server).get('/v1/auth/me').expect(401);

    const cookie = await login(t, email);
    const res = await request(t.server).get('/v1/auth/me').set('Cookie', cookie).expect(200);

    expect(res.body).toEqual({ email, totpEnabled: false, hasCompany: false });
  });

  it('accepts a Bearer token outside production', async () => {
    const cookie = await login(t, uniqueEmail());
    const token = cookie.split('=')[1]!;

    await request(t.server).get('/v1/auth/me').set('Authorization', `Bearer ${token}`).expect(200);
  });

  it('expires after 30 days without use and renews with use', async () => {
    const cookie = await login(t, uniqueEmail());

    t.clock.advance(20 * DAY);
    const renewed = await request(t.server).get('/v1/auth/me').set('Cookie', cookie).expect(200);
    expect(sessionCookieFrom(renewed)).toBe(cookie);

    t.clock.advance(25 * DAY);
    await request(t.server).get('/v1/auth/me').set('Cookie', cookie).expect(200);

    t.clock.advance(31 * DAY);
    await request(t.server).get('/v1/auth/me').set('Cookie', cookie).expect(401);
  });

  it('ends the session on logout and clears the cookie', async () => {
    const cookie = await login(t, uniqueEmail());

    const res = await request(t.server).post('/v1/auth/logout').set('Cookie', cookie).expect(204);
    expect((res.headers['set-cookie'] as unknown as string[])[0]).toContain(
      'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
    );
    await request(t.server).get('/v1/auth/me').set('Cookie', cookie).expect(401);
  });

  it('keeps health and the contract public and documents the auth routes', async () => {
    await request(t.server).get('/health').expect(200);
    const res = await request(t.server).get('/v1/openapi.json').expect(200);
    const paths = Object.keys((res.body as { paths: Record<string, unknown> }).paths);

    expect(paths).toEqual(
      expect.arrayContaining([
        '/v1/auth/magic-link',
        '/v1/auth/magic-link/verify',
        '/v1/auth/me',
        '/v1/auth/logout',
      ]),
    );
  });

  it('documents which routes need the session cookie', async () => {
    const res = await request(t.server).get('/v1/openapi.json').expect(200);
    const contract = res.body as {
      components: { securitySchemes: Record<string, unknown> };
      paths: Record<string, Record<string, { security?: unknown[] }>>;
    };

    expect(contract.components.securitySchemes['session']).toEqual({
      type: 'apiKey',
      in: 'cookie',
      name: 'enquadre_session',
    });
    expect(contract.paths['/v1/auth/me']?.['get']?.security).toEqual([{ session: [] }]);
    expect(contract.paths['/v1/auth/totp/setup']?.['post']?.security).toEqual([{ session: [] }]);
    expect(contract.paths['/v1/auth/magic-link']?.['post']?.security).toBeUndefined();
  });
});
