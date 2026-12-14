import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { RATE_LIMITS } from '../src/shared/presentation/rate-limit/rate-limits';
import { uniqueEmail } from './helpers/database';
import { createTestApp, login, type TestApp } from './helpers/app';

const APP_URL = process.env['APP_URL']!;

let t: TestApp | undefined;

afterEach(async () => {
  await t?.app.close();
  t = undefined;
});

/** A fresh app, so each test starts with empty counters. */
async function appWithLimits(perMinute: number, magicLinksPerHour: number): Promise<TestApp> {
  t = await createTestApp(
    [],
    [{ provide: RATE_LIMITS, useValue: { perMinute, magicLinksPerHour } }],
  );
  return t;
}

describe('rate limits', () => {
  it('answers 429 after 5 magic link requests in an hour from one address', async () => {
    const app = await appWithLimits(1_000, 5);
    for (let i = 0; i < 5; i += 1) {
      await request(app.server)
        .post('/v1/auth/magic-link')
        .send({ email: uniqueEmail() })
        .expect(202);
    }

    const res = await request(app.server)
      .post('/v1/auth/magic-link')
      .send({ email: uniqueEmail() })
      .expect(429);

    expect(res.body).toEqual({ statusCode: 429, code: 'too_many_requests' });
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('limits requests per session, each session on its own', async () => {
    const app = await appWithLimits(5, 100);
    const ana = await login(app, uniqueEmail());
    const bia = await login(app, uniqueEmail());

    for (let i = 0; i < 5; i += 1) {
      await request(app.server).get('/v1/auth/me').set('Cookie', ana).expect(200);
    }
    await request(app.server).get('/v1/auth/me').set('Cookie', ana).expect(429);
    await request(app.server).get('/v1/auth/me').set('Cookie', bia).expect(200);
  });

  it('never limits the health check the uptime monitor calls', async () => {
    const app = await appWithLimits(2, 100);
    for (let i = 0; i < 10; i += 1) {
      await request(app.server).get('/health').expect(200);
    }
  });
});

describe('security headers and CORS', () => {
  it('sends the helmet headers and a strict content security policy', async () => {
    const app = await appWithLimits(1_000, 100);

    const res = await request(app.server).get('/health').expect(200);

    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['strict-transport-security']).toContain('max-age=');
    expect(res.headers['content-security-policy']).toContain("default-src 'none'");
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('lets only the front end call the API from a browser, with its cookie', async () => {
    const app = await appWithLimits(1_000, 100);

    const allowed = await request(app.server)
      .options('/v1/auth/me')
      .set('Origin', APP_URL)
      .set('Access-Control-Request-Method', 'GET')
      .expect(204);
    expect(allowed.headers['access-control-allow-origin']).toBe(APP_URL);
    expect(allowed.headers['access-control-allow-credentials']).toBe('true');

    const other = await request(app.server)
      .options('/v1/auth/me')
      .set('Origin', 'https://evil.example')
      .set('Access-Control-Request-Method', 'GET');
    expect(other.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('lets the browser read the file name of a download', async () => {
    const app = await appWithLimits(1_000, 100);
    const cookie = await login(app, uniqueEmail());

    const res = await request(app.server)
      .get('/v1/export')
      .set('Origin', APP_URL)
      .set('Cookie', cookie)
      .expect(200);

    expect(res.headers['access-control-expose-headers']).toContain('Content-Disposition');
  });
});
