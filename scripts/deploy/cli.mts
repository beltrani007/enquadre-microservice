/**
 * Entry point for the CD workflow: `node scripts/deploy/cli.mts`.
 * Reads RENDER_API_KEY, RENDER_SERVICE_ID, DEPLOY_COMMIT and API_URL.
 */
import { appendFileSync } from 'node:fs';
import { readDeployConfig } from './config.mts';
import { deploy, DeployError } from './deploy.mts';
import { createRenderApi } from './render-api.mts';
import { smokeTest } from './smoke-test.mts';

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const log = (message: string): void => {
  console.log(message);
};

/** The workflow appends this file to the job summary (deploy.yml). */
const SUMMARY_FILE = 'deploy-summary.md';

function summary(lines: string[]): void {
  appendFileSync(SUMMARY_FILE, `${lines.join('\n')}\n`);
}

const config = readDeployConfig(process.env);
const environment = process.env['DEPLOY_ENVIRONMENT'] ?? 'unknown';
const api = createRenderApi({ apiKey: config.apiKey, serviceId: config.serviceId, fetch });

try {
  const result = await deploy({
    api,
    commitId: config.commitId,
    smoke: () => smokeTest({ baseUrl: config.apiUrl, fetch, sleep }),
    now: Date.now,
    sleep,
    log,
  });
  log(`Done: ${result.outcome}, ${result.deployId}`);
  summary([
    `### Deploy em ${environment}`,
    '',
    `- Commit: \`${result.commitId}\``,
    `- Resultado: ${result.outcome === 'deployed' ? 'publicado' : 'já estava no ar'}`,
    `- Deploy do Render: \`${result.deployId}\``,
    `- Smoke test: ${config.apiUrl}/health e /health/db ok`,
  ]);
} catch (error) {
  const code = error instanceof DeployError ? error.code : 'error';
  const message = error instanceof Error ? error.message : String(error);
  console.error(`::error title=Deploy em ${environment} falhou (${code})::${message}`);
  summary([`### Deploy em ${environment} falhou`, '', `- Motivo: \`${code}\``, `- ${message}`]);
  process.exitCode = 1;
}
