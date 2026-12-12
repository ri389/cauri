import { buildApp } from './app.js';
import { parseEnv } from './config/env.js';
import { createPrismaClient } from './db/prisma.js';

/** Process entry point: validate config, connect, listen, shut down gracefully. */
async function main(): Promise<void> {
  const env = parseEnv(process.env);
  const prisma = createPrismaClient(env.DATABASE_URL);
  const app = await buildApp({ env, prisma });

  const shutdown = async (signal: string) => {
    app.log.info({ signal }, 'shutting down');
    try {
      await app.close();
      await prisma.$disconnect();
      process.exit(0);
    } catch (error) {
      app.log.error({ err: error }, 'error during shutdown');
      process.exit(1);
    }
  };
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
  process.once('SIGINT', () => void shutdown('SIGINT'));

  await app.listen({ host: env.API_HOST, port: env.API_PORT });
}

main().catch((error: unknown) => {
  // The logger may not exist yet (e.g. invalid environment): print plainly.
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
