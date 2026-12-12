import { randomUUID } from 'node:crypto';
import { contributionSchema, payoutSchema, tontineSchema } from '@cauri/contracts';
import { verifyAuditChain, type ChainedAuditEvent } from '@cauri/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fixedClock } from '../../src/lib/clock.js';
import { purgeExpiredIdempotencyRecords } from '../../src/modules/idempotency/idempotency.js';
import {
  activeTontine,
  at,
  contributionOf,
  expectBody,
  expectStatus,
  idempotencyKey,
  signIn,
  signUp,
  type ActiveRound,
  type TestUser,
} from '../factories.js';
import { createTestContext, type TestContext } from '../helpers.js';

const clock = fixedClock('2026-12-12T09:00:00Z');
let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext({ clock });
});

afterAll(async () => {
  await ctx.close();
});

const MOMO = { method: 'MTN_MOMO', reference: 'MP261212.0930.A12345' } as const;
const CASH = { method: 'CASH' } as const;

function declare(
  user: TestUser,
  contributionId: string,
  key: Record<string, string> = idempotencyKey(),
  body: object = MOMO,
) {
  return user.api.post(`/contributions/${contributionId}/declarations`, body, key);
}

function recordPayment(user: TestUser, contributionId: string, key = idempotencyKey()) {
  return user.api.post(`/contributions/${contributionId}/payments`, CASH, key);
}

function payout(user: TestUser, roundId: string, key = idempotencyKey()) {
  return user.api.post(`/rounds/${roundId}/payout`, MOMO, key);
}

async function declarationIdOf(user: TestUser, contributionId: string): Promise<string> {
  const contribution = expectBody(await declare(user, contributionId), 201, contributionSchema);
  return at(contribution.declarations, 0).id;
}

/** Organizer records cash for every contribution of the round. */
async function collectRound(organizer: TestUser, round: ActiveRound) {
  for (const contributionId of round.contributionOf.values()) {
    expectStatus(await recordPayment(organizer, contributionId), 201);
  }
}

async function auditActions(tontineId: string) {
  const events = await ctx.prisma.auditEvent.findMany({
    where: { tontineId },
    orderBy: { seq: 'asc' },
  });
  return events.map((e) => e.action);
}

describe('declaring a payment', () => {
  it('marks my contribution as declared, waiting for the organizer', async () => {
    const { members, rounds, tontine } = await activeTontine(ctx, 3);
    const member = at(members, 0);
    const contributionId = contributionOf(at(rounds, 0), member);

    const contribution = expectBody(await declare(member, contributionId), 201, contributionSchema);
    expect(contribution).toMatchObject({
      id: contributionId,
      roundNumber: 1,
      dueDate: '2027-01-05',
      amountDue: 10_000,
      status: 'DECLARED',
      displayStatus: 'DECLARED',
      confirmedAt: null,
    });
    expect(contribution.declarations).toEqual([
      expect.objectContaining({
        method: 'MTN_MOMO',
        reference: 'MP261212.0930.A12345',
        amount: 10_000,
        status: 'SUBMITTED',
        declaredLate: false,
        declaredBy: { userId: member.userId, displayName: member.displayName },
        reviewedBy: null,
      }),
    ]);
    expect((await auditActions(tontine.id)).at(-1)).toBe('CONTRIBUTION_DECLARED');
  });

  it("refuses to declare someone else's contribution", async () => {
    const { organizer, members, rounds } = await activeTontine(ctx, 2);
    const othersContribution = contributionOf(at(rounds, 0), organizer);
    expect(expectStatus(await declare(at(members, 0), othersContribution), 403)).toMatchObject({
      code: 'FORBIDDEN',
    });
  });

  it('hides contributions from non-members', async () => {
    const { organizer, rounds } = await activeTontine(ctx, 2);
    const stranger = await signUp(ctx);
    const response = await declare(stranger, contributionOf(at(rounds, 0), organizer));
    expect(expectStatus(response, 404)).toMatchObject({ code: 'NOT_FOUND' });
    expect((await declare(stranger, randomUUID())).statusCode).toBe(404);
  });

  it('cannot be declared twice', async () => {
    const { members, rounds } = await activeTontine(ctx, 2);
    const member = at(members, 0);
    const contributionId = contributionOf(at(rounds, 0), member);
    expectStatus(await declare(member, contributionId), 201);
    expect(expectStatus(await declare(member, contributionId), 409)).toMatchObject({
      code: 'CONTRIBUTION_ALREADY_DECLARED',
    });
  });

  it('can be made in advance for a later round', async () => {
    const { members, rounds } = await activeTontine(ctx, 2);
    const member = at(members, 0);
    const contribution = expectBody(
      await declare(member, contributionOf(at(rounds, 1), member)),
      201,
      contributionSchema,
    );
    expect(contribution).toMatchObject({ roundNumber: 2, status: 'DECLARED' });
  });
});

describe('idempotency', () => {
  it('requires a well-formed key', async () => {
    const { members, rounds } = await activeTontine(ctx, 2);
    const member = at(members, 0);
    const contributionId = contributionOf(at(rounds, 0), member);
    const missing = await member.api.post(`/contributions/${contributionId}/declarations`, MOMO);
    expect(expectStatus(missing, 400)).toMatchObject({ code: 'IDEMPOTENCY_KEY_REQUIRED' });
    const malformed = await declare(member, contributionId, { 'idempotency-key': 'short' });
    expect(expectStatus(malformed, 400)).toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it('replays the original response when a request is retried', async () => {
    const { members, rounds, tontine } = await activeTontine(ctx, 2);
    const member = at(members, 0);
    const contributionId = contributionOf(at(rounds, 0), member);
    const key = idempotencyKey();

    const first = await declare(member, contributionId, key);
    const retry = await declare(member, contributionId, key);
    expect(first.statusCode).toBe(201);
    expect(first.headers['idempotent-replayed']).toBeUndefined();
    expect(retry.statusCode).toBe(201);
    expect(retry.headers['idempotent-replayed']).toBe('true');
    expect(retry.json()).toEqual(first.json());

    expect(await ctx.prisma.paymentDeclaration.count({ where: { contributionId } })).toBe(1);
    const declared = (await auditActions(tontine.id)).filter((a) => a === 'CONTRIBUTION_DECLARED');
    expect(declared).toHaveLength(1);
  });

  it('refuses a key reused for a different request', async () => {
    const { members, rounds } = await activeTontine(ctx, 2);
    const member = at(members, 0);
    const key = idempotencyKey();
    expectStatus(await declare(member, contributionOf(at(rounds, 0), member), key), 201);
    const otherBody = await declare(member, contributionOf(at(rounds, 0), member), key, {
      method: 'MOOV_MONEY',
      reference: 'X',
    });
    expect(expectStatus(otherBody, 422)).toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' });
    const otherTarget = await declare(member, contributionOf(at(rounds, 1), member), key);
    expect(expectStatus(otherTarget, 422)).toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' });
  });

  it('scopes keys per user', async () => {
    const { organizer, members, rounds } = await activeTontine(ctx, 2);
    const key = idempotencyKey();
    expectStatus(await declare(organizer, contributionOf(at(rounds, 0), organizer), key), 201);
    const member = at(members, 0);
    expectStatus(await declare(member, contributionOf(at(rounds, 0), member), key), 201);
  });

  it('does not store failures: a fixed request can be retried with the same key', async () => {
    const { organizer, rounds } = await activeTontine(ctx, 2);
    const key = idempotencyKey();
    // The organizer has not received anything yet: the payout is refused.
    expectStatus(await payout(organizer, at(rounds, 0).id, key), 409);
    await collectRound(organizer, at(rounds, 0));
    expectStatus(await payout(organizer, at(rounds, 0).id, key), 201);
  });

  it('answers concurrent retries with a single write', async () => {
    const { members, rounds } = await activeTontine(ctx, 2);
    const member = at(members, 0);
    const contributionId = contributionOf(at(rounds, 0), member);
    const key = idempotencyKey();
    const responses = await Promise.all(
      Array.from({ length: 4 }, () => declare(member, contributionId, key)),
    );
    expect(responses.map((r) => r.statusCode)).toEqual([201, 201, 201, 201]);
    expect(new Set(responses.map((r) => r.body)).size).toBe(1);
    expect(await ctx.prisma.paymentDeclaration.count({ where: { contributionId } })).toBe(1);
  });

  it('lets only one of several distinct concurrent declarations through', async () => {
    const { members, rounds } = await activeTontine(ctx, 2);
    const member = at(members, 0);
    const contributionId = contributionOf(at(rounds, 0), member);
    const responses = await Promise.all(
      Array.from({ length: 4 }, () => declare(member, contributionId)),
    );
    expect(responses.map((r) => r.statusCode).sort()).toEqual([201, 409, 409, 409]);
    expect(await ctx.prisma.paymentDeclaration.count({ where: { contributionId } })).toBe(1);
  });

  it('purges expired records', async () => {
    const later = fixedClock('2026-12-14T09:00:00Z');
    const purged = await purgeExpiredIdempotencyRecords(ctx.prisma, later);
    expect(purged).toBeGreaterThan(0);
    expect(
      await ctx.prisma.idempotencyRecord.count({ where: { expiresAt: { lte: later.now() } } }),
    ).toBe(0);
  });
});

describe('reviewing a declaration', () => {
  it('confirms a declaration (organizer only, once)', async () => {
    const { organizer, members, rounds, tontine } = await activeTontine(ctx, 2);
    const member = at(members, 0);
    const declarationId = await declarationIdOf(member, contributionOf(at(rounds, 0), member));

    expect(
      expectStatus(await member.api.post(`/declarations/${declarationId}/confirm`), 403),
    ).toMatchObject({ code: 'FORBIDDEN' });

    const confirmed = expectBody(
      await organizer.api.post(`/declarations/${declarationId}/confirm`),
      200,
      contributionSchema,
    );
    expect(confirmed).toMatchObject({
      status: 'CONFIRMED',
      confirmedAt: '2026-12-12T09:00:00.000Z',
      declarations: [
        {
          status: 'CONFIRMED',
          reviewedBy: { userId: organizer.userId },
          reviewedAt: '2026-12-12T09:00:00.000Z',
        },
      ],
    });
    expect(
      expectStatus(await organizer.api.post(`/declarations/${declarationId}/confirm`), 409),
    ).toMatchObject({ code: 'DECLARATION_ALREADY_REVIEWED' });
    expect((await auditActions(tontine.id)).at(-1)).toBe('DECLARATION_CONFIRMED');
  });

  it('rejects with a reason, then lets the member declare again', async () => {
    const { organizer, members, rounds } = await activeTontine(ctx, 2);
    const member = at(members, 0);
    const contributionId = contributionOf(at(rounds, 0), member);
    const declarationId = await declarationIdOf(member, contributionId);

    const tooShort = await organizer.api.post(`/declarations/${declarationId}/reject`, {
      reason: ' x ',
    });
    expect(expectStatus(tooShort, 400)).toMatchObject({ code: 'VALIDATION_FAILED' });

    const rejected = expectBody(
      await organizer.api.post(`/declarations/${declarationId}/reject`, {
        reason: '  Rien reçu   sur le compte MoMo ',
      }),
      200,
      contributionSchema,
    );
    expect(rejected).toMatchObject({
      status: 'PENDING',
      declarations: [{ status: 'REJECTED', rejectionReason: 'Rien reçu sur le compte MoMo' }],
    });
    expect(
      expectStatus(await organizer.api.post(`/declarations/${declarationId}/confirm`), 409),
    ).toMatchObject({ code: 'DECLARATION_ALREADY_REVIEWED' });

    const again = expectBody(await declare(member, contributionId), 201, contributionSchema);
    expect(again.declarations.map((d) => d.status)).toEqual(['SUBMITTED', 'REJECTED']);
  });

  it('answers 404 for an unknown declaration', async () => {
    const user = await signUp(ctx);
    expect((await user.api.post(`/declarations/${randomUUID()}/confirm`)).statusCode).toBe(404);
  });
});

describe('recording a cash payment', () => {
  it('confirms the contribution at once', async () => {
    const { organizer, members, rounds, tontine } = await activeTontine(ctx, 2);
    const contributionId = contributionOf(at(rounds, 0), at(members, 0));
    const contribution = expectBody(
      await recordPayment(organizer, contributionId),
      201,
      contributionSchema,
    );
    expect(contribution).toMatchObject({
      status: 'CONFIRMED',
      declarations: [
        {
          method: 'CASH',
          reference: null,
          status: 'CONFIRMED',
          declaredBy: { userId: organizer.userId },
          reviewedBy: { userId: organizer.userId },
        },
      ],
    });
    expect((await auditActions(tontine.id)).at(-1)).toBe('PAYMENT_RECORDED');
    expect(expectStatus(await recordPayment(organizer, contributionId), 409)).toMatchObject({
      code: 'CONTRIBUTION_ALREADY_CONFIRMED',
    });
  });

  it('is reserved to the organizer', async () => {
    const { members, rounds } = await activeTontine(ctx, 2);
    const member = at(members, 0);
    const response = await recordPayment(member, contributionOf(at(rounds, 0), member));
    expect(expectStatus(response, 403)).toMatchObject({ code: 'FORBIDDEN' });
  });

  it('must not bypass a declaration waiting for review', async () => {
    const { organizer, members, rounds } = await activeTontine(ctx, 2);
    const member = at(members, 0);
    const contributionId = contributionOf(at(rounds, 0), member);
    expectStatus(await declare(member, contributionId), 201);
    expect(expectStatus(await recordPayment(organizer, contributionId), 409)).toMatchObject({
      code: 'CONTRIBUTION_ALREADY_DECLARED',
    });
  });
});

describe('payouts', () => {
  it('requires every contribution of the round to be confirmed', async () => {
    const { organizer, members, rounds } = await activeTontine(ctx, 3);
    const round = at(rounds, 0);
    expectStatus(await recordPayment(organizer, contributionOf(round, organizer)), 201);
    const member = at(members, 0);
    expectStatus(await declare(member, contributionOf(round, member)), 201);
    expect(expectStatus(await payout(organizer, round.id), 409)).toMatchObject({
      code: 'ROUND_NOT_FULLY_CONFIRMED',
      details: { roundNumber: 1, unconfirmed: 2 },
    });
  });

  it('follows the round order', async () => {
    const { organizer, rounds } = await activeTontine(ctx, 2);
    await collectRound(organizer, at(rounds, 1));
    expect(expectStatus(await payout(organizer, at(rounds, 1).id), 409)).toMatchObject({
      code: 'PREVIOUS_ROUND_NOT_PAID_OUT',
    });
  });

  it('is reserved to the organizer and recorded once', async () => {
    const { organizer, members, rounds } = await activeTontine(ctx, 2);
    const round = at(rounds, 0);
    await collectRound(organizer, round);
    expect(expectStatus(await payout(at(members, 0), round.id), 403)).toMatchObject({
      code: 'FORBIDDEN',
    });
    const paid = expectBody(await payout(organizer, round.id), 201, payoutSchema);
    expect(paid).toMatchObject({
      roundNumber: 1,
      amount: 20_000,
      method: 'MTN_MOMO',
      confirmedBy: { userId: organizer.userId },
    });
    expect(expectStatus(await payout(organizer, round.id), 409)).toMatchObject({
      code: 'PAYOUT_ALREADY_RECORDED',
    });
  });

  it('pays a concurrent double click only once', async () => {
    const { organizer, rounds } = await activeTontine(ctx, 2);
    const round = at(rounds, 0);
    await collectRound(organizer, round);
    const responses = await Promise.all([payout(organizer, round.id), payout(organizer, round.id)]);
    expect(responses.map((r) => r.statusCode).sort()).toEqual([201, 409]);
    expect(await ctx.prisma.payout.count({ where: { roundId: round.id } })).toBe(1);
  });

  it('answers 404 for an unknown round', async () => {
    const user = await signUp(ctx);
    expect((await payout(user, randomUUID())).statusCode).toBe(404);
  });
});

describe('a complete tontine', () => {
  it('completes after the last payout, with an intact audit chain', async () => {
    const { organizer, members, rounds, tontine } = await activeTontine(ctx, 3);
    const lastKey = idempotencyKey();
    for (const round of rounds) {
      // Members declare, the organizer confirms.
      for (const member of members) {
        const declarationId = await declarationIdOf(member, contributionOf(round, member));
        expectStatus(await organizer.api.post(`/declarations/${declarationId}/confirm`), 200);
      }
      expectStatus(await recordPayment(organizer, contributionOf(round, organizer)), 201);
      const key = round.number === rounds.length ? lastKey : idempotencyKey();
      expect(expectBody(await payout(organizer, round.id, key), 201, payoutSchema).amount).toBe(
        30_000,
      );
    }

    const done = expectBody(await organizer.api.get(`/tontines/${tontine.id}`), 200, tontineSchema);
    expect(done).toMatchObject({ status: 'COMPLETED', completedAt: '2026-12-12T09:00:00.000Z' });
    const actions = await auditActions(tontine.id);
    expect(actions.slice(-2)).toEqual(['PAYOUT_RECORDED', 'TONTINE_COMPLETED']);
    expect(actions.filter((a) => a === 'PAYOUT_RECORDED')).toHaveLength(3);

    // A retry of the last payout, after completion, still gets its response.
    const retry = await payout(organizer, at(rounds, 2).id, lastKey);
    expect(retry.statusCode).toBe(201);
    expect(retry.headers['idempotent-replayed']).toBe('true');
    // Any new write is refused.
    expect(expectStatus(await payout(organizer, at(rounds, 2).id), 409)).toMatchObject({
      code: 'TONTINE_NOT_ACTIVE',
    });

    const events: ChainedAuditEvent[] = (
      await ctx.prisma.auditEvent.findMany({
        where: { tontineId: tontine.id },
        orderBy: { seq: 'asc' },
      })
    ).map((e) => ({
      tontineId: e.tontineId,
      seq: e.seq,
      actorId: e.actorId,
      action: e.action,
      entityType: e.entityType,
      entityId: e.entityId,
      data: e.data,
      occurredAt: e.occurredAt.toISOString(),
      prevHash: e.prevHash,
      hash: e.hash,
    }));
    expect(verifyAuditChain(events)).toEqual({ valid: true, eventCount: events.length });
  });
});

describe('lateness', () => {
  // Own clock and app: moving time forward expires access tokens.
  const lateClock = fixedClock('2026-12-12T09:00:00Z');
  let lateCtx: TestContext;

  beforeAll(async () => {
    lateCtx = await createTestContext({ clock: lateClock });
  });

  afterAll(async () => {
    await lateCtx.close();
  });

  it('flags a declaration made after the grace period, and shows pending ones as late', async () => {
    const setup = await activeTontine(lateCtx, 2, { startDate: '2026-12-14', gracePeriodDays: 2 });
    const round = at(setup.rounds, 0);

    // Due on the 14th, 2 days of grace: still on time on the 16th.
    lateClock.set('2026-12-16T20:00:00Z');
    const organizer = await signIn(lateCtx, setup.organizer);
    const onTime = expectBody(
      await declare(organizer, contributionOf(round, organizer)),
      201,
      contributionSchema,
    );
    expect(at(onTime.declarations, 0).declaredLate).toBe(false);

    lateClock.set('2026-12-17T08:00:00Z');
    const member = await signIn(lateCtx, at(setup.members, 0));
    const memberContribution = contributionOf(round, member);
    const late = expectBody(await declare(member, memberContribution), 201, contributionSchema);
    expect(at(late.declarations, 0).declaredLate).toBe(true);

    const reviewer = await signIn(lateCtx, setup.organizer);
    const rejected = expectBody(
      await reviewer.api.post(`/declarations/${at(late.declarations, 0).id}/reject`, {
        reason: 'Montant non reçu',
      }),
      200,
      contributionSchema,
    );
    expect(rejected).toMatchObject({ status: 'PENDING', displayStatus: 'LATE' });
  });
});
