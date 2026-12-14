import { describe, expect, it } from 'vitest';
import { createRenderApi, RenderApiError } from '../../../scripts/deploy/render-api.mts';

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

const urlOf = (input: string | URL | Request): string =>
  input instanceof Request ? input.url : input.toString();

/** Fake fetch: records every call and answers with the queued responses, in order. */
function fakeFetch(...responses: { status: number; body: unknown }[]) {
  const calls: Call[] = [];
  const fetch = (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
    calls.push({
      url: urlOf(url),
      method: init?.method ?? 'GET',
      headers: (init?.headers ?? {}) as Record<string, string>,
      body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
    });
    const next = responses.shift();
    if (!next) throw new Error(`Unexpected call to ${urlOf(url)}`);
    return Promise.resolve(new Response(JSON.stringify(next.body), { status: next.status }));
  };
  return { fetch: fetch, calls };
}

const apiKey = 'rnd_secret_key';
const serviceId = 'srv-abc123';
const renderDeploy = (id: string, status: string, commit = 'a'.repeat(40)) => ({
  id,
  status,
  commit: { id: commit, message: 'feat: something' },
});

describe('createRenderApi', () => {
  it('creates a deploy of the exact commit, authenticated with the API key', async () => {
    const { fetch, calls } = fakeFetch({ status: 201, body: renderDeploy('dep-1', 'created') });
    const api = createRenderApi({ apiKey, serviceId, fetch });

    const deploy = await api.createDeploy('a'.repeat(40));

    expect(deploy).toEqual({ id: 'dep-1', status: 'created', commitId: 'a'.repeat(40) });
    expect(calls).toEqual([
      {
        url: 'https://api.render.com/v1/services/srv-abc123/deploys',
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: `Bearer ${apiKey}`,
          Accept: 'application/json',
          'Content-Type': 'application/json',
        }) as Record<string, string>,
        body: { commitId: 'a'.repeat(40), clearCache: 'do_not_clear' },
      },
    ]);
  });

  it('reads the status of a deploy', async () => {
    const { fetch, calls } = fakeFetch({ status: 200, body: renderDeploy('dep-1', 'live') });
    const api = createRenderApi({ apiKey, serviceId, fetch });

    await expect(api.getDeploy('dep-1')).resolves.toMatchObject({ id: 'dep-1', status: 'live' });
    expect(calls[0]?.url).toBe('https://api.render.com/v1/services/srv-abc123/deploys/dep-1');
  });

  it('finds the deploy that is live now, skipping newer ones that failed', async () => {
    const { fetch, calls } = fakeFetch({
      status: 200,
      body: [
        { deploy: renderDeploy('dep-3', 'build_failed'), cursor: 'c3' },
        { deploy: renderDeploy('dep-2', 'live', 'b'.repeat(40)), cursor: 'c2' },
        { deploy: renderDeploy('dep-1', 'deactivated'), cursor: 'c1' },
      ],
    });
    const api = createRenderApi({ apiKey, serviceId, fetch });

    await expect(api.liveDeploy()).resolves.toEqual({
      id: 'dep-2',
      status: 'live',
      commitId: 'b'.repeat(40),
    });
    expect(calls[0]?.url).toBe('https://api.render.com/v1/services/srv-abc123/deploys?limit=20');
  });

  it('answers null when the service has never been live', async () => {
    const { fetch } = fakeFetch({ status: 200, body: [] });
    const api = createRenderApi({ apiKey, serviceId, fetch });

    await expect(api.liveDeploy()).resolves.toBeNull();
  });

  it('rolls back to a previous deploy', async () => {
    const { fetch, calls } = fakeFetch({
      status: 201,
      body: renderDeploy('dep-9', 'created', 'b'.repeat(40)),
    });
    const api = createRenderApi({ apiKey, serviceId, fetch });

    await expect(api.rollback('dep-2')).resolves.toMatchObject({ id: 'dep-9' });
    expect(calls[0]).toMatchObject({
      url: 'https://api.render.com/v1/services/srv-abc123/rollback',
      method: 'POST',
      body: { deployId: 'dep-2' },
    });
  });

  it('reports a failed request with its status, without leaking the API key', async () => {
    const { fetch } = fakeFetch({ status: 401, body: { message: 'unauthorized' } });
    const api = createRenderApi({ apiKey, serviceId, fetch });

    const error = await api.getDeploy('dep-1').catch((e: unknown) => e);

    expect(error).toBeInstanceOf(RenderApiError);
    expect((error as RenderApiError).status).toBe(401);
    expect((error as Error).message).toMatch(/401/);
    expect((error as Error).message).toMatch(/unauthorized/);
    expect((error as Error).message).not.toContain(apiKey);
  });

  it('refuses to start without an API key or a service id', () => {
    const { fetch } = fakeFetch();
    expect(() => createRenderApi({ apiKey: '', serviceId, fetch })).toThrow(/API key/);
    expect(() => createRenderApi({ apiKey, serviceId: '', fetch })).toThrow(/service id/);
  });
});
