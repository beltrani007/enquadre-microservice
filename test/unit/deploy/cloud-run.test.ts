import { describe, expect, it } from 'vitest';
import { CloudRunError, createCloudRun } from '../../../scripts/deploy/cloud-run.mts';

const IMAGE = `southamerica-east1-docker.pkg.dev/proj/enquadre/api@sha256:${'a'.repeat(64)}`;
const OLD_IMAGE = `southamerica-east1-docker.pkg.dev/proj/enquadre/api@sha256:${'b'.repeat(64)}`;
const URL_ = 'https://enquadre-api-xyz-rj.a.run.app';
const TARGET = ['--region', 'southamerica-east1', '--project', 'proj', '--format', 'json'];

/** Fake gcloud: answers `describe` from the given state and records every call. */
function fakeGcloud(service: unknown, revisions: Record<string, string> = {}) {
  const calls: string[][] = [];
  let current = service;
  const gcloud = (args: string[]): Promise<string> => {
    calls.push(args);
    const [, resource, verb, name] = args;
    if (resource === 'services' && verb === 'describe')
      return Promise.resolve(JSON.stringify(current));
    if (resource === 'revisions' && verb === 'describe') {
      const image = revisions[name ?? ''];
      if (!image) return Promise.reject(new Error(`no revision ${String(name)}`));
      return Promise.resolve(JSON.stringify({ spec: { containers: [{ image }] } }));
    }
    return Promise.resolve('');
  };
  return { gcloud, calls, set: (next: unknown) => (current = next) };
}

const cloudRun = (gcloud: (args: string[]) => Promise<string>) =>
  createCloudRun({
    gcloud,
    project: 'proj',
    region: 'southamerica-east1',
    service: 'enquadre-api',
  });

describe('createCloudRun', () => {
  it('finds the revision that serves all the traffic and its image', async () => {
    const fake = fakeGcloud(
      {
        status: { url: URL_, traffic: [{ revisionName: 'enquadre-api-00002-abc', percent: 100 }] },
      },
      { 'enquadre-api-00002-abc': OLD_IMAGE },
    );

    await expect(cloudRun(fake.gcloud).serving()).resolves.toEqual({
      url: URL_,
      revision: 'enquadre-api-00002-abc',
      image: OLD_IMAGE,
    });
    expect(fake.calls).toEqual([
      ['run', 'services', 'describe', 'enquadre-api', ...TARGET],
      ['run', 'revisions', 'describe', 'enquadre-api-00002-abc', ...TARGET],
    ]);
  });

  it('resolves traffic sent to the latest revision to the latest ready one', async () => {
    const fake = fakeGcloud(
      {
        status: {
          url: URL_,
          latestReadyRevisionName: 'enquadre-api-00001-aaa',
          traffic: [{ latestRevision: true, percent: 100 }],
        },
      },
      { 'enquadre-api-00001-aaa': OLD_IMAGE },
    );

    await expect(cloudRun(fake.gcloud).serving()).resolves.toMatchObject({
      revision: 'enquadre-api-00001-aaa',
    });
  });

  it('refuses a service whose traffic is split, which a person set up on purpose', async () => {
    const fake = fakeGcloud({
      status: {
        url: URL_,
        traffic: [
          { revisionName: 'a', percent: 90 },
          { revisionName: 'b', percent: 10 },
        ],
      },
    });

    await expect(cloudRun(fake.gcloud).serving()).rejects.toThrow(CloudRunError);
  });

  it('deploys a candidate revision with no traffic and returns its tagged URL', async () => {
    const fake = fakeGcloud({
      status: {
        url: URL_,
        latestCreatedRevisionName: 'enquadre-api-00003-new',
        latestReadyRevisionName: 'enquadre-api-00003-new',
        traffic: [
          { revisionName: 'enquadre-api-00002-abc', percent: 100 },
          {
            revisionName: 'enquadre-api-00003-new',
            tag: 'candidate',
            url: 'https://candidate---enquadre-api-xyz-rj.a.run.app',
          },
        ],
      },
    });

    await expect(cloudRun(fake.gcloud).deployCandidate(IMAGE)).resolves.toEqual({
      revision: 'enquadre-api-00003-new',
      url: 'https://candidate---enquadre-api-xyz-rj.a.run.app',
    });
    expect(fake.calls[0]).toEqual([
      'run',
      'deploy',
      'enquadre-api',
      '--image',
      IMAGE,
      '--no-traffic',
      '--tag',
      'candidate',
      '--quiet',
      ...TARGET,
    ]);
  });

  it('fails when the new revision is not ready', async () => {
    const fake = fakeGcloud({
      status: {
        url: URL_,
        latestCreatedRevisionName: 'enquadre-api-00003-new',
        latestReadyRevisionName: 'enquadre-api-00002-abc',
        traffic: [{ revisionName: 'enquadre-api-00002-abc', percent: 100 }],
      },
    });

    await expect(cloudRun(fake.gcloud).deployCandidate(IMAGE)).rejects.toThrow(/not ready/);
  });

  it('sends all the traffic to one revision', async () => {
    const fake = fakeGcloud({});

    await cloudRun(fake.gcloud).routeAllTraffic('enquadre-api-00003-new');

    expect(fake.calls).toEqual([
      [
        'run',
        'services',
        'update-traffic',
        'enquadre-api',
        '--to-revisions',
        'enquadre-api-00003-new=100',
        '--quiet',
        ...TARGET,
      ],
    ]);
  });

  it('wraps an answer that is not the expected JSON', async () => {
    await expect(cloudRun(() => Promise.resolve('oops')).serving()).rejects.toThrow(CloudRunError);
  });
});
