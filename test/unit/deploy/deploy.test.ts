import { describe, expect, it } from 'vitest';
import type { CloudRun, Serving } from '../../../scripts/deploy/cloud-run.mts';
import { deploy, DeployError } from '../../../scripts/deploy/deploy.mts';

const IMAGE = `southamerica-east1-docker.pkg.dev/proj/enquadre/api@sha256:${'a'.repeat(64)}`;
const OLD_IMAGE = `southamerica-east1-docker.pkg.dev/proj/enquadre/api@sha256:${'b'.repeat(64)}`;
const SERVICE_URL = 'https://enquadre-api-xyz-rj.a.run.app';
const CANDIDATE_URL = 'https://candidate---enquadre-api-xyz-rj.a.run.app';

/** In-memory Cloud Run service: one revision serves all the traffic at a time. */
function fakeCloudRun(options: { image?: string; failDeploy?: boolean; failRoute?: string } = {}) {
  const images = new Map([['rev-old', options.image ?? OLD_IMAGE]]);
  let serving = 'rev-old';
  const calls: string[] = [];
  const cloudRun: CloudRun = {
    serving: (): Promise<Serving> => {
      calls.push('serving');
      return Promise.resolve({
        url: SERVICE_URL,
        revision: serving,
        image: images.get(serving) ?? '',
      });
    },
    deployCandidate: (image) => {
      calls.push(`deployCandidate ${image}`);
      if (options.failDeploy) return Promise.reject(new Error('revision failed to start'));
      images.set('rev-new', image);
      return Promise.resolve({ revision: 'rev-new', url: CANDIDATE_URL });
    },
    routeAllTraffic: (revision) => {
      calls.push(`routeAllTraffic ${revision}`);
      if (options.failRoute === revision) return Promise.reject(new Error('permission denied'));
      serving = revision;
      return Promise.resolve();
    },
  };
  return { cloudRun, calls, serving: () => serving };
}

/** Smoke test that fails on the URLs listed, and records every URL it checked. */
function smoke(failing: string[] = []) {
  const checked: string[] = [];
  const run = (baseUrl: string): Promise<void> => {
    checked.push(baseUrl);
    return failing.includes(baseUrl)
      ? Promise.reject(new Error(`${baseUrl}/health/db answered 503`))
      : Promise.resolve();
  };
  return { run, checked };
}

const silent = () => undefined;

async function failure(promise: Promise<unknown>): Promise<DeployError> {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(DeployError);
  return error as DeployError;
}

describe('deploy', () => {
  it('tests a revision with no traffic, then sends it all the traffic and tests again', async () => {
    const fake = fakeCloudRun();
    const check = smoke();

    const result = await deploy({
      cloudRun: fake.cloudRun,
      image: IMAGE,
      smoke: check.run,
      log: silent,
    });

    expect(result).toEqual({
      outcome: 'deployed',
      revision: 'rev-new',
      previousRevision: 'rev-old',
      url: SERVICE_URL,
    });
    expect(check.checked).toEqual([CANDIDATE_URL, SERVICE_URL]);
    expect(fake.calls).toEqual(['serving', `deployCandidate ${IMAGE}`, 'routeAllTraffic rev-new']);
    expect(fake.serving()).toBe('rev-new');
  });

  it('only runs the smoke test when the image is already live', async () => {
    const fake = fakeCloudRun({ image: IMAGE });
    const check = smoke();

    const result = await deploy({
      cloudRun: fake.cloudRun,
      image: IMAGE,
      smoke: check.run,
      log: silent,
    });

    expect(result).toEqual({
      outcome: 'already_live',
      revision: 'rev-old',
      previousRevision: null,
      url: SERVICE_URL,
    });
    expect(fake.calls).toEqual(['serving']);
    expect(check.checked).toEqual([SERVICE_URL]);
  });

  it('requires an image pinned by digest, so staging and production run the same bytes', async () => {
    const fake = fakeCloudRun();

    await expect(
      deploy({
        cloudRun: fake.cloudRun,
        image: 'southamerica-east1-docker.pkg.dev/proj/enquadre/api:latest',
        smoke: smoke().run,
        log: silent,
      }),
    ).rejects.toThrow(/digest/);
    expect(fake.calls).toEqual([]);
  });

  it('fails when the new revision does not start, and the live one keeps the traffic', async () => {
    const fake = fakeCloudRun({ failDeploy: true });

    const error = await failure(
      deploy({ cloudRun: fake.cloudRun, image: IMAGE, smoke: smoke().run, log: silent }),
    );

    expect(error.code).toBe('deploy_failed');
    expect(error.message).toMatch(/failed to start/);
    expect(fake.serving()).toBe('rev-old');
  });

  it('never sends traffic to a revision that fails the smoke test', async () => {
    const fake = fakeCloudRun();

    const error = await failure(
      deploy({
        cloudRun: fake.cloudRun,
        image: IMAGE,
        smoke: smoke([CANDIDATE_URL]).run,
        log: silent,
      }),
    );

    expect(error.code).toBe('smoke_failed');
    expect(error.message).toMatch(/503/);
    expect(fake.calls.some((call) => call.startsWith('routeAllTraffic'))).toBe(false);
    expect(fake.serving()).toBe('rev-old');
  });

  it('sends the traffic back to the previous revision when the smoke test fails after the switch', async () => {
    const fake = fakeCloudRun();

    const error = await failure(
      deploy({
        cloudRun: fake.cloudRun,
        image: IMAGE,
        smoke: smoke([SERVICE_URL]).run,
        log: silent,
      }),
    );

    expect(error.code).toBe('rolled_back');
    expect(error.message).toMatch(/rev-old/);
    expect(fake.calls.slice(-2)).toEqual(['routeAllTraffic rev-new', 'routeAllTraffic rev-old']);
    expect(fake.serving()).toBe('rev-old');
  });

  it('says a person is needed when the rollback fails too', async () => {
    const fake = fakeCloudRun({ failRoute: 'rev-old' });

    const error = await failure(
      deploy({
        cloudRun: fake.cloudRun,
        image: IMAGE,
        smoke: smoke([SERVICE_URL]).run,
        log: silent,
      }),
    );

    expect(error.code).toBe('rollback_failed');
    expect(error.message).toMatch(/permission denied/);
  });

  it('logs each step', async () => {
    const lines: string[] = [];

    await deploy({
      cloudRun: fakeCloudRun().cloudRun,
      image: IMAGE,
      smoke: smoke().run,
      log: (line) => lines.push(line),
    });

    expect(lines.join('\n')).toMatch(/rev-old[\s\S]*rev-new[\s\S]*traffic/i);
  });
});
