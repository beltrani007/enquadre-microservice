import { describe, expect, it } from 'vitest';
import { readDeployConfig } from '../../../scripts/deploy/config.mts';

const complete = {
  RENDER_API_KEY: 'rnd_secret',
  RENDER_SERVICE_ID: 'srv-abc123',
  DEPLOY_COMMIT: 'a'.repeat(40),
  API_URL: 'https://api.example.test',
};

describe('readDeployConfig', () => {
  it('reads the deploy settings from the environment', () => {
    expect(readDeployConfig(complete)).toEqual({
      apiKey: 'rnd_secret',
      serviceId: 'srv-abc123',
      commitId: 'a'.repeat(40),
      apiUrl: 'https://api.example.test',
    });
  });

  it('names every missing variable at once, so one fix covers them all', () => {
    expect(() => readDeployConfig({ DEPLOY_COMMIT: 'a'.repeat(40) })).toThrow(
      /RENDER_API_KEY.*RENDER_SERVICE_ID.*API_URL/s,
    );
  });

  it('treats an empty variable as missing (an unset GitHub secret is empty)', () => {
    expect(() => readDeployConfig({ ...complete, RENDER_SERVICE_ID: '' })).toThrow(
      /RENDER_SERVICE_ID/,
    );
  });

  it('requires an https API URL', () => {
    expect(() => readDeployConfig({ ...complete, API_URL: 'http://api.example.test' })).toThrow(
      /API_URL/,
    );
  });

  it('never puts the API key in an error message', () => {
    const error = (() => {
      try {
        readDeployConfig({ ...complete, API_URL: 'nope' });
      } catch (e) {
        return e as Error;
      }
    })();
    expect(error?.message).not.toContain('rnd_secret');
  });
});
