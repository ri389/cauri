import { z } from 'zod';

/**
 * Empty strings (e.g. `FOO=` in a .env file or an unset Compose variable)
 * are treated as "not provided" so that defaults apply and required
 * variables fail loudly instead of silently accepting "".
 */
const emptyToUndefined = (value: unknown): unknown => (value === '' ? undefined : value);

const optional = <T extends z.ZodType>(schema: T) => z.preprocess(emptyToUndefined, schema);

export const envSchema = z
  .object({
    NODE_ENV: optional(z.enum(['development', 'test', 'production']).default('development')),
    API_HOST: optional(z.string().default('0.0.0.0')),
    API_PORT: optional(z.coerce.number().int().min(1).max(65535).default(4580)),
    LOG_LEVEL: optional(
      z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
    ),
    /** Set to true behind a reverse proxy (Caddy) so client IPs are read from X-Forwarded-For. */
    TRUST_PROXY: optional(
      z
        .enum(['true', 'false'])
        .default('false')
        .transform((value) => value === 'true'),
    ),
    DATABASE_URL: optional(
      z.url({ protocol: /^postgres(ql)?$/, error: 'must be a postgresql:// connection URL' }),
    ),
    /** HS256 key of the access tokens: at least 32 random characters. */
    JWT_ACCESS_SECRET: optional(z.string().min(32, 'must be at least 32 characters')),
    /** Per-IP limit on credential endpoints (register, login, refresh). */
    AUTH_RATE_LIMIT_PER_MINUTE: optional(z.coerce.number().int().min(1).default(10)),
    /** Brevo key for transactional emails. Without it, emails are only logged. */
    BREVO_API_KEY: optional(z.string().min(1).optional()),
    /** Sender address, verified in Brevo. Required with BREVO_API_KEY. */
    MAIL_FROM_EMAIL: optional(z.email().optional()),
    MAIL_FROM_NAME: optional(z.string().min(1).max(70).default('Cauri')),
    /** Address of the web app, for the links in emails. */
    PUBLIC_URL: optional(z.url().default('http://localhost:3580')),
  })
  .refine((env) => env.BREVO_API_KEY === undefined || env.MAIL_FROM_EMAIL !== undefined, {
    path: ['MAIL_FROM_EMAIL'],
    error: 'is required when BREVO_API_KEY is set',
  });

export type Env = z.infer<typeof envSchema>;

export class InvalidEnvironmentError extends Error {
  override readonly name = 'InvalidEnvironmentError';
}

/**
 * Validates the environment once at startup. Throws with a readable list of
 * every invalid or missing variable, so a misconfigured deployment fails fast.
 */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    throw new InvalidEnvironmentError(
      `Invalid environment configuration:\n${z.prettifyError(result.error)}`,
    );
  }
  return result.data;
}
