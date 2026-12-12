import { IDEMPOTENCY_KEY_HEADER, idempotencyKeySchema } from '@cauri/contracts';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { ApiError } from '../lib/api-error.js';
import type { IdempotentResult } from '../modules/idempotency/idempotency.js';

/** Response header set when a stored response is replayed. */
export const IDEMPOTENT_REPLAYED_HEADER = 'idempotent-replayed';

/** Route `headers` schema: documents the header and validates its format. */
export const idempotencyHeaders = z.object({ [IDEMPOTENCY_KEY_HEADER]: idempotencyKeySchema });

/**
 * onRequest hook: a missing key gets its own error code (clients must
 * generate one per user action), before generic schema validation runs.
 */
export async function requireIdempotencyKey(request: FastifyRequest): Promise<void> {
  if (request.headers[IDEMPOTENCY_KEY_HEADER] === undefined) {
    throw new ApiError(
      400,
      'IDEMPOTENCY_KEY_REQUIRED',
      `The ${IDEMPOTENCY_KEY_HEADER} header is required for this request`,
    );
  }
  await Promise.resolve();
}

export function idempotencyKeyOf(request: FastifyRequest): string {
  return idempotencyKeySchema.parse(request.headers[IDEMPOTENCY_KEY_HEADER]);
}

export function sendIdempotent<T>(reply: FastifyReply, result: IdempotentResult<T>) {
  if (result.replayed) void reply.header(IDEMPOTENT_REPLAYED_HEADER, 'true');
  return reply.status(result.status).send(result.body);
}
