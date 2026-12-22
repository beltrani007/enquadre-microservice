/**
 * The Cloud Run calls the deploy needs, through the gcloud CLI that the workflow
 * installs and signs in with Workload Identity Federation (no stored key).
 */

/** Runs gcloud with these arguments and resolves to its standard output. */
export type Gcloud = (args: string[]) => Promise<string>;

export interface Serving {
  /** The service's own URL, which always reaches the revision with the traffic. */
  url: string;
  revision: string;
  image: string;
}

export interface Candidate {
  revision: string;
  /** URL of the candidate tag: reaches the new revision while it has no traffic. */
  url: string;
}

export interface CloudRun {
  serving(): Promise<Serving>;
  deployCandidate(image: string): Promise<Candidate>;
  routeAllTraffic(revision: string): Promise<void>;
}

export class CloudRunError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CloudRunError';
  }
}

export const CANDIDATE_TAG = 'candidate';

interface TrafficTarget {
  revisionName?: string;
  latestRevision?: boolean;
  percent?: number;
  tag?: string;
  url?: string;
}

interface ServiceStatus {
  url?: string;
  latestCreatedRevisionName?: string;
  latestReadyRevisionName?: string;
  traffic?: TrafficTarget[];
}

function parse(output: string, what: string): unknown {
  try {
    return JSON.parse(output);
  } catch {
    throw new CloudRunError(`gcloud did not answer JSON for ${what}`);
  }
}

function present(value: string | undefined, what: string): string {
  if (!value) throw new CloudRunError(`The service has no ${what}`);
  return value;
}

export function createCloudRun(options: {
  gcloud: Gcloud;
  project: string;
  region: string;
  service: string;
}): CloudRun {
  const { gcloud, service } = options;
  const target = ['--region', options.region, '--project', options.project, '--format', 'json'];

  const describe = async (): Promise<ServiceStatus> => {
    const output = await gcloud(['run', 'services', 'describe', service, ...target]);
    return (parse(output, `service ${service}`) as { status?: ServiceStatus }).status ?? {};
  };

  return {
    async serving() {
      const status = await describe();
      const all = (status.traffic ?? []).find((entry) => entry.percent === 100);
      if (!all) {
        throw new CloudRunError(
          `No single revision serves all the traffic of ${service}; fix the split by hand first`,
        );
      }
      const revision = all.latestRevision
        ? present(status.latestReadyRevisionName, 'ready revision')
        : present(all.revisionName, 'revision with the traffic');
      const output = await gcloud(['run', 'revisions', 'describe', revision, ...target]);
      const { spec } = parse(output, `revision ${revision}`) as {
        spec?: { containers?: { image?: string }[] };
      };
      const image = spec?.containers?.[0]?.image;
      return { url: present(status.url, 'URL'), revision, image: present(image, 'image') };
    },

    async deployCandidate(image) {
      await gcloud([
        'run',
        'deploy',
        service,
        '--image',
        image,
        '--no-traffic',
        '--tag',
        CANDIDATE_TAG,
        '--quiet',
        ...target,
      ]);
      const status = await describe();
      const revision = present(status.latestCreatedRevisionName, 'new revision');
      if (status.latestReadyRevisionName !== revision) {
        throw new CloudRunError(`Revision ${revision} is not ready`);
      }
      const tagged = (status.traffic ?? []).find((entry) => entry.tag === CANDIDATE_TAG);
      return { revision, url: present(tagged?.url, `${CANDIDATE_TAG} tag URL`) };
    },

    async routeAllTraffic(revision) {
      await gcloud([
        'run',
        'services',
        'update-traffic',
        service,
        '--to-revisions',
        `${revision}=100`,
        '--quiet',
        ...target,
      ]);
    },
  };
}
