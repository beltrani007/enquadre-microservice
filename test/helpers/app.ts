import type { INestApplication, Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../../src/app.module';
import { CLOCK } from '../../src/shared/application/clock';
import { FakeClock } from '../fakes/fake-clock';

export { FakeClock };
import { configureApp } from '../../src/configure-app';
import { MAILER } from '../../src/shared/application/mailer';
import { InMemoryMailer } from '../../src/shared/infrastructure/mail/in-memory.mailer';
import { PrismaService } from '../../src/shared/infrastructure/prisma/prisma.service';

export interface TestApp {
  app: INestApplication;
  server: App;
  clock: FakeClock;
  mailer: InMemoryMailer;
  prisma: PrismaService;
}

/** A provider to replace in the app, e.g. lower rate limits. */
export interface ProviderOverride {
  provide: unknown;
  useValue: unknown;
}

/** `controllers` adds test-only routes, e.g. to exercise guards. */
export async function createTestApp(
  controllers: Type[] = [],
  overrides: ProviderOverride[] = [],
): Promise<TestApp> {
  const clock = new FakeClock();
  const mailer = new InMemoryMailer();
  let builder = Test.createTestingModule({ imports: [AppModule], controllers })
    .overrideProvider(CLOCK)
    .useValue(clock)
    .overrideProvider(MAILER)
    .useValue(mailer);
  for (const override of overrides) {
    builder = builder.overrideProvider(override.provide).useValue(override.useValue);
  }
  const moduleRef = await builder.compile();
  const app = configureApp(moduleRef.createNestApplication({ logger: false }));
  await app.init();
  return { app, server: app.getHttpServer(), clock, mailer, prisma: app.get(PrismaService) };
}

/** Extracts the token from the last magic link e-mailed to `email`. */
export function magicLinkToken(mailer: InMemoryMailer, email: string): string {
  const message = mailer.lastTo(email.trim().toLowerCase());
  const match = /#token=([A-Za-z0-9_-]+)/.exec(message?.text ?? '');
  if (!match?.[1]) throw new Error(`No magic link was sent to ${email}`);
  return match[1];
}

/** Requests a magic link, verifies it and returns the session cookie. */
export async function login(t: TestApp, email: string): Promise<string> {
  await request(t.server).post('/v1/auth/magic-link').send({ email }).expect(202);
  const res = await request(t.server)
    .post('/v1/auth/magic-link/verify')
    .send({ token: magicLinkToken(t.mailer, email) })
    .expect(200);
  return sessionCookieFrom(res);
}

export function sessionCookieFrom(res: request.Response): string {
  const header = res.headers['set-cookie'] as unknown as string[] | undefined;
  const cookie = header?.find((value) => value.startsWith('enquadre_session='));
  if (!cookie) throw new Error('No session cookie in the response');
  return cookie.split(';')[0]!;
}

/** Twelve months before December 2026 (the fake clock's month), with the given amounts in R$. */
export function twelveMonths(revenue = 10_000, proLabore = 2_800) {
  return Array.from({ length: 12 }, (_, i) => {
    const date = new Date(Date.UTC(2025, 11 + i, 1));
    return {
      month: date.toISOString().slice(0, 7),
      revenueCents: revenue * 100,
      proLaboreCents: proLabore * 100,
    };
  });
}

/** Logs in a new user and completes the onboarding; returns the session cookie. */
export async function onboardedUser(t: TestApp, email: string, overrides: object = {}) {
  const cookie = await login(t, email);
  await request(t.server)
    .post('/v1/onboarding')
    .set('Cookie', cookie)
    .send({
      tradeName: 'Consultório Ana',
      activityStart: '2024-03-01',
      termsVersion: '2026-12',
      history: twelveMonths(),
      ...overrides,
    })
    .expect(201);
  return cookie;
}

export async function createPatient(t: TestApp, cookie: string, body: object) {
  const res = await request(t.server)
    .post('/v1/patients')
    .set('Cookie', cookie)
    .send(body)
    .expect(201);
  return res.body as { id: string };
}

/** Months before December 2026 behind the screens of the canvas, in R$: [revenue, pró-labore]. */
export const DECEMBER_SCREEN_HISTORY: readonly (readonly [string, number, number])[] = [
  ['2025-12', 10_000, 2_800],
  ['2026-01', 9_200, 2_700],
  ['2026-02', 9_800, 2_600],
  ['2026-03', 10_400, 2_800],
  ['2026-04', 10_000, 2_800],
  ['2026-05', 9_600, 2_700],
  ['2026-06', 10_200, 2_800],
  ['2026-07', 10_000, 2_800],
  ['2026-08', 9_400, 2_700],
  ['2026-09', 10_600, 3_000],
  ['2026-10', 10_200, 2_900],
  ['2026-11', 10_600, 3_000],
];

/**
 * The user of the screens: the history above and two patients whose sessions
 * forecast R$ 11,200 for December 2026 (16 × R$ 400 + 12 × R$ 400).
 */
export async function decemberScreenUser(t: TestApp, email: string) {
  const cookie = await onboardedUser(t, email, {
    history: DECEMBER_SCREEN_HISTORY.map(([month, revenue, proLabore]) => ({
      month,
      revenueCents: revenue * 100,
      proLaboreCents: proLabore * 100,
    })),
  });
  await createPatient(t, cookie, {
    nickname: 'Ana',
    sessionFeeCents: 40_000,
    defaultSessionsPerMonth: 16,
  });
  await createPatient(t, cookie, {
    nickname: 'Bia',
    sessionFeeCents: 40_000,
    defaultSessionsPerMonth: 12,
  });
  return cookie;
}
