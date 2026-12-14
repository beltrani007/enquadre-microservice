export interface DeployConfig {
  apiKey: string;
  serviceId: string;
  commitId: string;
  apiUrl: string;
}

const VARIABLES = {
  apiKey: 'RENDER_API_KEY',
  serviceId: 'RENDER_SERVICE_ID',
  commitId: 'DEPLOY_COMMIT',
  apiUrl: 'API_URL',
} as const;

/** Reads the deploy settings the workflow passes as environment variables. */
export function readDeployConfig(env: NodeJS.ProcessEnv): DeployConfig {
  const missing = Object.values(VARIABLES).filter((name) => !env[name]);
  if (missing.length > 0) {
    throw new Error(`Missing deploy settings: ${missing.join(', ')}`);
  }
  const config: DeployConfig = {
    apiKey: env[VARIABLES.apiKey] as string,
    serviceId: env[VARIABLES.serviceId] as string,
    commitId: env[VARIABLES.commitId] as string,
    apiUrl: env[VARIABLES.apiUrl] as string,
  };
  if (!URL.canParse(config.apiUrl) || new URL(config.apiUrl).protocol !== 'https:') {
    throw new Error('API_URL must be the public https URL of the environment');
  }
  return config;
}
