import { canonicalJson, sha256Hex, type JsonValue } from './canonical-json.js';

/**
 * Tamper-evident audit log. Each tontine has its own hash chain:
 * `hash = SHA-256(prevHash + "|" + canonicalJson(event))`. Changing, removing
 * or reordering any past event breaks every hash after it.
 */
export const AUDIT_GENESIS_HASH = '0'.repeat(64);

export const AUDIT_ACTIONS = [
  'TONTINE_CREATED',
  'TONTINE_UPDATED',
  'TONTINE_CANCELLED',
  'INVITATION_CREATED',
  'INVITATION_REVOKED',
  'MEMBER_JOINED',
  'MEMBER_LEFT',
  'MEMBER_REMOVED',
  'MEMBERS_LOCKED',
  'MEMBERS_UNLOCKED',
  'PAYOUT_ORDER_SET',
  'DRAW_COMMITTED',
  'DRAW_REVEALED',
  'TONTINE_STARTED',
  'CONTRIBUTION_DECLARED',
  'DECLARATION_CONFIRMED',
  'DECLARATION_REJECTED',
  'PAYMENT_RECORDED',
  'PAYOUT_RECORDED',
  'TONTINE_COMPLETED',
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export interface AuditEventContent {
  tontineId: string;
  /** 1-based position in the tontine's chain. */
  seq: number;
  actorId: string | null;
  action: AuditAction;
  entityType: string;
  entityId: string;
  data: JsonValue;
  /** ISO-8601 instant with millisecond precision. */
  occurredAt: string;
}

export interface ChainedAuditEvent extends AuditEventContent {
  prevHash: string;
  hash: string;
}

export function computeAuditHash(prevHash: string, event: AuditEventContent): string {
  const content: JsonValue = {
    tontineId: event.tontineId,
    seq: event.seq,
    actorId: event.actorId,
    action: event.action,
    entityType: event.entityType,
    entityId: event.entityId,
    data: event.data,
    occurredAt: event.occurredAt,
  };
  return sha256Hex(`${prevHash}|${canonicalJson(content)}`);
}

/** Builds the next link of a chain from the previous event (or genesis). */
export function chainAuditEvent(
  previous: Pick<ChainedAuditEvent, 'hash' | 'seq'> | null,
  content: Omit<AuditEventContent, 'seq'>,
): ChainedAuditEvent {
  const prevHash = previous?.hash ?? AUDIT_GENESIS_HASH;
  const event: AuditEventContent = { ...content, seq: (previous?.seq ?? 0) + 1 };
  return { ...event, prevHash, hash: computeAuditHash(prevHash, event) };
}

export type AuditChainVerification =
  | { valid: true; eventCount: number }
  | {
      valid: false;
      eventCount: number;
      brokenAtSeq: number;
      reason: 'SEQUENCE_GAP' | 'PREV_HASH_MISMATCH' | 'HASH_MISMATCH';
    };

/** Verifies a whole chain, ordered by `seq`, starting at the genesis hash. */
export function verifyAuditChain(events: readonly ChainedAuditEvent[]): AuditChainVerification {
  let expectedPrevHash = AUDIT_GENESIS_HASH;
  let expectedSeq = 1;
  for (const event of events) {
    const failure = (reason: 'SEQUENCE_GAP' | 'PREV_HASH_MISMATCH' | 'HASH_MISMATCH') =>
      ({ valid: false, eventCount: events.length, brokenAtSeq: event.seq, reason }) as const;
    if (event.seq !== expectedSeq) return failure('SEQUENCE_GAP');
    if (event.prevHash !== expectedPrevHash) return failure('PREV_HASH_MISMATCH');
    if (computeAuditHash(event.prevHash, event) !== event.hash) return failure('HASH_MISMATCH');
    expectedPrevHash = event.hash;
    expectedSeq++;
  }
  return { valid: true, eventCount: events.length };
}
