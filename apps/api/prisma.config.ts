import { existsSync } from 'node:fs';
import { defineConfig } from 'prisma/config';

// Prisma 7 no longer loads .env files: use the repository's root .env in development.
const rootEnv = new URL('../../.env', import.meta.url);
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

/**
 * Migrations run with the owner role (DATABASE_MIGRATION_URL); the API itself
 * connects with the restricted application role (DATABASE_URL).
 */
const url = process.env.DATABASE_MIGRATION_URL ?? process.env.DATABASE_URL ?? '';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: { url },
});
