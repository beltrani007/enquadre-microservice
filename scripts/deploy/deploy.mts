import type { CloudRun } from './cloud-run.mts';

export type DeployErrorCode =
  /** The new revision did not start; the live one keeps the traffic. */
  | 'deploy_failed'
  /** The new revision failed the smoke test before getting any traffic. */
  | 'smoke_failed'
  /** The smoke test failed after the switch and the previous revision has the traffic again. */
  | 'rolled_back'
  /** The smoke test failed and so did the rollback: production needs a person now. */
  | 'rollback_failed';

export class DeployError extends Error {
  readonly code: DeployErrorCode;

  constructor(code: DeployErrorCode, message: string) {
    super(message);
    this.name = 'DeployError';
    this.code = code;
  }
}

export interface DeployResult {
  outcome: 'deployed' | 'already_live';
  revision: string;
  previousRevision: string | null;
  url: string;
}

const PINNED_IMAGE = /^[^\s@]+@sha256:[0-9a-f]{64}$/;

const reasonOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/**
 * Deploys `image` to Cloud Run without traffic and smoke tests the new revision
 * through its own URL. Only then does it get all the traffic, and a second smoke
 * test through the service URL sends the traffic back to the previous revision
 * if it fails. Migrations ran before this, so they must work with the previous
 * code too (expand first, remove later).
 */
export async function deploy(options: {
  cloudRun: CloudRun;
  image: string;
  smoke: (baseUrl: string) => Promise<void>;
  log: (message: string) => void;
}): Promise<DeployResult> {
  const { cloudRun, image, smoke, log } = options;
  if (!PINNED_IMAGE.test(image)) {
    throw new Error(`Expected an image pinned by digest (name@sha256:...), got "${image}"`);
  }

  const live = await cloudRun.serving();
  if (live.image === image) {
    log(`The image is already live in ${live.revision}; running the smoke test only`);
    await smoke(live.url);
    return {
      outcome: 'already_live',
      revision: live.revision,
      previousRevision: null,
      url: live.url,
    };
  }
  log(`Live now: ${live.revision} (${live.image})`);

  let candidate;
  try {
    candidate = await cloudRun.deployCandidate(image);
  } catch (error) {
    throw new DeployError('deploy_failed', reasonOf(error));
  }
  log(`Revision ${candidate.revision} is up with no traffic; testing ${candidate.url}`);

  try {
    await smoke(candidate.url);
  } catch (error) {
    throw new DeployError(
      'smoke_failed',
      `${reasonOf(error)}. ${candidate.revision} never got traffic; ${live.revision} is still live`,
    );
  }

  await cloudRun.routeAllTraffic(candidate.revision);
  log(`All the traffic now goes to ${candidate.revision}; testing ${live.url}`);

  try {
    await smoke(live.url);
  } catch (error) {
    const reason = reasonOf(error);
    log(`Smoke test failed (${reason}); sending the traffic back to ${live.revision}`);
    try {
      await cloudRun.routeAllTraffic(live.revision);
    } catch (rollbackError) {
      throw new DeployError(
        'rollback_failed',
        `${reason}. Sending the traffic back to ${live.revision} failed too: ${reasonOf(rollbackError)}`,
      );
    }
    throw new DeployError('rolled_back', `${reason}. The traffic is back on ${live.revision}`);
  }

  return {
    outcome: 'deployed',
    revision: candidate.revision,
    previousRevision: live.revision,
    url: live.url,
  };
}
