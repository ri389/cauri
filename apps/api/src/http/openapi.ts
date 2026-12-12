import fastifySwagger from '@fastify/swagger';
import scalarApiReference from '@scalar/fastify-api-reference';
import type { FastifyInstance } from 'fastify';
import { jsonSchemaTransform, jsonSchemaTransformObject } from 'fastify-type-provider-zod';

export const OPENAPI_PATH = '/api/v1/openapi.json';
export const DOCS_PATH = '/docs';

/**
 * The OpenAPI document is generated from the Zod schemas of the routes
 * (packages/contracts): the documentation cannot drift from the validation.
 */
export async function registerOpenApi(app: FastifyInstance): Promise<void> {
  await app.register(fastifySwagger, {
    openapi: {
      openapi: '3.1.0',
      info: {
        title: 'Cauri API',
        version: '1.0.0',
        description: [
          'Transparent management of tontines (rotating savings groups).',
          '',
          '- Amounts are whole FCFA (integers).',
          '- Dates are `YYYY-MM-DD` calendar dates in Benin time; instants are ISO-8601 UTC.',
          '- Errors follow a single format (`Problem`); switch on its `code`.',
          '- Payment writes require an `Idempotency-Key` header.',
        ].join('\n'),
      },
      components: {
        securitySchemes: {
          bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
        },
      },
      tags: [
        { name: 'Health', description: 'Liveness and readiness probes' },
        { name: 'Auth', description: 'Accounts and sessions' },
        { name: 'Tontines', description: 'Tontines, members and invitations' },
        { name: 'Payments', description: 'Payment declarations, confirmations and payouts' },
        { name: 'Rounds', description: 'Rounds and contributions' },
        { name: 'Dashboard', description: 'Aggregated screens, one request each' },
        { name: 'Audit', description: 'Tamper-evident audit log' },
      ],
    },
    transform: jsonSchemaTransform,
    transformObject: jsonSchemaTransformObject,
  });

  app.get(OPENAPI_PATH, { schema: { hide: true } }, () => app.swagger());

  await app.register(scalarApiReference, {
    routePrefix: DOCS_PATH,
    configuration: { title: 'Cauri API', url: OPENAPI_PATH },
  });
}
