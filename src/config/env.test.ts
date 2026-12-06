import { describe, expect, it } from 'vitest';
import { loadEnv } from './env';

describe('loadEnv', () => {
  it('applies defaults', () => {
    const env = loadEnv({ DATABASE_URL: 'postgresql://u:s@localhost:5432/db' });
    expect(env).toMatchObject({ NODE_ENV: 'development', PORT: 3000, LOG_LEVEL: 'info' });
  });

  it('refuses to start without DATABASE_URL and names the variable', () => {
    expect(() => loadEnv({})).toThrow(/DATABASE_URL/);
  });

  it('refuses a DATABASE_URL that is not Postgres', () => {
    expect(() => loadEnv({ DATABASE_URL: 'mysql://u:s@localhost/db' })).toThrow(/DATABASE_URL/);
  });
});
