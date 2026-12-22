import { z } from 'zod';
import { parseEncryptionKeys } from '../crypto/encryption.service';

const DEVELOPMENT_SENDER = 'PSIEnquadre <no-reply@localhost>';

/**
 * Environment variables, validated at startup. A missing or invalid variable
 * stops the process with a clear message instead of failing later mid-request.
 */
const databaseUrl = z.url({ protocol: /^postgres(ql)?$/ });

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(3000),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    DATABASE_URL: databaseUrl,
    /** Frontend base URL; magic links point to it. */
    APP_URL: z.url({ protocol: /^https?$/ }),
    /** Public base URL of this API; calendar feed links point to it. */
    API_URL: z.url({ protocol: /^https?$/ }),
    /** `version:base64` 32-byte AES keys, comma-separated (see parseEncryptionKeys). */
    ENCRYPTION_KEYS: z.string().superRefine((value, ctx) => {
      try {
        parseEncryptionKeys(value);
      } catch (error) {
        ctx.addIssue({ code: 'custom', message: (error as Error).message });
      }
    }),
    /** Shared with the scheduler that calls the daily jobs; the jobs refuse every call without it. */
    JOBS_SECRET: z.string().min(32).optional(),
    /** Requests per minute per session (or per address without a session). */
    RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(300),
    /** Magic links per hour, per e-mail and per address. */
    MAGIC_LINKS_PER_HOUR: z.coerce.number().int().positive().default(5),
    /** Proxies in front of the API (1 on Cloud Run), so the client address is the real one. */
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
    /** `console` prints e-mails (development), `memory` keeps them (tests), `resend` sends them. */
    MAIL_DRIVER: z.enum(['console', 'memory', 'resend']).default('console'),
    /** API key of the Resend account; required with MAIL_DRIVER=resend. */
    RESEND_API_KEY: z.string().min(1).optional(),
    /** Sender, on a domain verified in Resend. */
    MAIL_FROM: z.string().min(3).default(DEVELOPMENT_SENDER),
  })
  .superRefine((env, ctx) => {
    if (env.MAIL_DRIVER === 'resend' && !env.RESEND_API_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['RESEND_API_KEY'],
        message: 'Required with MAIL_DRIVER=resend',
      });
    }
    if (env.NODE_ENV !== 'production') return;
    // console would print magic links to the logs and memory would drop them.
    if (env.MAIL_DRIVER !== 'resend') {
      ctx.addIssue({
        code: 'custom',
        path: ['MAIL_DRIVER'],
        message: `The ${env.MAIL_DRIVER} mailer cannot run in production`,
      });
    }
    if (env.MAIL_FROM === DEVELOPMENT_SENDER) {
      ctx.addIssue({
        code: 'custom',
        path: ['MAIL_FROM'],
        message: 'Set a sender on the domain verified in the e-mail provider',
      });
    }
    if (!env.JOBS_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['JOBS_SECRET'],
        message: 'Required in production, or the daily reminders cannot run',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

/** What the migrations and the tax table seed need: the database, and nothing else. */
const databaseEnvSchema = z.object({ DATABASE_URL: databaseUrl });

export type DatabaseEnv = Pick<Env, 'DATABASE_URL'>;

function parse<T>(schema: z.ZodType<T>, source: NodeJS.ProcessEnv): T {
  const result = schema.safeParse(source);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment variables:\n${issues}`);
  }
  return result.data;
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  return parse(envSchema, source);
}

/**
 * For the deploy pipeline, which runs migrations and the seed holding the
 * database URL but none of the application secrets.
 */
export function loadDatabaseEnv(source: NodeJS.ProcessEnv = process.env): DatabaseEnv {
  return parse(databaseEnvSchema, source);
}
