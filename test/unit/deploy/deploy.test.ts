import { describe, expect, it } from 'vitest';
import { deploy, DeployError } from '../../../scripts/deploy/deploy.mts';
import type { Deploy, DeployStatus, RenderApi } from '../../../scripts/deploy/render-api.mts';

const NEW_COMMIT = 'a'.repeat(40);
const OLD_COMMIT = 'b'.repeat(40);

/**
 * In-memory Render service: each created deploy walks through the given statuses,
 * one per poll, and a deploy that reaches `live` replaces the previous live one.
 */
function fakeRender(options: {
  live?: Deploy | null;
  newDeploySteps?: DeployStatus[];
  rollbackSteps?: DeployStatus[];
}) {
  let live = options.live ?? null;
  const steps = new Map<string, DeployStatus[]>();
  const deploys = new Map<string, Deploy>();
  const calls: string[] = [];
  let counter = 0;

  const start = (commitId: string | null, path: DeployStatus[]): Deploy => {
    counter += 1;
    const created: Deploy = { id: `dep-new-${counter}`, status: 'created', commitId };
    deploys.set(created.id, created);
    steps.set(created.id, [...path]);
    return created;
  };

  const api: RenderApi = {
    liveDeploy: () => {
      calls.push('liveDeploy');
      return Promise.resolve(live);
    },
    createDeploy: (commitId) => {
      calls.push(`createDeploy ${commitId}`);
      return Promise.resolve(start(commitId, options.newDeploySteps ?? ['live']));
    },
    getDeploy: (id) => {
      calls.push(`getDeploy ${id}`);
      const current = deploys.get(id) as Deploy;
      const next = steps.get(id)?.shift();
      const updated = next ? { ...current, status: next } : current;
      deploys.set(id, updated);
      if (updated.status === 'live') live = updated;
      return Promise.resolve(updated);
    },
    rollback: (deployId) => {
      calls.push(`rollback ${deployId}`);
      const target = deploys.get(deployId) ?? options.live;
      return Promise.resolve(start(target?.commitId ?? null, options.rollbackSteps ?? ['live']));
    },
  };
  return { api, calls, live: () => live };
}

/** Fake clock: sleeping advances time, so timeouts are tested without waiting. */
function fakeClock() {
  let now = 0;
  return {
    now: () => now,
    sleep: (ms: number) => {
      now += ms;
      return Promise.resolve();
    },
  };
}

const passingSmoke = () => Promise.resolve();
const silent = () => undefined;
const previous: Deploy = { id: 'dep-old', status: 'live', commitId: OLD_COMMIT };

describe('deploy', () => {
  it('deploys the commit, waits until it is live and runs the smoke test', async () => {
    const render = fakeRender({
      live: previous,
      newDeploySteps: ['build_in_progress', 'update_in_progress', 'live'],
    });
    let smokeRuns = 0;

    const result = await deploy({
      api: render.api,
      commitId: NEW_COMMIT,
      smoke: () => {
        smokeRuns += 1;
        return Promise.resolve();
      },
      ...fakeClock(),
      log: silent,
    });

    expect(result).toEqual({
      outcome: 'deployed',
      deployId: 'dep-new-1',
      commitId: NEW_COMMIT,
      previousDeployId: 'dep-old',
    });
    expect(smokeRuns).toBe(1);
    expect(render.live()?.commitId).toBe(NEW_COMMIT);
  });

  it('only runs the smoke test when the commit is already live', async () => {
    const render = fakeRender({ live: { ...previous, commitId: NEW_COMMIT } });

    const result = await deploy({
      api: render.api,
      commitId: NEW_COMMIT,
      smoke: passingSmoke,
      ...fakeClock(),
      log: silent,
    });

    expect(result.outcome).toBe('already_live');
    expect(render.calls).toEqual(['liveDeploy']);
  });

  it('fails when the build fails, and leaves the previous deploy live', async () => {
    const render = fakeRender({
      live: previous,
      newDeploySteps: ['build_in_progress', 'build_failed'],
    });

    const error = await deploy({
      api: render.api,
      commitId: NEW_COMMIT,
      smoke: passingSmoke,
      ...fakeClock(),
      log: silent,
    }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(DeployError);
    expect((error as DeployError).code).toBe('deploy_failed');
    expect((error as Error).message).toMatch(/build_failed/);
    expect(render.calls.some((call) => call.startsWith('rollback'))).toBe(false);
    expect(render.live()?.id).toBe('dep-old');
  });

  it('gives up when the deploy does not finish in time', async () => {
    const render = fakeRender({
      live: previous,
      newDeploySteps: Array<DeployStatus>(100).fill('build_in_progress'),
    });

    const error = await deploy({
      api: render.api,
      commitId: NEW_COMMIT,
      smoke: passingSmoke,
      ...fakeClock(),
      pollIntervalMs: 10_000,
      timeoutMs: 60_000,
      log: silent,
    }).catch((e: unknown) => e);

    expect((error as DeployError).code).toBe('timeout');
  });

  it('rolls back to the previous deploy when the smoke test fails', async () => {
    const render = fakeRender({ live: previous, rollbackSteps: ['update_in_progress', 'live'] });

    const error = await deploy({
      api: render.api,
      commitId: NEW_COMMIT,
      smoke: () => Promise.reject(new Error('/health/db answered 503')),
      ...fakeClock(),
      log: silent,
    }).catch((e: unknown) => e);

    expect((error as DeployError).code).toBe('rolled_back');
    expect((error as Error).message).toMatch(/503/);
    expect(render.calls).toContain('rollback dep-old');
    expect(render.live()?.commitId).toBe(OLD_COMMIT);
  });

  it('reports a failed smoke test with nothing to roll back to on the first deploy', async () => {
    const render = fakeRender({ live: null });

    const error = await deploy({
      api: render.api,
      commitId: NEW_COMMIT,
      smoke: () => Promise.reject(new Error('/health answered 502')),
      ...fakeClock(),
      log: silent,
    }).catch((e: unknown) => e);

    expect((error as DeployError).code).toBe('smoke_failed');
    expect(render.calls.some((call) => call.startsWith('rollback'))).toBe(false);
  });

  it('says so when the rollback itself fails, so someone acts at once', async () => {
    const render = fakeRender({ live: previous, rollbackSteps: ['update_failed'] });

    const error = await deploy({
      api: render.api,
      commitId: NEW_COMMIT,
      smoke: () => Promise.reject(new Error('/health answered 500')),
      ...fakeClock(),
      log: silent,
    }).catch((e: unknown) => e);

    expect((error as DeployError).code).toBe('rollback_failed');
  });

  it('refuses a commit that is not a full SHA', async () => {
    const render = fakeRender({ live: previous });

    await expect(
      deploy({
        api: render.api,
        commitId: 'main',
        smoke: passingSmoke,
        ...fakeClock(),
        log: silent,
      }),
    ).rejects.toThrow(/full commit SHA/);
    expect(render.calls).toEqual([]);
  });
});
