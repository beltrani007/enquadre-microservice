import { describe, expect, it } from 'vitest';
import { smokeTest } from '../../../scripts/deploy/smoke-test.mts';

type Answer = { status: number; body: unknown } | Error;

const urlOf = (input: string | URL | Request): string =>
  input instanceof Request ? input.url : input.toString();

/** Fake fetch answering each path from its own queue; the last answer repeats. */
function fakeFetch(answers: Record<string, Answer[]>) {
  const calls: string[] = [];
  const fetch = (url: string | URL | Request): Promise<Response> => {
    const { pathname } = new URL(urlOf(url));
    calls.push(pathname);
    const queue = answers[pathname];
    if (!queue || queue.length === 0) throw new Error(`Unexpected call to ${pathname}`);
    const answer = (queue.length > 1 ? queue.shift() : queue[0]) as Answer;
    if (answer instanceof Error) return Promise.reject(answer);
    return Promise.resolve(new Response(JSON.stringify(answer.body), { status: answer.status }));
  };
  return { fetch: fetch, calls };
}

const ok = { status: 200, body: { status: 'ok' } };
const noSleep = (): Promise<void> => Promise.resolve();

describe('smokeTest', () => {
  it('passes when /health and /health/db answer ok', async () => {
    const { fetch, calls } = fakeFetch({ '/health': [ok], '/health/db': [ok] });

    await smokeTest({ baseUrl: 'https://api.example.test', fetch, sleep: noSleep });

    expect(calls).toEqual(['/health', '/health/db']);
  });

  it('keeps trying while a free instance wakes up', async () => {
    const { fetch } = fakeFetch({
      '/health': [new TypeError('fetch failed'), { status: 502, body: {} }, ok],
      '/health/db': [ok],
    });
    const waits: number[] = [];
    const sleep = (ms: number): Promise<void> => {
      waits.push(ms);
      return Promise.resolve();
    };

    await smokeTest({ baseUrl: 'https://api.example.test', fetch, sleep, intervalMs: 5000 });

    expect(waits).toEqual([5000, 5000]);
  });

  it('fails when the API cannot reach the database, naming the route', async () => {
    const { fetch } = fakeFetch({
      '/health': [ok],
      '/health/db': [{ status: 503, body: { status: 'error', reason: 'database_unavailable' } }],
    });

    await expect(
      smokeTest({ baseUrl: 'https://api.example.test', fetch, sleep: noSleep, attempts: 3 }),
    ).rejects.toThrow(/\/health\/db.*503/);
  });

  it('fails when a route answers 200 with an unexpected body', async () => {
    const { fetch } = fakeFetch({ '/health': [{ status: 200, body: { status: 'starting' } }] });

    await expect(
      smokeTest({ baseUrl: 'https://api.example.test', fetch, sleep: noSleep, attempts: 2 }),
    ).rejects.toThrow(/\/health/);
  });

  it('gives up after the given number of attempts', async () => {
    const { fetch, calls } = fakeFetch({ '/health': [new TypeError('fetch failed')] });

    await expect(
      smokeTest({ baseUrl: 'https://api.example.test', fetch, sleep: noSleep, attempts: 4 }),
    ).rejects.toThrow(/fetch failed/);
    expect(calls).toHaveLength(4);
  });

  it('accepts a base URL with a trailing slash', async () => {
    const { fetch, calls } = fakeFetch({ '/health': [ok], '/health/db': [ok] });

    await smokeTest({ baseUrl: 'https://api.example.test/', fetch, sleep: noSleep });

    expect(calls).toEqual(['/health', '/health/db']);
  });
});
