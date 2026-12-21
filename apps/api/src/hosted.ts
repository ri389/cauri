import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

/**
 * Entry point on a host that gives one database owner and nothing else
 * (Render). Before the API starts:
 * 1. the restricted role "cauri_app" is created (or its password updated),
 *    with the owner's connection, DATABASE_MIGRATION_URL;
 * 2. the migrations run as the owner, granting that role its privileges
 *    (and withholding UPDATE/DELETE on the audit log);
 * 3. the API connects as "cauri_app": DATABASE_URL is the owner's address
 *    with the role's credentials.
 */
const APP_ROLE = 'cauri_app';

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required`);
  return value;
}

async function ensureAppRole(ownerUrl: string, password: string): Promise<void> {
  const client = new pg.Client({ connectionString: ownerUrl });
  await client.connect();
  try {
    const exists = await client.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [APP_ROLE]);
    const secret = client.escapeLiteral(password);
    await client.query(
      exists.rowCount
        ? `ALTER ROLE ${APP_ROLE} WITH LOGIN PASSWORD ${secret}`
        : `CREATE ROLE ${APP_ROLE} LOGIN PASSWORD ${secret}`,
    );
    const database = await client.query<{ name: string }>('SELECT current_database() AS name');
    const name = client.escapeIdentifier(database.rows[0]?.name ?? '');
    await client.query(`GRANT CONNECT ON DATABASE ${name} TO ${APP_ROLE}`);
  } finally {
    await client.end();
  }
}

function migrate(ownerUrl: string): void {
  const apiDir = fileURLToPath(new URL('..', import.meta.url));
  execFileSync('node_modules/.bin/prisma', ['migrate', 'deploy'], {
    cwd: apiDir,
    stdio: 'inherit',
    env: { ...process.env, DATABASE_MIGRATION_URL: ownerUrl },
  });
}

function appUrl(ownerUrl: string, password: string): string {
  const url = new URL(ownerUrl);
  url.username = APP_ROLE;
  url.password = password;
  return url.toString();
}

async function start(): Promise<void> {
  const ownerUrl = required('DATABASE_MIGRATION_URL');
  const password = required('APP_DB_PASSWORD');
  await ensureAppRole(ownerUrl, password);
  migrate(ownerUrl);
  process.env.DATABASE_URL = appUrl(ownerUrl, password);
  await import('./server.js');
}

start().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
