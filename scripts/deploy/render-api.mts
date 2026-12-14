/**
 * The slice of the Render REST API the deploy pipeline uses: create a deploy of
 * an exact commit, read its status, find the live deploy and roll back to it.
 */

export type DeployStatus =
  | 'created'
  | 'queued'
  | 'build_in_progress'
  | 'update_in_progress'
  | 'pre_deploy_in_progress'
  | 'live'
  | 'deactivated'
  | 'build_failed'
  | 'update_failed'
  | 'pre_deploy_failed'
  | 'canceled';

export interface Deploy {
  id: string;
  status: DeployStatus;
  commitId: string | null;
}

export interface RenderApi {
  /** The deploy serving traffic now, or null when the service was never live. */
  liveDeploy(): Promise<Deploy | null>;
  createDeploy(commitId: string): Promise<Deploy>;
  getDeploy(deployId: string): Promise<Deploy>;
  /** Starts a new deploy that runs the same build as `deployId`. */
  rollback(deployId: string): Promise<Deploy>;
}

export class RenderApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'RenderApiError';
    this.status = status;
  }
}

interface RenderDeployBody {
  id: string;
  status: DeployStatus;
  commit?: { id?: string } | null;
}

/** Render returns lists as `[{ deploy, cursor }]`. */
interface RenderDeployListItem {
  deploy: RenderDeployBody;
}

const DEFAULT_BASE_URL = 'https://api.render.com/v1';
/** Deploys are listed newest first; the live one is among the last few. */
const LIST_LIMIT = 20;

function toDeploy(body: RenderDeployBody): Deploy {
  return { id: body.id, status: body.status, commitId: body.commit?.id ?? null };
}

export function createRenderApi(options: {
  apiKey: string;
  serviceId: string;
  fetch: typeof globalThis.fetch;
  baseUrl?: string;
}): RenderApi {
  const { apiKey, serviceId, fetch } = options;
  if (!apiKey) throw new Error('The Render API key is missing');
  if (!serviceId) throw new Error('The Render service id is missing');
  const serviceUrl = `${options.baseUrl ?? DEFAULT_BASE_URL}/services/${encodeURIComponent(serviceId)}`;

  async function request<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    const response = await fetch(`${serviceUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!response.ok) {
      // The body explains the error (bad key, unknown service); the key itself never appears.
      const detail = (await response.text()).slice(0, 500);
      throw new RenderApiError(
        response.status,
        `Render API ${method} ${path} answered ${response.status}: ${detail}`,
      );
    }
    return (await response.json()) as T;
  }

  return {
    async liveDeploy() {
      const items = await request<RenderDeployListItem[]>('GET', `/deploys?limit=${LIST_LIMIT}`);
      const live = items.find((item) => item.deploy.status === 'live');
      return live ? toDeploy(live.deploy) : null;
    },
    async createDeploy(commitId) {
      return toDeploy(
        await request<RenderDeployBody>('POST', '/deploys', {
          commitId,
          clearCache: 'do_not_clear',
        }),
      );
    },
    async getDeploy(deployId) {
      return toDeploy(
        await request<RenderDeployBody>('GET', `/deploys/${encodeURIComponent(deployId)}`),
      );
    },
    async rollback(deployId) {
      return toDeploy(await request<RenderDeployBody>('POST', '/rollback', { deployId }));
    },
  };
}
