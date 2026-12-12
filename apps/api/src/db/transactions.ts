import type { Actor } from '@cauri/domain';
import type { PrismaClient } from './prisma.js';
import type { Prisma } from '../generated/prisma/client.js';
import { notFound } from '../lib/api-error.js';

export type Tx = Prisma.TransactionClient;

/**
 * Runs `fn` in a transaction holding a row lock on the tontine
 * (`SELECT … FOR UPDATE`). Every write that touches a tontine, and every audit
 * event of its hash chain, goes through here: concurrent requests on the same
 * tontine are serialized, so the chain cannot fork and a status cannot change
 * under our feet.
 */
export async function withTontineLock<T>(
  prisma: PrismaClient,
  tontineId: string,
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(
    async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM tontines WHERE id = ${tontineId}::uuid FOR UPDATE`;
      if (locked.length === 0) throw notFound('Tontine');
      return fn(tx);
    },
    { timeout: 15_000, maxWait: 10_000 },
  );
}

/**
 * The caller as an active member of the tontine, or null. Non-members get a
 * 404 from the callers (never a 403), so the existence of a tontine is not
 * revealed to strangers.
 */
export async function findActor(tx: Tx, tontineId: string, userId: string): Promise<Actor | null> {
  const membership = await tx.membership.findUnique({
    where: { tontineId_userId: { tontineId, userId } },
    select: { id: true, role: true, status: true },
  });
  if (membership?.status !== 'ACTIVE') return null;
  return { membershipId: membership.id, role: membership.role };
}

export async function requireActor(tx: Tx, tontineId: string, userId: string): Promise<Actor> {
  const actor = await findActor(tx, tontineId, userId);
  if (!actor) throw notFound('Tontine');
  return actor;
}
