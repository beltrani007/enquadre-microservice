import { z } from 'zod';
import { parseEncryptionKeys } from '../crypto/encryption.service';

/**
 * Environment variables, validated at startup. A missing or invalid variable
 * stops the process with a clear message instead of failing later mid-request.
 */
export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(3000),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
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
    /** `console` prints e-mails (development); `memory` keeps them for tests. */
    /** Shared with the scheduler that calls the daily jobs; the jobs refuse every call without it. */
    JOBS_SECRET: z.string().min(32).optional(),
    /** Requests per minute per session (or per address without a session). */
    RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(300),
    /** Magic links per hour, per e-mail and per address. */
    MAGIC_LINKS_PER_HOUR: z.coerce.number().int().positive().default(5),
    /** Proxies in front of the API (1 on Render), so the client address is the real one. */
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
    MAIL_DRIVER: z.enum(['console', 'memory']).default('console'),
    MAIL_FROM: z.string().min(3).default('PSIEnquadre <no-reply@localhost>'),
  })
  .superRefine((env, ctx) => {
    // Both drivers are for development and tests: console would print magic links to the
    // logs, memory would drop them. Production needs the real provider (deploy phase).
    if (env.NODE_ENV === 'production') {
      ctx.addIssue({
        code: 'custom',
        path: ['MAIL_DRIVER'],
        message: `The ${env.MAIL_DRIVER} mailer cannot run in production`,
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment variables:\n${issues}`);
  }
  return result.data;
}
