import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  /** Where the web server reaches the API (never exposed to browsers). */
  API_URL: z.url().default('http://localhost:4580'),
  /** Public address of this site, used in invitation links. */
  PUBLIC_URL: z.url().default('http://localhost:3580'),
});

export type WebEnv = z.infer<typeof envSchema>;

let cached: WebEnv | undefined;

/** Validated on first use, so a misconfiguration fails loudly with a clear message. */
export function env(): WebEnv {
  if (!cached) {
    const parsed = envSchema.safeParse(process.env);
    if (!parsed.success) {
      throw new Error(`Invalid web environment: ${z.prettifyError(parsed.error)}`);
    }
    cached = parsed.data;
  }
  return cached;
}

export const apiBase = () => `${env().API_URL.replace(/\/$/, '')}/api/v1`;
