import { randomUUID } from 'node:crypto';
import {
  drawSchema,
  invitationPreviewSchema,
  memberListSchema,
  tontineListSchema,
  tontineSchema,
} from '@cauri/contracts';
import { verifyAuditChain, verifyDraw, type ChainedAuditEvent } from '@cauri/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fixedClock } from '../../src/lib/clock.js';
import { toCalendarDate } from '../../src/lib/dates.js';
import { TontineService } from '../../src/modules/tontines/tontine-service.js';
import {
  activeTontine,
  apiClient,
  at,
  createTontine,
  DEFAULT_TONTINE,
  expectBody,
  expectStatus,
  invite,
  join,
  signIn,
  signUp,
  tontineWithMembers,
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

async function auditOf(tontineId: string) {
  return ctx.prisma.auditEvent.findMany({ where: { tontineId }, orderBy: { seq: 'asc' } });
}

async function auditActions(tontineId: string) {
  return (await auditOf(tontineId)).map((event) => event.action);
}

describe('creating a tontine', () => {
  it('makes the creator its organizer and logs the creation', async () => {
    const organizer = await signUp(ctx, 'Akossiwa Dossou');
    const tontine = await createTontine(organizer, { name: '  Tontine   Dantokpa ' });
    expect(tontine).toMatchObject({
      name: 'Tontine Dantokpa',
      status: 'DRAFT',
      memberCount: 1,
      potAmount: 10_000,
      gracePeriodDays: 0,
      organizer: { userId: organizer.userId, displayName: 'Akossiwa Dossou' },
      myMembership: { role: 'ORGANIZER' },
    });
    const [created] = await auditOf(tontine.id);
    expect(created).toMatchObject({ action: 'TONTINE_CREATED', actorId: organizer.userId, seq: 1 });
  });

  it('refuses a start date in the past', async () => {
    const organizer = await signUp(ctx);
    const response = await organizer.api.post('/tontines', {
      name: 'Trop tard',
      contributionAmount: 5000,
      frequency: { unit: 'WEEK', interval: 1 },
      startDate: '2026-12-11',
      payoutOrderMode: 'MANUAL',
    });
    expect(expectStatus(response, 422)).toMatchObject({ code: 'START_DATE_IN_PAST' });
  });

  it('validates the amount', async () => {
    const organizer = await signUp(ctx);
    const response = await organizer.api.post('/tontines', {
      name: 'Centimes',
      contributionAmount: 1000.5,
      frequency: { unit: 'WEEK', interval: 1 },
      startDate: '2027-01-05',
      payoutOrderMode: 'MANUAL',
    });
    expect(expectStatus(response, 400)).toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it('requires authentication', async () => {
    const anonymous = apiClient(ctx, null);
    expect((await anonymous.get('/tontines')).statusCode).toBe(401);
  });
});

describe('visibility', () => {
  it('hides a tontine from non-members (404, not 403)', async () => {
    const organizer = await signUp(ctx);
    const stranger = await signUp(ctx);
    const tontine = await createTontine(organizer);
    expect(expectStatus(await stranger.api.get(`/tontines/${tontine.id}`), 404)).toMatchObject({
      code: 'NOT_FOUND',
    });
    expect((await stranger.api.get(`/tontines/${tontine.id}/members`)).statusCode).toBe(404);
    expect((await stranger.api.post(`/tontines/${tontine.id}/lock-members`)).statusCode).toBe(404);
  });

  it('lists only my tontines, most recent first', async () => {
    const user = await signUp(ctx);
    const other = await signUp(ctx);
    const first = await createTontine(user, { name: 'Première' });
    clock.set('2026-12-12T09:05:00Z');
    const second = await createTontine(user, { name: 'Seconde' });
    await createTontine(other, { name: 'Pas la mienne' });
    const list = tontineListSchema.parse(expectStatus(await user.api.get('/tontines'), 200));
    expect(list.items.map((t) => t.id)).toEqual([second.id, first.id]);
  });
});

describe('invitations', () => {
  it('lets someone preview the link without an account, then join', async () => {
    const organizer = await signUp(ctx, 'Organisatrice Sanni');
    const tontine = await createTontine(organizer);
    const code = await invite(organizer, tontine.id);
    expect(code).toMatch(/^[A-Za-z0-9]{22}$/);

    const preview = invitationPreviewSchema.parse(
      expectStatus(await apiClient(ctx, null).get(`/invitations/${code}`), 200),
    );
    expect(preview.tontine).toMatchObject({
      name: 'Tontine du marché',
      organizerName: 'Organisatrice Sanni',
      memberCount: 1,
    });

    const member = await signUp(ctx, 'Bio Guerra');
    const joined = await join(member, code);
    expect(joined).toMatchObject({ memberCount: 2, myMembership: { role: 'MEMBER' } });
    expect(await auditActions(tontine.id)).toEqual([
      'TONTINE_CREATED',
      'INVITATION_CREATED',
      'MEMBER_JOINED',
    ]);
  });

  it('refuses to join twice', async () => {
    const { members, code } = await tontineWithMembers(ctx, 2);
    const again = await at(members, 0).api.post(`/invitations/${code}/accept`);
    expect(expectStatus(again, 409)).toMatchObject({ code: 'ALREADY_MEMBER' });
  });

  it('invalidates the previous link when a new one is created', async () => {
    const { organizer, tontine, code } = await tontineWithMembers(ctx, 1);
    const fresh = await invite(organizer, tontine.id);
    expect(fresh).not.toBe(code);
    const late = await signUp(ctx);
    expect(expectStatus(await late.api.post(`/invitations/${code}/accept`), 404)).toMatchObject({
      code: 'INVITATION_INVALID',
    });
    await join(late, fresh);
  });

  it('can be disabled, and is reserved to the organizer', async () => {
    const { organizer, members, tontine, code } = await tontineWithMembers(ctx, 2);
    const member = at(members, 0);
    expect(
      expectStatus(await member.api.post(`/tontines/${tontine.id}/invitations`), 403),
    ).toMatchObject({
      code: 'FORBIDDEN',
    });
    expect(
      expectStatus(await organizer.api.get(`/tontines/${tontine.id}/invitations/current`), 200),
    ).toMatchObject({ code });
    expect(
      (await organizer.api.delete(`/tontines/${tontine.id}/invitations/current`)).statusCode,
    ).toBe(204);
    expect(
      (await organizer.api.get(`/tontines/${tontine.id}/invitations/current`)).statusCode,
    ).toBe(404);
    expect(
      (await organizer.api.delete(`/tontines/${tontine.id}/invitations/current`)).statusCode,
    ).toBe(404);
    expect((await apiClient(ctx, null).get(`/invitations/${code}`)).statusCode).toBe(404);
  });

  it('rejects malformed and unknown codes', async () => {
    const user = await signUp(ctx);
    expect((await user.api.post('/invitations/bad!/accept')).statusCode).toBe(400);
    expect(
      expectStatus(await user.api.post('/invitations/AAAAAAAAAAAAAAAAAAAAAA/accept'), 404),
    ).toMatchObject({ code: 'INVITATION_INVALID' });
  });
});

describe('members', () => {
  it('lets a member leave and the organizer remove one, before the list is locked', async () => {
    const { organizer, members, tontine } = await tontineWithMembers(ctx, 4);
    const [leaver, removed, stayer] = [at(members, 0), at(members, 1), at(members, 2)];
    expect((await leaver.api.post(`/tontines/${tontine.id}/leave`)).statusCode).toBe(204);
    const removedId = (
      await ctx.prisma.membership.findFirstOrThrow({
        where: { tontineId: tontine.id, userId: removed.userId },
      })
    ).id;
    expect(
      (await organizer.api.delete(`/tontines/${tontine.id}/members/${removedId}`)).statusCode,
    ).toBe(204);

    const list = memberListSchema.parse(
      expectStatus(await stayer.api.get(`/tontines/${tontine.id}/members`), 200),
    );
    expect(list.items.map((m) => m.displayName)).toEqual(['Organisatrice Sanni', 'Membre 3']);
    expect((await leaver.api.get(`/tontines/${tontine.id}`)).statusCode).toBe(404);
  });

  it('protects the organizer', async () => {
    const { organizer, members, tontine } = await tontineWithMembers(ctx, 2);
    expect(
      expectStatus(await organizer.api.post(`/tontines/${tontine.id}/leave`), 403),
    ).toMatchObject({
      code: 'FORBIDDEN',
    });
    const organizerMembership = tontine.myMembership.membershipId;
    expect(
      (await organizer.api.delete(`/tontines/${tontine.id}/members/${organizerMembership}`))
        .statusCode,
    ).toBe(403);
    expect(
      (await at(members, 0).api.delete(`/tontines/${tontine.id}/members/${organizerMembership}`))
        .statusCode,
    ).toBe(403);
  });

  it('lets a former member come back through the link', async () => {
    const { members, tontine, code } = await tontineWithMembers(ctx, 2);
    await at(members, 0).api.post(`/tontines/${tontine.id}/leave`);
    expect((await join(at(members, 0), code)).memberCount).toBe(2);
  });
});

describe('settings', () => {
  it('records each changed field, and nothing for a no-op update', async () => {
    const organizer = await signUp(ctx);
    const tontine = await createTontine(organizer);
    const updated = tontineSchema.parse(
      expectStatus(
        await organizer.api.patch(`/tontines/${tontine.id}`, {
          name: 'Nouveau nom',
          contributionAmount: 15_000,
          frequency: { unit: 'MONTH', interval: 1 },
        }),
        200,
      ),
    );
    expect(updated).toMatchObject({ name: 'Nouveau nom', contributionAmount: 15_000 });
    await organizer.api.patch(`/tontines/${tontine.id}`, { name: 'Nouveau nom' });

    const events = await auditOf(tontine.id);
    expect(events.map((e) => e.action)).toEqual(['TONTINE_CREATED', 'TONTINE_UPDATED']);
    expect(events[1]?.data).toEqual({
      changes: {
        name: { from: 'Tontine du marché', to: 'Nouveau nom' },
        contributionAmount: { from: 10_000, to: 15_000 },
      },
    });
  });

  it('accepts any frequency, and keeps the grace period shorter than a round', async () => {
    const organizer = await signUp(ctx);
    const tontine = await createTontine(organizer, {
      frequency: { unit: 'DAY', interval: 5 },
      gracePeriodDays: 3,
    });
    expect(tontine.frequency).toEqual({ unit: 'DAY', interval: 5 });

    // Daily rounds leave no room for a 3-day grace period.
    const daily = await organizer.api.patch(`/tontines/${tontine.id}`, {
      frequency: { unit: 'DAY', interval: 1 },
    });
    expect(expectStatus(daily, 422)).toMatchObject({ code: 'INVALID_GRACE_PERIOD' });
    const fixed = await organizer.api.patch(`/tontines/${tontine.id}`, {
      frequency: { unit: 'DAY', interval: 1 },
      gracePeriodDays: 0,
    });
    expect(tontineSchema.parse(expectStatus(fixed, 200))).toMatchObject({
      frequency: { unit: 'DAY', interval: 1 },
      gracePeriodDays: 0,
    });

    const tooLong = await organizer.api.post('/tontines', {
      ...DEFAULT_TONTINE,
      frequency: { unit: 'WEEK', interval: 13 },
    });
    expect(expectStatus(tooLong, 400)).toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it('spaces the rounds by the chosen interval', async () => {
    const { tontine, rounds } = await activeTontine(ctx, 3, {
      frequency: { unit: 'WEEK', interval: 2 },
    });
    expect(tontine.frequency).toEqual({ unit: 'WEEK', interval: 2 });
    const dueDates = await ctx.prisma.round.findMany({
      where: { id: { in: rounds.map((r) => r.id) } },
      orderBy: { number: 'asc' },
      select: { dueDate: true },
    });
    expect(dueDates.map((r) => r.dueDate.toISOString().slice(0, 10))).toEqual([
      '2027-01-05',
      '2027-01-19',
      '2027-02-02',
    ]);
  });

  it('is reserved to the organizer', async () => {
    const { members, tontine } = await tontineWithMembers(ctx, 2);
    const response = await at(members, 0).api.patch(`/tontines/${tontine.id}`, { name: 'Pirate' });
    expect(expectStatus(response, 403)).toMatchObject({ code: 'FORBIDDEN' });
  });
});

describe('locking the member list', () => {
  it('needs at least two members', async () => {
    const organizer = await signUp(ctx);
    const tontine = await createTontine(organizer);
    expect(
      expectStatus(await organizer.api.post(`/tontines/${tontine.id}/lock-members`), 422),
    ).toMatchObject({ code: 'NOT_ENOUGH_MEMBERS' });
  });

  it('closes joining and can be undone before the start', async () => {
    const { organizer, tontine, code } = await tontineWithMembers(ctx, 3);
    const locked = tontineSchema.parse(
      expectStatus(await organizer.api.post(`/tontines/${tontine.id}/lock-members`), 200),
    );
    expect(locked.status).toBe('MEMBERS_LOCKED');
    const late = await signUp(ctx);
    expect((await late.api.post(`/invitations/${code}/accept`)).statusCode).toBe(404);
    expect(
      expectStatus(await organizer.api.post(`/tontines/${tontine.id}/invitations`), 409),
    ).toMatchObject({ code: 'TONTINE_NOT_OPEN_FOR_JOINING' });

    const reopened = await organizer.api.post(`/tontines/${tontine.id}/unlock-members`);
    expect(expectBody(reopened, 200, tontineSchema).status).toBe('DRAFT');
  });
});

describe('manual payout order', () => {
  it('starts the tontine with the order chosen by the organizer', async () => {
    const { organizer, members, tontine } = await tontineWithMembers(ctx, 3);
    await organizer.api.post(`/tontines/${tontine.id}/lock-members`);
    const list = memberListSchema.parse(
      expectStatus(await organizer.api.get(`/tontines/${tontine.id}/members`), 200),
    );
    const order = [...list.items].reverse().map((m) => m.membershipId);

    expect(
      expectStatus(
        await organizer.api.put(`/tontines/${tontine.id}/payout-order`, {
          membershipIds: order.slice(0, 2),
        }),
        422,
      ),
    ).toMatchObject({ code: 'INVALID_PAYOUT_ORDER' });
    const ordered = expectBody(
      await organizer.api.put(`/tontines/${tontine.id}/payout-order`, { membershipIds: order }),
      200,
      memberListSchema,
    );
    expect(ordered.items.map((m) => m.membershipId)).toEqual(order);
    expect(ordered.items.map((m) => m.payoutPosition)).toEqual([1, 2, 3]);

    const started = expectBody(
      await organizer.api.post(`/tontines/${tontine.id}/start`),
      200,
      tontineSchema,
    );
    expect(started).toMatchObject({ status: 'ACTIVE', potAmount: 30_000 });

    const rounds = await ctx.prisma.round.findMany({
      where: { tontineId: tontine.id },
      orderBy: { number: 'asc' },
      include: { contributions: true },
    });
    expect(
      rounds.map((r) => [
        r.number,
        r.dueDate.toISOString().slice(0, 10),
        r.beneficiaryId,
        r.expectedPot,
      ]),
    ).toEqual([
      [1, '2027-01-05', order[0], 30_000],
      [2, '2027-02-05', order[1], 30_000],
      [3, '2027-03-05', order[2], 30_000],
    ]);
    for (const round of rounds) {
      expect(round.contributions).toHaveLength(3);
      expect(
        round.contributions.every((c) => c.amountDue === 10_000 && c.status === 'PENDING'),
      ).toBe(true);
    }
    expect(members).toHaveLength(2);
  });

  it('cannot start before the order is set', async () => {
    const { organizer, tontine } = await tontineWithMembers(ctx, 2);
    await organizer.api.post(`/tontines/${tontine.id}/lock-members`);
    expect(
      expectStatus(await organizer.api.post(`/tontines/${tontine.id}/start`), 422),
    ).toMatchObject({ code: 'INVALID_PAYOUT_ORDER' });
  });

  it('is not available for a random draw', async () => {
    const { organizer, tontine } = await tontineWithMembers(ctx, 2, {
      payoutOrderMode: 'RANDOM_DRAW',
    });
    await organizer.api.post(`/tontines/${tontine.id}/lock-members`);
    const response = await organizer.api.put(`/tontines/${tontine.id}/payout-order`, {
      membershipIds: [tontine.myMembership.membershipId, tontine.myMembership.membershipId],
    });
    expect(expectStatus(response, 422)).toMatchObject({ code: 'INVALID_PAYOUT_ORDER' });
  });
});

describe('verifiable random draw', () => {
  it('publishes a commitment at lock time and reveals a verifiable seed at start', async () => {
    const { organizer, members, tontine } = await tontineWithMembers(ctx, 5, {
      payoutOrderMode: 'RANDOM_DRAW',
    });
    const member = at(members, 0);
    expect((await member.api.get(`/tontines/${tontine.id}/draw`)).statusCode).toBe(404);

    await organizer.api.post(`/tontines/${tontine.id}/lock-members`);
    const committed = drawSchema.parse(
      expectStatus(await member.api.get(`/tontines/${tontine.id}/draw`), 200),
    );
    expect(committed).toMatchObject({
      algorithm: 'cauri-draw-v1',
      seed: null,
      resultOrder: null,
      revealedAt: null,
    });
    expect(committed.participants).toHaveLength(5);
    expect(committed.seedCommitment).toMatch(/^[0-9a-f]{64}$/);

    await organizer.api.post(`/tontines/${tontine.id}/start`);
    const revealed = expectBody(
      await member.api.get(`/tontines/${tontine.id}/draw`),
      200,
      drawSchema,
    );
    expect(revealed.seedCommitment).toBe(committed.seedCommitment);
    expect(revealed.seed).toMatch(/^[0-9a-f]{64}$/);

    // Anyone can recompute the draw from public data only.
    const verification = verifyDraw({
      algorithm: revealed.algorithm,
      participants: revealed.participants,
      participantsHash: revealed.participantsHash,
      seedCommitment: revealed.seedCommitment,
      seed: revealed.seed ?? '',
      resultOrder: revealed.resultOrder ?? [],
    });
    expect(verification.valid).toBe(true);

    const membersInOrder = memberListSchema.parse(
      expectStatus(await member.api.get(`/tontines/${tontine.id}/members`), 200),
    );
    expect(membersInOrder.items.map((m) => m.membershipId)).toEqual(revealed.resultOrder);

    const actions = await auditActions(tontine.id);
    expect(actions.indexOf('DRAW_COMMITTED')).toBeLessThan(actions.indexOf('DRAW_REVEALED'));
    expect(actions.slice(-2)).toEqual(['DRAW_REVEALED', 'TONTINE_STARTED']);
  });

  it('discards an unrevealed commitment when the list is reopened, and logs it', async () => {
    const { organizer, tontine } = await tontineWithMembers(ctx, 2, {
      payoutOrderMode: 'RANDOM_DRAW',
    });
    await organizer.api.post(`/tontines/${tontine.id}/lock-members`);
    const first = expectBody(
      await organizer.api.get(`/tontines/${tontine.id}/draw`),
      200,
      drawSchema,
    );
    await organizer.api.post(`/tontines/${tontine.id}/unlock-members`);
    await organizer.api.post(`/tontines/${tontine.id}/lock-members`);
    const second = expectBody(
      await organizer.api.get(`/tontines/${tontine.id}/draw`),
      200,
      drawSchema,
    );
    expect(second.seedCommitment).not.toBe(first.seedCommitment);

    const unlocked = (await auditOf(tontine.id)).find((e) => e.action === 'MEMBERS_UNLOCKED');
    expect(unlocked?.data).toEqual({ discardedSeedCommitment: first.seedCommitment });
  });
});

describe('after the start', () => {
  async function startedTontine() {
    const setup = await tontineWithMembers(ctx, 2, { payoutOrderMode: 'RANDOM_DRAW' });
    await setup.organizer.api.post(`/tontines/${setup.tontine.id}/lock-members`);
    expectStatus(await setup.organizer.api.post(`/tontines/${setup.tontine.id}/start`), 200);
    return setup;
  }

  it('freezes the financial terms but allows renaming', async () => {
    const { organizer, tontine } = await startedTontine();
    expect(
      expectStatus(
        await organizer.api.patch(`/tontines/${tontine.id}`, { contributionAmount: 20_000 }),
        409,
      ),
    ).toMatchObject({ code: 'FIELD_LOCKED' });
    expect(
      expectBody(
        await organizer.api.patch(`/tontines/${tontine.id}`, { name: 'Renommée' }),
        200,
        tontineSchema,
      ).name,
    ).toBe('Renommée');
  });

  it('can neither be cancelled nor started twice', async () => {
    const { organizer, tontine } = await startedTontine();
    expect(
      expectStatus(await organizer.api.post(`/tontines/${tontine.id}/cancel`), 409),
    ).toMatchObject({ code: 'INVALID_STATUS_TRANSITION' });
    expect((await organizer.api.post(`/tontines/${tontine.id}/start`)).statusCode).toBe(409);
  });

  it('keeps an intact audit chain through the whole lifecycle', async () => {
    const { tontine } = await startedTontine();
    const events: ChainedAuditEvent[] = (await auditOf(tontine.id)).map((e) => ({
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
    expect(events.length).toBeGreaterThanOrEqual(6);
    expect(verifyAuditChain(events)).toEqual({ valid: true, eventCount: events.length });
  });
});

describe('start date', () => {
  it('must not be in the past at start time, and can be moved while locked', async () => {
    const setup = await tontineWithMembers(ctx, 2, {
      startDate: '2026-12-20',
      payoutOrderMode: 'RANDOM_DRAW',
    });
    const { tontine } = setup;
    await setup.organizer.api.post(`/tontines/${tontine.id}/lock-members`);
    clock.set('2026-12-21T09:00:00Z');
    try {
      const organizer = await signIn(ctx, setup.organizer);
      expect(
        expectStatus(await organizer.api.post(`/tontines/${tontine.id}/start`), 422),
      ).toMatchObject({ code: 'START_DATE_IN_PAST' });
      expectStatus(
        await organizer.api.patch(`/tontines/${tontine.id}`, { startDate: '2026-12-28' }),
        200,
      );
      expectStatus(await organizer.api.post(`/tontines/${tontine.id}/start`), 200);
    } finally {
      clock.set('2026-12-12T09:00:00Z');
    }
  });
});

describe('cancellation', () => {
  it('cancels a draft and disables its link', async () => {
    const { organizer, tontine, code } = await tontineWithMembers(ctx, 2);
    const cancelled = expectBody(
      await organizer.api.post(`/tontines/${tontine.id}/cancel`),
      200,
      tontineSchema,
    );
    expect(cancelled.status).toBe('CANCELLED');
    expect(cancelled.cancelledAt).not.toBeNull();
    expect((await apiClient(ctx, null).get(`/invitations/${code}`)).statusCode).toBe(404);
    expect(
      expectStatus(
        await organizer.api.patch(`/tontines/${tontine.id}`, { name: 'Trop tard' }),
        409,
      ),
    ).toMatchObject({ code: 'TONTINE_NOT_EDITABLE' });
  });
});

describe('concurrency', () => {
  it('serializes concurrent starts: exactly one succeeds', async () => {
    const { organizer, tontine } = await tontineWithMembers(ctx, 3, {
      payoutOrderMode: 'RANDOM_DRAW',
    });
    await organizer.api.post(`/tontines/${tontine.id}/lock-members`);
    const results = await Promise.all([
      organizer.api.post(`/tontines/${tontine.id}/start`),
      organizer.api.post(`/tontines/${tontine.id}/start`),
      organizer.api.post(`/tontines/${tontine.id}/start`),
    ]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 409, 409]);
    expect(await ctx.prisma.round.count({ where: { tontineId: tontine.id } })).toBe(3);
  });

  it('keeps a linear audit chain when many members join at once', async () => {
    const organizer = await signUp(ctx);
    const tontine = await createTontine(organizer);
    const code = await invite(organizer, tontine.id);
    const people = await Promise.all(Array.from({ length: 6 }, () => signUp(ctx)));
    const joins = await Promise.all(people.map((p) => p.api.post(`/invitations/${code}/accept`)));
    expect(joins.every((r) => r.statusCode === 200)).toBe(true);
    const seqs = (await auditOf(tontine.id)).map((e) => e.seq);
    expect(seqs).toEqual(Array.from({ length: seqs.length }, (_, i) => i + 1));
  });
});

describe('audit traceability', () => {
  it('stores the HTTP request id on audit events', async () => {
    const organizer = await signUp(ctx);
    const response = await organizer.api.post('/tontines', DEFAULT_TONTINE, {
      'x-request-id': 'req-trace-0001',
    });
    const tontine = expectBody(response, 201, tontineSchema);
    const [created] = await auditOf(tontine.id);
    expect(created?.requestId).toBe('req-trace-0001');
  });

  it('stores null when a service is called outside HTTP', async () => {
    const organizer = await signUp(ctx);
    const service = new TontineService({ prisma: ctx.prisma, clock });
    const tontine = await service.create(
      { userId: organizer.userId },
      { ...DEFAULT_TONTINE, startDate: toCalendarDate(new Date('2027-01-05')), gracePeriodDays: 0 },
    );
    const [created] = await auditOf(tontine.id);
    expect(created?.requestId).toBeNull();
  });
});

describe('unknown tontine', () => {
  it('answers 404 on writes', async () => {
    const user = await signUp(ctx);
    const response = await user.api.post(`/tontines/${randomUUID()}/lock-members`);
    expect(expectStatus(response, 404)).toMatchObject({ code: 'NOT_FOUND' });
  });
});
