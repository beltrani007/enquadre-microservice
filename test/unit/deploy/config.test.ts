import { describe, expect, it } from 'vitest';
import { readDeployConfig } from '../../../scripts/deploy/config.mts';

const IMAGE = `southamerica-east1-docker.pkg.dev/proj/enquadre/api@sha256:${'a'.repeat(64)}`;
const complete = {
  GCP_PROJECT_ID: 'enquadre-prod',
  CLOUD_RUN_REGION: 'southamerica-east1',
  CLOUD_RUN_SERVICE: 'enquadre-api',
  DEPLOY_IMAGE: IMAGE,
};

describe('readDeployConfig', () => {
  it('reads the deploy settings from the environment', () => {
    expect(readDeployConfig(complete)).toEqual({
      project: 'enquadre-prod',
      region: 'southamerica-east1',
      service: 'enquadre-api',
      image: IMAGE,
    });
  });

  it('names every missing variable at once, so one fix covers them all', () => {
    expect(() => readDeployConfig({ DEPLOY_IMAGE: IMAGE })).toThrow(
      /GCP_PROJECT_ID.*CLOUD_RUN_REGION.*CLOUD_RUN_SERVICE/s,
    );
  });

  it('treats an empty variable as missing (an unset GitHub variable is empty)', () => {
    expect(() => readDeployConfig({ ...complete, CLOUD_RUN_SERVICE: '' })).toThrow(
      /CLOUD_RUN_SERVICE/,
    );
  });

  it('keeps the data in Brazil: only the São Paulo region is accepted', () => {
    expect(() => readDeployConfig({ ...complete, CLOUD_RUN_REGION: 'us-central1' })).toThrow(
      /southamerica-east1/,
    );
  });
});
