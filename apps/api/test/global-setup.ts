import { execFileSync } from 'node:child_process';
import pg from 'pg';
import { testDatabaseUrls } from './database-urls.js';

/**
 * Recreates the test schema from scratch and applies every migration, exactly
 * as a production deployment would (`prisma migrate deploy`). The audit log is
 * append-only, so tests never clean tables: each test creates its own data.
 */
export default async function setup(): Promise<void> {
  const { migrationUrl } = testDatabaseUrls();
  const client = new pg.Client({ connectionString: migrationUrl });
  await client.connect();
  try {
    await client.query('DROP SCHEMA IF EXISTS public CASCADE');
    await client.query('CREATE SCHEMA public');
  } finally {
    await client.end();
  }
  execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
    env: { ...process.env, DATABASE_MIGRATION_URL: migrationUrl, PRISMA_HIDE_UPDATE_MESSAGE: '1' },
    stdio: 'pipe',
    shell: process.platform === 'win32',
  });
}
