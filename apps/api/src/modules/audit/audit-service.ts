import type {
  AuditChainVerificationDto,
  AuditEventDto,
  AuditEventPage,
  PaginationQuery,
} from '@cauri/contracts';
import { assertCan, verifyAuditChain, type ChainedAuditEvent } from '@cauri/domain';
import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';
import { requireActor } from '../../db/transactions.js';
import { ApiError } from '../../lib/api-error.js';
import type { Clock } from '../../lib/clock.js';

const auditInclude = {
  actor: { select: { id: true, displayName: true } },
} satisfies Prisma.AuditEventInclude;

type AuditRow = Prisma.AuditEventGetPayload<{ include: typeof auditInclude }>;

/** Rebuilds exactly what was hashed when the event was appended. */
export function toChainedEvent(row: Omit<AuditRow, 'actor'>): ChainedAuditEvent {
  return {
    tontineId: row.tontineId,
    seq: row.seq,
    actorId: row.actorId,
    action: row.action,
    entityType: row.entityType,
    entityId: row.entityId,
    data: row.data,
    occurredAt: row.occurredAt.toISOString(),
    prevHash: row.prevHash,
    hash: row.hash,
  };
}

function toAuditEventDto(row: AuditRow): AuditEventDto {
  return {
    seq: row.seq,
    action: row.action,
    actor: row.actor ? { userId: row.actor.id, displayName: row.actor.displayName } : null,
    entityType: row.entityType,
    entityId: row.entityId,
    data: row.data,
    occurredAt: row.occurredAt.toISOString(),
    prevHash: row.prevHash,
    hash: row.hash,
  };
}

/** The cursor is the `seq` of the last event of the previous page. */
function parseCursor(cursor: string | undefined): number | undefined {
  if (cursor === undefined) return undefined;
  const seq = Number(cursor);
  if (!Number.isInteger(seq) || seq < 1) {
    throw new ApiError(400, 'VALIDATION_FAILED', 'Invalid cursor');
  }
  return seq;
}

/** Every member can read the log and check that nobody rewrote it. */
export class AuditService {
  constructor(private readonly deps: { prisma: PrismaClient; clock: Clock }) {}

  /** Most recent first. */
  async listEvents(
    userId: string,
    tontineId: string,
    query: PaginationQuery,
  ): Promise<AuditEventPage> {
    const { prisma } = this.deps;
    assertCan(await requireActor(prisma, tontineId, userId), 'audit.view');
    const before = parseCursor(query.cursor);
    const rows = await prisma.auditEvent.findMany({
      where: { tontineId, ...(before === undefined ? {} : { seq: { lt: before } }) },
      include: auditInclude,
      orderBy: { seq: 'desc' },
      take: query.limit + 1,
    });
    const page = rows.slice(0, query.limit);
    const last = page.at(-1);
    return {
      items: page.map(toAuditEventDto),
      nextCursor: rows.length > query.limit && last ? String(last.seq) : null,
    };
  }

  /** Recomputes every hash of the chain, from the genesis. */
  async verifyChain(userId: string, tontineId: string): Promise<AuditChainVerificationDto> {
    const { prisma, clock } = this.deps;
    assertCan(await requireActor(prisma, tontineId, userId), 'audit.view');
    const rows = await prisma.auditEvent.findMany({
      where: { tontineId },
      orderBy: { seq: 'asc' },
    });
    const result = verifyAuditChain(rows.map(toChainedEvent));
    return {
      tontineId,
      valid: result.valid,
      eventCount: result.eventCount,
      brokenAtSeq: result.valid ? null : result.brokenAtSeq,
      reason: result.valid ? null : result.reason,
      verifiedAt: clock.now().toISOString(),
    };
  }
}
