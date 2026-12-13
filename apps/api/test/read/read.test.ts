import {
  auditChainVerificationSchema,
  auditEventPageSchema,
  contributionSchema,
  memberListSchema,
  myDashboardSchema,
  pendingDeclarationListSchema,
  roundDetailSchema,
  roundListSchema,
  tontineDashboardSchema,
} from '@cauri/contracts';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fixedClock } from '../../src/lib/clock.js';
import { testDatabaseUrls } from '../database-urls.js';
import {
  activeTontine,
  at,
  contributionOf,
  createTontine,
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

const MOMO = { method: 'MTN_MOMO', reference: null };

function declare(user: TestUser, contributionId: string) {
  return user.api.post(`/contributions/${contributionId}/declarations`, MOMO, idempotencyKey());
}

function recordCash(organizer: TestUser, contributionId: string) {
  return organizer.api.post(
    `/contributions/${contributionId}/payments`,
    { method: 'CASH' },
    idempotencyKey(),
  );
}

async function collectAndPay(organizer: TestUser, round: ActiveRound) {
  for (const contributionId of round.contributionOf.values()) {
    expectStatus(await recordCash(organizer, contributionId), 201);
  }
  expectStatus(await organizer.api.post(`/rounds/${round.id}/payout`, MOMO, idempotencyKey()), 201);
}

/** Round 1: organizer paid cash, member 1 declared, member 2 did nothing. */
async function tontineInProgress() {
  const setup = await activeTontine(ctx, 3);
  const round = at(setup.rounds, 0);
  const [first, second] = [at(setup.members, 0), at(setup.members, 1)];
  expectStatus(await recordCash(setup.organizer, contributionOf(round, setup.organizer)), 201);
  expectStatus(await declare(first, contributionOf(round, first)), 201);
  return { ...setup, round, first, second };
}

describe('rounds', () => {
  it('lists every round with its progress', async () => {
    const { first, tontine } = await tontineInProgress();
    const list = expectBody(
      await first.api.get(`/tontines/${tontine.id}/rounds`),
      200,
      roundListSchema,
    );
    expect(list.items.map((r) => [r.number, r.dueDate, r.urgency])).toEqual([
      [1, '2027-01-05', 'UPCOMING'],
      [2, '2027-02-05', 'UPCOMING'],
      [3, '2027-03-05', 'UPCOMING'],
    ]);
    expect(at(list.items, 0)).toMatchObject({
      expectedPot: 30_000,
      collectedAmount: 10_000,
      declaredAmount: 10_000,
      counts: { CONFIRMED: 1, DECLARED: 1, PENDING: 1, LATE: 0 },
      fullyConfirmed: false,
      paidOut: false,
    });
  });

  it('details a round: every contribution in payout order, then its payout', async () => {
    const { organizer, second, round, tontine } = await tontineInProgress();
    const members = memberListSchema.parse(
      expectStatus(await organizer.api.get(`/tontines/${tontine.id}/members`), 200),
    );
    const detail = expectBody(await second.api.get(`/rounds/${round.id}`), 200, roundDetailSchema);
    expect(detail.contributions.map((c) => c.membershipId)).toEqual(
      members.items.map((m) => m.membershipId),
    );
    expect(detail.contributions.map((c) => c.status).sort()).toEqual([
      'CONFIRMED',
      'DECLARED',
      'PENDING',
    ]);
    expect(detail.payout).toBeNull();
    expect(detail.beneficiary.membershipId).toBe(round.beneficiaryId);

    expectStatus(await recordCash(organizer, contributionOf(round, second)), 201);
    const declared = detail.contributions.find((c) => c.status === 'DECLARED');
    const declarationId = at(declared?.declarations ?? [], 0).id;
    expectBody(
      await organizer.api.post(`/declarations/${declarationId}/confirm`),
      200,
      contributionSchema,
    );
    expectStatus(
      await organizer.api.post(`/rounds/${round.id}/payout`, MOMO, idempotencyKey()),
      201,
    );
    const paid = expectBody(await second.api.get(`/rounds/${round.id}`), 200, roundDetailSchema);
    expect(paid).toMatchObject({
      paidOut: true,
      fullyConfirmed: true,
      urgency: 'DONE',
      collectedAmount: 30_000,
      payout: { roundNumber: 1, amount: 30_000 },
    });
  });

  it('hides rounds from non-members', async () => {
    const { round, tontine } = await tontineInProgress();
    const stranger = await signUp(ctx);
    expect((await stranger.api.get(`/rounds/${round.id}`)).statusCode).toBe(404);
    expect((await stranger.api.get(`/tontines/${tontine.id}/rounds`)).statusCode).toBe(404);
  });

  it('answers 404 for an unknown round', async () => {
    const user = await signUp(ctx);
    expect((await user.api.get('/rounds/0190c7a1-0000-7000-8000-000000000000')).statusCode).toBe(
      404,
    );
  });
});

describe('tontine dashboard', () => {
  it('is mostly empty before the start', async () => {
    const organizer = await signUp(ctx);
    const tontine = await createTontine(organizer);
    const dashboard = expectBody(
      await organizer.api.get(`/tontines/${tontine.id}/dashboard`),
      200,
      tontineDashboardSchema,
    );
    expect(dashboard).toMatchObject({
      tontine: { id: tontine.id, status: 'DRAFT' },
      currentRound: null,
      nextBeneficiary: null,
      totals: { collected: 0, expected: 0, roundsPaidOut: 0, roundsTotal: 0 },
      myStanding: null,
      pendingReviewCount: 0,
    });
  });

  it('shows the current round, totals and my standing', async () => {
    const { organizer, first, round, tontine } = await tontineInProgress();
    const forOrganizer = expectBody(
      await organizer.api.get(`/tontines/${tontine.id}/dashboard`),
      200,
      tontineDashboardSchema,
    );
    expect(forOrganizer).toMatchObject({
      currentRound: { id: round.id, number: 1, collectedAmount: 10_000 },
      nextBeneficiary: { membershipId: round.beneficiaryId },
      totals: {
        collected: 10_000,
        expected: 90_000,
        roundsPaidOut: 0,
        roundsTotal: 3,
        lateContributionCount: 0,
        lateAmount: 0,
      },
      myStanding: { confirmedCount: 1, confirmedAmount: 10_000, upToDate: true },
      pendingReviewCount: 1,
    });
    expect(forOrganizer.currentRound?.contributions).toHaveLength(3);

    const forMember = expectBody(
      await first.api.get(`/tontines/${tontine.id}/dashboard`),
      200,
      tontineDashboardSchema,
    );
    expect(forMember).toMatchObject({
      myStanding: { declaredCount: 1, confirmedCount: 0 },
      pendingReviewCount: 0,
    });
  });

  it('moves to the next round after a payout, and has none once completed', async () => {
    const { organizer, rounds, tontine } = await activeTontine(ctx, 2);
    await collectAndPay(organizer, at(rounds, 0));
    const next = expectBody(
      await organizer.api.get(`/tontines/${tontine.id}/dashboard`),
      200,
      tontineDashboardSchema,
    );
    expect(next.currentRound?.number).toBe(2);
    expect(next.totals.roundsPaidOut).toBe(1);

    await collectAndPay(organizer, at(rounds, 1));
    const done = expectBody(
      await organizer.api.get(`/tontines/${tontine.id}/dashboard`),
      200,
      tontineDashboardSchema,
    );
    expect(done).toMatchObject({
      tontine: { status: 'COMPLETED' },
      currentRound: null,
      nextBeneficiary: null,
      totals: { collected: 40_000, expected: 40_000, roundsPaidOut: 2 },
      myStanding: { hasReceivedPayout: true, confirmedCount: 2 },
    });
  });
});

describe('pending declarations', () => {
  it('lists what the organizer has to review, and only to them', async () => {
    const { organizer, first, round, tontine } = await tontineInProgress();
    const list = expectBody(
      await organizer.api.get(`/tontines/${tontine.id}/pending-declarations`),
      200,
      pendingDeclarationListSchema,
    );
    expect(list.items).toHaveLength(1);
    expect(at(list.items, 0)).toMatchObject({
      roundId: round.id,
      roundNumber: 1,
      dueDate: '2027-01-05',
      displayName: first.displayName,
      declaration: { status: 'SUBMITTED', amount: 10_000 },
    });
    const forMember = await first.api.get(`/tontines/${tontine.id}/pending-declarations`);
    expect(expectStatus(forMember, 403)).toMatchObject({ code: 'FORBIDDEN' });
  });
});

describe('members', () => {
  it('have a standing once the tontine has started', async () => {
    const { organizer, first, second, tontine } = await tontineInProgress();
    const list = expectBody(
      await second.api.get(`/tontines/${tontine.id}/members`),
      200,
      memberListSchema,
    );
    const standingOf = (user: TestUser) =>
      list.items.find((m) => m.userId === user.userId)?.standing;
    expect(standingOf(organizer)).toMatchObject({ confirmedCount: 1, upToDate: true });
    expect(standingOf(first)).toMatchObject({ declaredCount: 1, confirmedCount: 0 });
    expect(standingOf(second)).toMatchObject({ confirmedCount: 0, declaredCount: 0, dueCount: 0 });
    expect(list.items.map((m) => m.standing?.payoutRoundNumber)).toEqual([1, 2, 3]);
  });
});

describe('my dashboard', () => {
  it('lists what I owe, soonest first, and what waits for my review', async () => {
    const { organizer, first, second, tontine } = await tontineInProgress();
    const mine = expectBody(await second.api.get('/me/dashboard'), 200, myDashboardSchema);
    expect(mine.dues.map((d) => [d.roundNumber, d.dueDate, d.displayStatus, d.urgency])).toEqual([
      [1, '2027-01-05', 'PENDING', 'UPCOMING'],
      [2, '2027-02-05', 'PENDING', 'UPCOMING'],
      [3, '2027-03-05', 'PENDING', 'UPCOMING'],
    ]);
    expect(at(mine.dues, 0)).toMatchObject({
      tontineId: tontine.id,
      tontineName: tontine.name,
      amountDue: 10_000,
    });
    expect(mine.pendingReviews).toEqual([]);

    const firstDues = expectBody(await first.api.get('/me/dashboard'), 200, myDashboardSchema);
    expect(at(firstDues.dues, 0).displayStatus).toBe('DECLARED');

    const organizers = expectBody(await organizer.api.get('/me/dashboard'), 200, myDashboardSchema);
    expect(organizers.dues.map((d) => d.roundNumber)).toEqual([2, 3]);
    expect(organizers.pendingReviews).toEqual([
      { tontineId: tontine.id, tontineName: tontine.name, count: 1 },
    ]);
  });

  it('links each due to its round', async () => {
    const { second, round } = await tontineInProgress();
    const mine = expectBody(await second.api.get('/me/dashboard'), 200, myDashboardSchema);
    expect(at(mine.dues, 0).roundId).toBe(round.id);
  });

  it('is empty for a newcomer', async () => {
    const user = await signUp(ctx);
    expect(expectBody(await user.api.get('/me/dashboard'), 200, myDashboardSchema)).toEqual({
      dues: [],
      pendingReviews: [],
    });
  });
});

describe('audit log', () => {
  it('pages through events, most recent first', async () => {
    const { members, tontine } = await activeTontine(ctx, 2);
    const member = at(members, 0);
    const seqs: number[] = [];
    let cursor: string | null = null;
    do {
      const query: string = cursor === null ? '?limit=3' : `?limit=3&cursor=${cursor}`;
      const page = expectBody(
        await member.api.get(`/tontines/${tontine.id}/audit/events${query}`),
        200,
        auditEventPageSchema,
      );
      seqs.push(...page.items.map((e) => e.seq));
      cursor = page.nextCursor;
    } while (cursor !== null);
    expect(seqs).toEqual([7, 6, 5, 4, 3, 2, 1]);

    const firstPage = expectBody(
      await member.api.get(`/tontines/${tontine.id}/audit/events?limit=1`),
      200,
      auditEventPageSchema,
    );
    expect(at(firstPage.items, 0)).toMatchObject({
      seq: 7,
      action: 'TONTINE_STARTED',
      entityType: 'Tontine',
      actor: { displayName: 'Organisatrice Sanni' },
    });
  });

  it('rejects invalid cursors and hides the log from non-members', async () => {
    const { organizer, tontine } = await activeTontine(ctx, 2);
    const bad = await organizer.api.get(`/tontines/${tontine.id}/audit/events?cursor=abc`);
    expect(expectStatus(bad, 400)).toMatchObject({ code: 'VALIDATION_FAILED' });
    const stranger = await signUp(ctx);
    expect((await stranger.api.get(`/tontines/${tontine.id}/audit/events`)).statusCode).toBe(404);
    expect((await stranger.api.get(`/tontines/${tontine.id}/audit/verification`)).statusCode).toBe(
      404,
    );
  });

  it('detects an event rewritten directly in the database', async () => {
    const { members, tontine } = await activeTontine(ctx, 2);
    const member = at(members, 0);
    const intact = expectBody(
      await member.api.get(`/tontines/${tontine.id}/audit/verification`),
      200,
      auditChainVerificationSchema,
    );
    expect(intact).toEqual({
      tontineId: tontine.id,
      valid: true,
      eventCount: 7,
      brokenAtSeq: null,
      reason: null,
      verifiedAt: '2026-12-12T09:00:00.000Z',
    });

    // Someone with full database access bypasses the append-only trigger.
    const owner = new pg.Client({ connectionString: testDatabaseUrls().migrationUrl });
    await owner.connect();
    try {
      await owner.query('BEGIN');
      await owner.query(
        'ALTER TABLE audit_events DISABLE TRIGGER audit_events_no_update_or_delete',
      );
      await owner.query(
        `UPDATE audit_events SET data = '{"name":"Tontine falsifiée"}' WHERE tontine_id = $1 AND seq = 1`,
        [tontine.id],
      );
      await owner.query('ALTER TABLE audit_events ENABLE TRIGGER audit_events_no_update_or_delete');
      await owner.query('COMMIT');
    } finally {
      await owner.end();
    }

    const tampered = expectBody(
      await member.api.get(`/tontines/${tontine.id}/audit/verification`),
      200,
      auditChainVerificationSchema,
    );
    expect(tampered).toMatchObject({ valid: false, brokenAtSeq: 1, reason: 'HASH_MISMATCH' });
  });
});

describe('lateness on dashboards', () => {
  const lateClock = fixedClock('2026-12-12T09:00:00Z');
  let lateCtx: TestContext;

  beforeAll(async () => {
    lateCtx = await createTestContext({ clock: lateClock });
  });

  afterAll(async () => {
    await lateCtx.close();
  });

  it('counts unpaid contributions past their due date as late', async () => {
    const setup = await activeTontine(lateCtx, 2, {
      startDate: '2026-12-14',
      frequency: { unit: 'WEEK', interval: 1 },
    });
    lateClock.set('2026-12-18T09:00:00Z');
    const member = await signIn(lateCtx, at(setup.members, 0));

    const dashboard = expectBody(
      await member.api.get(`/tontines/${setup.tontine.id}/dashboard`),
      200,
      tontineDashboardSchema,
    );
    expect(dashboard.totals).toMatchObject({ lateContributionCount: 2, lateAmount: 20_000 });
    expect(dashboard.currentRound).toMatchObject({
      urgency: 'OVERDUE',
      counts: { LATE: 2, PENDING: 0 },
    });
    expect(dashboard.myStanding).toMatchObject({
      lateCount: 1,
      lateAmount: 10_000,
      dueCount: 1,
      upToDate: false,
    });

    const mine = expectBody(await member.api.get('/me/dashboard'), 200, myDashboardSchema);
    expect(mine.dues.map((d) => [d.roundNumber, d.displayStatus, d.urgency])).toEqual([
      [1, 'LATE', 'OVERDUE'],
      [2, 'PENDING', 'DUE_SOON'],
    ]);
  });
});
