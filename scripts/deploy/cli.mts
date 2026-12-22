/**
 * Entry point for the CD workflow: `node scripts/deploy/cli.mts`.
 * Reads GCP_PROJECT_ID, CLOUD_RUN_REGION, CLOUD_RUN_SERVICE and DEPLOY_IMAGE, and
 * calls the gcloud CLI the workflow signed in.
 */
import { execFile } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { promisify } from 'node:util';
import { createCloudRun } from './cloud-run.mts';
import { readDeployConfig } from './config.mts';
import { deploy, DeployError } from './deploy.mts';
import { smokeTest } from './smoke-test.mts';

const run = promisify(execFile);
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
const cloudRun = createCloudRun({
  ...config,
  gcloud: async (args) => {
    try {
      const { stdout } = await run('gcloud', args, { maxBuffer: 10 * 1024 * 1024 });
      return stdout;
    } catch (error) {
      const stderr = (error as { stderr?: string }).stderr?.trim();
      throw new Error(`gcloud ${args.slice(0, 3).join(' ')} failed: ${stderr ?? String(error)}`, {
        cause: error,
      });
    }
  },
});

try {
  const result = await deploy({
    cloudRun,
    image: config.image,
    smoke: (baseUrl) => smokeTest({ baseUrl, fetch, sleep }),
    log,
  });
  log(`Done: ${result.outcome}, ${result.revision}`);
  summary([
    `### Deploy em ${environment}`,
    '',
    `- Imagem: \`${config.image}\``,
    `- Resultado: ${result.outcome === 'deployed' ? 'publicado' : 'já estava no ar'}`,
    `- Revisão no ar: \`${result.revision}\``,
    ...(result.previousRevision ? [`- Revisão anterior: \`${result.previousRevision}\``] : []),
    `- Smoke test: ${result.url}/health e /health/db ok`,
  ]);
} catch (error) {
  const code = error instanceof DeployError ? error.code : 'error';
  const message = error instanceof Error ? error.message : String(error);
  console.error(`::error title=Deploy em ${environment} falhou (${code})::${message}`);
  summary([`### Deploy em ${environment} falhou`, '', `- Motivo: \`${code}\``, `- ${message}`]);
  process.exitCode = 1;
}
