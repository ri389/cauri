import { chainAuditEvent, type AuditAction, type JsonValue } from '@cauri/domain';
import type { Tx } from '../../db/transactions.js';
import type { Clock } from '../../lib/clock.js';

export interface AuditEntry {
  tontineId: string;
  actorId: string | null;
  action: AuditAction;
  entityType: string;
  entityId: string;
  data: JsonValue;
  requestId?: string | undefined;
}

/**
 * Appends an event to the tontine's hash chain. Must run inside
 * {@link withTontineLock}: the lock guarantees that the previous event read
 * here is still the last one when the new one is inserted.
 */
export async function appendAuditEvent(tx: Tx, clock: Clock, entry: AuditEntry): Promise<void> {
  const previous = await tx.auditEvent.findFirst({
    where: { tontineId: entry.tontineId },
    orderBy: { seq: 'desc' },
    select: { seq: true, hash: true },
  });
  // Millisecond precision, exactly what timestamptz(3) stores: the hash stays verifiable.
  const occurredAt = clock.now().toISOString();
  const event = chainAuditEvent(previous, {
    tontineId: entry.tontineId,
    actorId: entry.actorId,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    data: entry.data,
    occurredAt,
  });
  await tx.auditEvent.create({
    data: {
      tontineId: event.tontineId,
      seq: event.seq,
      actorId: event.actorId,
      action: event.action,
      entityType: event.entityType,
      entityId: event.entityId,
      data: event.data as object,
      requestId: entry.requestId ?? null,
      occurredAt: new Date(occurredAt),
      prevHash: event.prevHash,
      hash: event.hash,
    },
  });
}
