import { describe, expect, it } from 'vitest';
import { loadEnv } from './env';

const base = {
  DATABASE_URL: 'postgresql://u:s@localhost:5432/db',
  APP_URL: 'http://localhost:5173',
  API_URL: 'http://localhost:3000',
  ENCRYPTION_KEYS: `1:${Buffer.alloc(32, 7).toString('base64')}`,
};

describe('loadEnv', () => {
  it('applies defaults', () => {
    const env = loadEnv(base);
    expect(env).toMatchObject({
      NODE_ENV: 'development',
      PORT: 3000,
      LOG_LEVEL: 'info',
      MAIL_DRIVER: 'console',
      RATE_LIMIT_PER_MINUTE: 300,
      MAGIC_LINKS_PER_HOUR: 5,
      TRUST_PROXY_HOPS: 0,
    });
  });

  it('refuses to start without DATABASE_URL and names the variable', () => {
    expect(() => loadEnv({ ...base, DATABASE_URL: undefined })).toThrow(/DATABASE_URL/);
  });

  it('refuses a DATABASE_URL that is not Postgres', () => {
    expect(() => loadEnv({ ...base, DATABASE_URL: 'mysql://u:s@localhost/db' })).toThrow(
      /DATABASE_URL/,
    );
  });

  it('requires the public API URL the calendar links point to', () => {
    expect(() => loadEnv({ ...base, API_URL: undefined })).toThrow(/API_URL/);
    expect(() => loadEnv({ ...base, API_URL: 'ftp://api.example.test' })).toThrow(/API_URL/);
  });

  it('requires the encryption keys and validates their format', () => {
    expect(() => loadEnv({ ...base, ENCRYPTION_KEYS: undefined })).toThrow(/ENCRYPTION_KEYS/);
    expect(() => loadEnv({ ...base, ENCRYPTION_KEYS: '1:short' })).toThrow(/ENCRYPTION_KEYS/);
  });

  it('refuses the console mailer in production, since it would print magic links to the logs', () => {
    expect(() => loadEnv({ ...base, NODE_ENV: 'production', MAIL_DRIVER: 'console' })).toThrow(
      /MAIL_DRIVER/,
    );
  });

  it('refuses the memory mailer in production', () => {
    expect(() => loadEnv({ ...base, NODE_ENV: 'production', MAIL_DRIVER: 'memory' })).toThrow(
      /MAIL_DRIVER/,
    );
  });
});
