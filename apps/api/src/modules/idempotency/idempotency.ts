import { canonicalJson, sha256Hex, type JsonValue } from '@cauri/domain';
import type { Prisma } from '../../generated/prisma/client.js';
import type { Tx } from '../../db/transactions.js';
import { ApiError } from '../../lib/api-error.js';
import type { Clock } from '../../lib/clock.js';

/** How long a key protects against a retry. Records are purged after that. */
export const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

export interface IdempotentRequest {
  userId: string;
  key: string;
  /** Route pattern, e.g. "POST /contributions/:contributionId/declarations". */
  endpoint: string;
  /** Validated params and body: what makes two requests "the same". */
  payload: JsonValue;
}

export interface IdempotentResult<T> {
  status: number;
  body: T;
  /** True when the stored response of an earlier request is returned. */
  replayed: boolean;
}

/**
 * Runs `execute` at most once per (user, key).
 *
 * Must be called inside the transaction that performs the write, after the
 * tontine lock is taken: the response is stored in the same transaction as
 * the business change, so either both are committed or neither is, and a
 * concurrent retry waits on the lock, then finds the stored response.
 *
 * Errors are not stored: a request that failed (e.g. a business-rule
 * violation) left nothing behind and can be retried with the same key.
 */
export async function runIdempotent<T extends JsonValue>(
  tx: Tx,
  clock: Clock,
  request: IdempotentRequest,
  execute: () => Promise<{ status: number; body: T }>,
): Promise<IdempotentResult<T>> {
  const now = clock.now();
  const requestHash = sha256Hex(
    canonicalJson({ endpoint: request.endpoint, payload: request.payload }),
  );
  const where = { userId_key: { userId: request.userId, key: request.key } };
  const existing = await tx.idempotencyRecord.findUnique({ where });

  if (existing && existing.expiresAt > now) {
    if (existing.endpoint !== request.endpoint || existing.requestHash !== requestHash) {
      throw new ApiError(
        422,
        'IDEMPOTENCY_KEY_REUSED',
        'This idempotency key was already used for a different request',
      );
    }
    return {
      status: existing.responseStatus,
      body: existing.responseBody as T,
      replayed: true,
    };
  }
  if (existing) await tx.idempotencyRecord.delete({ where });

  const result = await execute();
  await tx.idempotencyRecord.create({
    data: {
      userId: request.userId,
      key: request.key,
      endpoint: request.endpoint,
      requestHash,
      responseStatus: result.status,
      responseBody: result.body as Prisma.InputJsonValue,
      createdAt: now,
      expiresAt: new Date(now.getTime() + IDEMPOTENCY_TTL_MS),
    },
  });
  return { ...result, replayed: false };
}

/** Deletes expired records. Returns how many were removed. */
export async function purgeExpiredIdempotencyRecords(tx: Tx, clock: Clock): Promise<number> {
  const { count } = await tx.idempotencyRecord.deleteMany({
    where: { expiresAt: { lte: clock.now() } },
  });
  return count;
}
