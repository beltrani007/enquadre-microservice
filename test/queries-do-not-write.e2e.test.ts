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

describe('screens that only read (rewrite plan, item 6)', () => {
  it('forecast the month from the patients without opening it', async () => {
    const cookie = await onboardedUser(t, uniqueEmail());
    const ana = await createPatient(t, cookie, {
      nickname: 'Ana',
      sessionFeeCents: 20_000,
      defaultSessionsPerMonth: 4,
    });

    for (const path of [
      '/v1/monthly-records',
      '/v1/dashboard/2026-12',
      '/v1/pro-labore/2026-12',
      '/v1/closing/2026-12',
    ]) {
      await request(t.server).get(path).set('Cookie', cookie).expect(200);
    }

    expect(await t.prisma.patientMonth.count({ where: { patientId: ana.id } })).toBe(0);
  });
});
