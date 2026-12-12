import { problemSchema } from '@cauri/contracts';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { problem } from '../http/error-handler.js';
import type { AppContext } from '../app.js';

const healthSchema = z.object({ status: z.literal('ok') }).meta({ id: 'Health' });

export const healthRoutes: FastifyPluginCallbackZod<AppContext> = (app, { prisma }, done) => {
  app.get(
    '/health',
    {
      schema: {
        tags: ['Health'],
        summary: 'Liveness probe (the process is up)',
        response: { 200: healthSchema },
      },
    },
    () => ({ status: 'ok' as const }),
  );

  app.get(
    '/ready',
    {
      schema: {
        tags: ['Health'],
        summary: 'Readiness probe (the database answers)',
        response: { 200: healthSchema, 503: problemSchema },
      },
    },
    async (request, reply) => {
      try {
        await prisma.$queryRaw`SELECT 1`;
        return { status: 'ok' as const };
      } catch (error) {
        request.log.error({ err: error }, 'database is not reachable');
        return reply
          .status(503)
          .type('application/problem+json')
          .send(problem(request, 503, 'INTERNAL_ERROR', 'Database unavailable'));
      }
    },
  );
  done();
};
