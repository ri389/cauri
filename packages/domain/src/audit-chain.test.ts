import { describe, expect, it } from 'vitest';
import {
  AUDIT_GENESIS_HASH,
  chainAuditEvent,
  computeAuditHash,
  verifyAuditChain,
  type AuditEventContent,
  type ChainedAuditEvent,
} from './audit-chain.js';

const base: Omit<AuditEventContent, 'seq' | 'action' | 'entityId' | 'data'> = {
  tontineId: 't-1',
  actorId: 'u-1',
  entityType: 'Contribution',
  occurredAt: '2026-12-12T10:00:00.000Z',
};

function buildChain(length: number): ChainedAuditEvent[] {
  const events: ChainedAuditEvent[] = [];
  for (let index = 0; index < length; index++) {
    events.push(
      chainAuditEvent(events.at(-1) ?? null, {
        ...base,
        action: 'CONTRIBUTION_DECLARED',
        entityId: `c-${index}`,
        data: { amount: 10_000, method: 'MTN_MOMO', reference: null },
      }),
    );
  }
  return events;
}

describe('audit hash chain', () => {
  it('starts from the genesis hash with seq 1', () => {
    const [first] = buildChain(1);
    expect(first?.seq).toBe(1);
    expect(first?.prevHash).toBe(AUDIT_GENESIS_HASH);
    expect(first?.hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('links each event to the previous one', () => {
    const events = buildChain(3);
    expect(events[1]?.prevHash).toBe(events[0]?.hash);
    expect(events[2]?.prevHash).toBe(events[1]?.hash);
    expect(events.map((e) => e.seq)).toEqual([1, 2, 3]);
  });

  it('does not depend on the key order of the data payload', () => {
    const event = buildChain(1)[0] as ChainedAuditEvent;
    const reordered = { ...event, data: { reference: null, method: 'MTN_MOMO', amount: 10_000 } };
    expect(computeAuditHash(event.prevHash, reordered)).toBe(event.hash);
  });

  it('verifies an intact chain (and an empty one)', () => {
    expect(verifyAuditChain(buildChain(5))).toEqual({ valid: true, eventCount: 5 });
    expect(verifyAuditChain([])).toEqual({ valid: true, eventCount: 0 });
  });

  it('detects a modified event', () => {
    const events = buildChain(4);
    events[1] = { ...(events[1] as ChainedAuditEvent), data: { amount: 1 } };
    expect(verifyAuditChain(events)).toMatchObject({
      valid: false,
      brokenAtSeq: 2,
      reason: 'HASH_MISMATCH',
    });
  });

  it('detects a deleted event', () => {
    const events = buildChain(4);
    events.splice(1, 1);
    expect(verifyAuditChain(events)).toMatchObject({
      valid: false,
      brokenAtSeq: 3,
      reason: 'SEQUENCE_GAP',
    });
  });

  it('detects a rewritten history even with renumbered, rehashed events', () => {
    const events = buildChain(3);
    const forged = { ...(events[2] as ChainedAuditEvent), prevHash: AUDIT_GENESIS_HASH };
    forged.hash = computeAuditHash(forged.prevHash, forged);
    events[2] = forged;
    expect(verifyAuditChain(events)).toMatchObject({
      valid: false,
      brokenAtSeq: 3,
      reason: 'PREV_HASH_MISMATCH',
    });
  });
});
