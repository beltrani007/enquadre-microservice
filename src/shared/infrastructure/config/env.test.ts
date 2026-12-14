import { describe, expect, it } from 'vitest';
import { loadDatabaseEnv, loadEnv } from './env';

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

  describe('in production', () => {
    const production = {
      ...base,
      NODE_ENV: 'production',
      MAIL_DRIVER: 'resend',
      RESEND_API_KEY: 're_live_key',
      MAIL_FROM: 'PSIEnquadre <no-reply@mail.psienquadre.com.br>',
      JOBS_SECRET: 'j'.repeat(32),
    };

    it('starts with the Resend mailer, its key, a real sender and the jobs secret', () => {
      expect(loadEnv(production)).toMatchObject({ MAIL_DRIVER: 'resend' });
    });

    it('requires the jobs secret, or the daily reminders could never run', () => {
      expect(() => loadEnv({ ...production, JOBS_SECRET: undefined })).toThrow(/JOBS_SECRET/);
    });

    it('refuses the development sender address', () => {
      expect(() => loadEnv({ ...production, MAIL_FROM: undefined })).toThrow(/MAIL_FROM/);
    });
  });

  it('requires the Resend API key with the Resend mailer', () => {
    expect(() => loadEnv({ ...base, MAIL_DRIVER: 'resend' })).toThrow(/RESEND_API_KEY/);
    expect(loadEnv({ ...base, MAIL_DRIVER: 'resend', RESEND_API_KEY: 're_key' })).toMatchObject({
      MAIL_DRIVER: 'resend',
    });
  });
});

describe('loadDatabaseEnv', () => {
  // Migrations and the tax table seed run in the deploy pipeline, which holds the
  // database URL but none of the application secrets.
  it('needs only DATABASE_URL', () => {
    expect(loadDatabaseEnv({ DATABASE_URL: base.DATABASE_URL })).toEqual({
      DATABASE_URL: base.DATABASE_URL,
    });
  });

  it('does not return the other variables', () => {
    expect(Object.keys(loadDatabaseEnv(base))).toEqual(['DATABASE_URL']);
  });

  it('refuses to run without DATABASE_URL and names the variable', () => {
    expect(() => loadDatabaseEnv({})).toThrow(/DATABASE_URL/);
  });

  it('refuses a DATABASE_URL that is not Postgres', () => {
    expect(() => loadDatabaseEnv({ DATABASE_URL: 'mysql://u:s@localhost/db' })).toThrow(
      /DATABASE_URL/,
    );
  });
});
