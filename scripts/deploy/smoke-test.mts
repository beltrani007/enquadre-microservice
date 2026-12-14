/**
 * Checks a freshly deployed API from the outside: it is up (/health) and it
 * reaches its database (/health/db). Retries cover the cold start of a free
 * Render instance and the switch from the old instance to the new one.
 */

const ROUTES = ['/health', '/health/db'] as const;

async function check(fetch: typeof globalThis.fetch, url: string): Promise<void> {
  const response = await fetch(url, { headers: { Accept: 'application/json' } });
  const text = await response.text();
  if (response.status !== 200) {
    throw new Error(`${new URL(url).pathname} answered ${response.status}: ${text.slice(0, 200)}`);
  }
  let status: unknown;
  try {
    status = (JSON.parse(text) as { status?: unknown }).status;
  } catch {
    status = undefined;
  }
  if (status !== 'ok') {
    throw new Error(
      `${new URL(url).pathname} answered 200 without status ok: ${text.slice(0, 200)}`,
    );
  }
}

export async function smokeTest(options: {
  baseUrl: string;
  fetch: typeof globalThis.fetch;
  sleep: (ms: number) => Promise<void>;
  attempts?: number;
  intervalMs?: number;
}): Promise<void> {
  const { fetch, sleep } = options;
  const attempts = options.attempts ?? 12;
  const intervalMs = options.intervalMs ?? 10_000;
  const baseUrl = options.baseUrl.replace(/\/+$/, '');

  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      for (const route of ROUTES) await check(fetch, `${baseUrl}${route}`);
      return;
    } catch (error) {
      lastError = error;
      if (attempt < attempts) await sleep(intervalMs);
    }
  }
  const reason = lastError instanceof Error ? lastError.message : String(lastError);
  throw new Error(`Smoke test failed after ${attempts} attempts: ${reason}`);
}
