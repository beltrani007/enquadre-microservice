import type { Deploy, DeployStatus, RenderApi } from './render-api.mts';

export type DeployErrorCode =
  /** The build or the switch failed; Render keeps the previous deploy live. */
  | 'deploy_failed'
  | 'timeout'
  /** The smoke test failed and the previous deploy is live again. */
  | 'rolled_back'
  /** The smoke test failed on the first deploy: there is nothing to go back to. */
  | 'smoke_failed'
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
  deployId: string;
  commitId: string;
  previousDeployId: string | null;
}

const FAILED: readonly DeployStatus[] = [
  'build_failed',
  'update_failed',
  'pre_deploy_failed',
  'canceled',
  'deactivated',
];

const FULL_SHA = /^[0-9a-f]{40}$/;

interface Clock {
  now: () => number;
  sleep: (ms: number) => Promise<void>;
}

async function waitUntilLive(
  api: RenderApi,
  started: Deploy,
  clock: Clock,
  pollIntervalMs: number,
  timeoutMs: number,
  log: (message: string) => void,
): Promise<Deploy> {
  const deadline = clock.now() + timeoutMs;
  let deploy = started;
  let lastStatus: DeployStatus | null = null;
  while (deploy.status !== 'live') {
    if (FAILED.includes(deploy.status)) {
      throw new DeployError('deploy_failed', `Deploy ${deploy.id} ended as ${deploy.status}`);
    }
    if (clock.now() >= deadline) {
      throw new DeployError(
        'timeout',
        `Deploy ${deploy.id} still ${deploy.status} after ${Math.round(timeoutMs / 1000)}s`,
      );
    }
    await clock.sleep(pollIntervalMs);
    deploy = await api.getDeploy(deploy.id);
    if (deploy.status !== lastStatus) {
      log(`Deploy ${deploy.id}: ${deploy.status}`);
      lastStatus = deploy.status;
    }
  }
  return deploy;
}

/**
 * Deploys `commitId`, waits until Render serves it and smoke tests it. When the
 * smoke test fails, rolls back to the deploy that was live before. Migrations
 * ran before this, so they must work with the previous code too (expand first,
 * remove later).
 */
export async function deploy(options: {
  api: RenderApi;
  commitId: string;
  smoke: () => Promise<void>;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  log: (message: string) => void;
  pollIntervalMs?: number;
  timeoutMs?: number;
}): Promise<DeployResult> {
  const { api, commitId, smoke, log } = options;
  const clock: Clock = { now: options.now, sleep: options.sleep };
  const pollIntervalMs = options.pollIntervalMs ?? 10_000;
  const timeoutMs = options.timeoutMs ?? 15 * 60_000;
  if (!FULL_SHA.test(commitId)) {
    throw new Error(`Expected a full commit SHA (40 hex characters), got "${commitId}"`);
  }

  const previous = await api.liveDeploy();
  if (previous?.commitId === commitId) {
    log(`Commit ${commitId} is already live (${previous.id}); running the smoke test only`);
    await smoke();
    return { outcome: 'already_live', deployId: previous.id, commitId, previousDeployId: null };
  }

  log(
    `Live now: ${previous ? `${previous.id} (${previous.commitId ?? 'unknown commit'})` : 'nothing'}`,
  );
  const started = await api.createDeploy(commitId);
  log(`Deploy ${started.id} created for ${commitId}`);
  const live = await waitUntilLive(api, started, clock, pollIntervalMs, timeoutMs, log);

  try {
    await smoke();
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    if (!previous) {
      throw new DeployError('smoke_failed', `${reason}. First deploy: nothing to roll back to`);
    }
    log(`Smoke test failed (${reason}); rolling back to ${previous.id}`);
    try {
      const rollback = await api.rollback(previous.id);
      await waitUntilLive(api, rollback, clock, pollIntervalMs, timeoutMs, log);
    } catch (rollbackError) {
      const detail = rollbackError instanceof Error ? rollbackError.message : String(rollbackError);
      throw new DeployError(
        'rollback_failed',
        `${reason}. The rollback to ${previous.id} failed too: ${detail}`,
      );
    }
    throw new DeployError('rolled_back', `${reason}. Rolled back to ${previous.id}`);
  }

  return {
    outcome: 'deployed',
    deployId: live.id,
    commitId,
    previousDeployId: previous?.id ?? null,
  };
}
