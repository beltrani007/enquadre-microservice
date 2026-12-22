export interface DeployConfig {
  project: string;
  region: string;
  service: string;
  image: string;
}

const VARIABLES = {
  project: 'GCP_PROJECT_ID',
  region: 'CLOUD_RUN_REGION',
  service: 'CLOUD_RUN_SERVICE',
  image: 'DEPLOY_IMAGE',
} as const;

/** Patient data stays in Brazil (docs/plano-implementacao.md, "Região dos dados"). */
const REGION = 'southamerica-east1';

/** Reads the deploy settings the workflow passes as environment variables. */
export function readDeployConfig(env: NodeJS.ProcessEnv): DeployConfig {
  const missing = Object.values(VARIABLES).filter((name) => !env[name]);
  if (missing.length > 0) {
    throw new Error(`Missing deploy settings: ${missing.join(', ')}`);
  }
  const config: DeployConfig = {
    project: env[VARIABLES.project] as string,
    region: env[VARIABLES.region] as string,
    service: env[VARIABLES.service] as string,
    image: env[VARIABLES.image] as string,
  };
  if (config.region !== REGION) {
    throw new Error(`CLOUD_RUN_REGION must be ${REGION}, so the data stays in Brazil`);
  }
  return config;
}
