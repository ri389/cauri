import { randomBytes } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type {
  createTontineBodySchema,
  Draw,
  MemberList,
  Tontine as TontineDto,
  updateTontineBodySchema,
} from '@cauri/contracts';
import {
  assertCan,
  assertFieldsEditable,
  assertFrequency,
  assertGracePeriod,
  assertMemberCount,
  assertStartDateNotPast,
  assertTransition,
  assertValidPayoutOrder,
  canonicalizeParticipants,
  commitToSeed,
  computeDrawOrder,
  DomainError,
  DRAW_ALGORITHM,
  DRAW_SEED_BYTES,
  hashParticipants,
  planRounds,
  type Actor,
  type DrawParticipant,
  type JsonValue,
  type TontineEditableField,
} from '@cauri/domain';
import type { z } from 'zod';
import type { PrismaClient } from '../../db/prisma.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { requireActor, withTontineLock, type Tx } from '../../db/transactions.js';
import { notFound } from '../../lib/api-error.js';
import { today, type Clock } from '../../lib/clock.js';
import { fromCalendarDate, toCalendarDate } from '../../lib/dates.js';
import { appendAuditEvent } from '../audit/audit-writer.js';
import {
  memberInclude,
  frequencyColumns,
  sortMembers,
  tontineInclude,
  toDrawDto,
  toFrequency,
  toMemberDto,
  toTontineDto,
} from './mappers.js';

/** Who is acting, for permissions and the audit log. */
export interface RequestMeta {
  userId: string;
  requestId?: string | undefined;
}

/** Validated (output) shapes: dates are already checked CalendarDates. */
type CreateInput = z.output<typeof createTontineBodySchema>;
type UpdateInput = z.output<typeof updateTontineBodySchema>;

export class TontineService {
  constructor(private readonly deps: { prisma: PrismaClient; clock: Clock }) {}

  async create(meta: RequestMeta, input: CreateInput): Promise<TontineDto> {
    const { prisma, clock } = this.deps;
    const { startDate } = input;
    assertStartDateNotPast(startDate, today(clock));
    assertFrequency(input.frequency);
    assertGracePeriod(input.gracePeriodDays, input.frequency);

    return prisma.$transaction(async (tx) => {
      const tontine = await tx.tontine.create({
        data: {
          name: input.name,
          contributionAmount: input.contributionAmount,
          ...frequencyColumns(input.frequency),
          startDate: fromCalendarDate(startDate),
          payoutOrderMode: input.payoutOrderMode,
          gracePeriodDays: input.gracePeriodDays,
          organizerId: meta.userId,
          createdAt: clock.now(),
        },
      });
      const membership = await tx.membership.create({
        data: {
          tontineId: tontine.id,
          userId: meta.userId,
          role: 'ORGANIZER',
          joinedAt: clock.now(),
        },
      });
      await this.audit(tx, meta, tontine.id, 'TONTINE_CREATED', 'Tontine', tontine.id, {
        name: tontine.name,
        contributionAmount: tontine.contributionAmount,
        frequency: input.frequency,
        startDate,
        payoutOrderMode: tontine.payoutOrderMode,
        gracePeriodDays: tontine.gracePeriodDays,
      });
      return this.load(tx, tontine.id, { membershipId: membership.id, role: 'ORGANIZER' });
    });
  }

  /** Tontines the user is an active member of, most recent first. */
  async list(userId: string): Promise<TontineDto[]> {
    const rows = await this.deps.prisma.tontine.findMany({
      where: { memberships: { some: { userId, status: 'ACTIVE' } } },
      include: {
        ...tontineInclude,
        memberships: { where: { userId }, select: { id: true, role: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return rows.flatMap((row) => {
      const own = row.memberships[0];
      return own ? [toTontineDto(row, { membershipId: own.id, role: own.role })] : [];
    });
  }

  async get(userId: string, tontineId: string): Promise<TontineDto> {
    const actor = await requireActor(this.deps.prisma, tontineId, userId);
    return this.load(this.deps.prisma, tontineId, actor);
  }

  async update(meta: RequestMeta, tontineId: string, input: UpdateInput): Promise<TontineDto> {
    return withTontineLock(this.deps.prisma, tontineId, async (tx) => {
      const actor = await requireActor(tx, tontineId, meta.userId);
      assertCan(actor, 'tontine.update');
      const current = await tx.tontine.findUniqueOrThrow({ where: { id: tontineId } });

      const before: Record<TontineEditableField, JsonValue> = {
        name: current.name,
        contributionAmount: current.contributionAmount,
        // Spread: an interface is not assignable to JsonValue.
        frequency: { ...toFrequency(current) },
        startDate: toCalendarDate(current.startDate),
        gracePeriodDays: current.gracePeriodDays,
        payoutOrderMode: current.payoutOrderMode,
      };
      // Keep only fields whose value actually changes (a no-op update is not audited).
      const changes = (Object.entries(input) as [TontineEditableField, JsonValue][]).filter(
        ([field, value]) => !isDeepStrictEqual(before[field], value),
      );
      if (changes.length === 0) return this.load(tx, tontineId, actor);

      assertFieldsEditable(
        current.status,
        changes.map(([field]) => field),
      );
      if (input.startDate !== undefined) {
        assertStartDateNotPast(input.startDate, today(this.deps.clock));
      }
      if (input.frequency !== undefined) assertFrequency(input.frequency);
      if (input.frequency !== undefined || input.gracePeriodDays !== undefined) {
        // A shorter frequency can make the current grace period too long, and vice versa.
        assertGracePeriod(
          input.gracePeriodDays ?? current.gracePeriodDays,
          input.frequency ?? toFrequency(current),
        );
      }

      const { frequency, startDate, ...plain } = input;
      await tx.tontine.update({
        where: { id: tontineId },
        data: {
          ...plain,
          ...(frequency === undefined ? {} : frequencyColumns(frequency)),
          ...(startDate === undefined ? {} : { startDate: fromCalendarDate(startDate) }),
        },
      });
      await this.audit(tx, meta, tontineId, 'TONTINE_UPDATED', 'Tontine', tontineId, {
        changes: Object.fromEntries(
          changes.map(([field, to]) => [field, { from: before[field], to }]),
        ),
      });
      return this.load(tx, tontineId, actor);
    });
  }

  async cancel(meta: RequestMeta, tontineId: string): Promise<TontineDto> {
    return withTontineLock(this.deps.prisma, tontineId, async (tx) => {
      const actor = await requireActor(tx, tontineId, meta.userId);
      assertCan(actor, 'tontine.cancel');
      const current = await tx.tontine.findUniqueOrThrow({ where: { id: tontineId } });
      assertTransition(current.status, 'CANCELLED');
      const now = this.deps.clock.now();
      await tx.invitation.updateMany({
        where: { tontineId, revokedAt: null },
        data: { revokedAt: now },
      });
      await tx.tontine.update({
        where: { id: tontineId },
        data: { status: 'CANCELLED', cancelledAt: now },
      });
      await this.audit(tx, meta, tontineId, 'TONTINE_CANCELLED', 'Tontine', tontineId, {
        previousStatus: current.status,
      });
      return this.load(tx, tontineId, actor);
    });
  }

  /**
   * Validates the member list. Joining closes (invitations are revoked) and,
   * for a random order, the draw is committed: its seed hash is published now,
   * the seed itself is revealed only at start.
   */
  async lockMembers(meta: RequestMeta, tontineId: string): Promise<TontineDto> {
    return withTontineLock(this.deps.prisma, tontineId, async (tx) => {
      const actor = await requireActor(tx, tontineId, meta.userId);
      assertCan(actor, 'tontine.lockMembers');
      const current = await tx.tontine.findUniqueOrThrow({ where: { id: tontineId } });
      assertTransition(current.status, 'MEMBERS_LOCKED');
      const members = await this.activeMembers(tx, tontineId);
      assertMemberCount(members.length);

      const now = this.deps.clock.now();
      const revoked = await tx.invitation.updateMany({
        where: { tontineId, revokedAt: null },
        data: { revokedAt: now },
      });
      await tx.tontine.update({ where: { id: tontineId }, data: { status: 'MEMBERS_LOCKED' } });
      await this.audit(tx, meta, tontineId, 'MEMBERS_LOCKED', 'Tontine', tontineId, {
        memberCount: members.length,
        revokedInvitations: revoked.count,
      });

      if (current.payoutOrderMode === 'RANDOM_DRAW') {
        const participants = canonicalizeParticipants(
          members.map((m) => ({ membershipId: m.id, displayName: m.user.displayName })),
        );
        const seed = randomBytes(DRAW_SEED_BYTES).toString('hex');
        const draw = await tx.payoutDraw.create({
          data: {
            tontineId,
            algorithm: DRAW_ALGORITHM,
            participants: participants as unknown as Prisma.InputJsonArray,
            participantsHash: hashParticipants(participants),
            seedCommitment: commitToSeed(seed),
            committedAt: now,
            seed,
          },
        });
        await this.audit(tx, meta, tontineId, 'DRAW_COMMITTED', 'PayoutDraw', draw.id, {
          algorithm: draw.algorithm,
          seedCommitment: draw.seedCommitment,
          participantsHash: draw.participantsHash,
          participants: participants as unknown as JsonValue,
        });
      }
      return this.load(tx, tontineId, actor);
    });
  }

  /** Reopens the member list. An unrevealed draw commitment is discarded (and logged). */
  async unlockMembers(meta: RequestMeta, tontineId: string): Promise<TontineDto> {
    return withTontineLock(this.deps.prisma, tontineId, async (tx) => {
      const actor = await requireActor(tx, tontineId, meta.userId);
      assertCan(actor, 'tontine.lockMembers');
      const current = await tx.tontine.findUniqueOrThrow({ where: { id: tontineId } });
      assertTransition(current.status, 'DRAFT');
      const draw = await tx.payoutDraw.findUnique({ where: { tontineId } });
      if (draw) await tx.payoutDraw.delete({ where: { tontineId } });
      await tx.membership.updateMany({ where: { tontineId }, data: { payoutPosition: null } });
      await tx.tontine.update({ where: { id: tontineId }, data: { status: 'DRAFT' } });
      await this.audit(tx, meta, tontineId, 'MEMBERS_UNLOCKED', 'Tontine', tontineId, {
        discardedSeedCommitment: draw?.seedCommitment ?? null,
      });
      return this.load(tx, tontineId, actor);
    });
  }

  /** Manual mode: the organizer sets the payout order once the list is locked. */
  async setPayoutOrder(
    meta: RequestMeta,
    tontineId: string,
    membershipIds: readonly string[],
  ): Promise<MemberList> {
    return withTontineLock(this.deps.prisma, tontineId, async (tx) => {
      const actor = await requireActor(tx, tontineId, meta.userId);
      assertCan(actor, 'payoutOrder.set');
      const current = await tx.tontine.findUniqueOrThrow({ where: { id: tontineId } });
      if (current.payoutOrderMode !== 'MANUAL') {
        throw new DomainError(
          'INVALID_PAYOUT_ORDER',
          'The payout order of this tontine is drawn at random',
        );
      }
      if (current.status !== 'MEMBERS_LOCKED') {
        throw new DomainError(
          'INVALID_STATUS_TRANSITION',
          'Lock the member list before setting the payout order',
          { status: current.status },
        );
      }
      const members = await this.activeMembers(tx, tontineId);
      assertValidPayoutOrder(
        members.map((m) => m.id),
        membershipIds,
      );
      await this.assignPositions(tx, tontineId, membershipIds);
      const byId = new Map(members.map((m) => [m.id, m.user.displayName]));
      await this.audit(tx, meta, tontineId, 'PAYOUT_ORDER_SET', 'Tontine', tontineId, {
        order: membershipIds.map((membershipId, index) => ({
          position: index + 1,
          membershipId,
          displayName: byId.get(membershipId) ?? null,
        })),
      });
      return {
        items: sortMembers(await this.activeMembers(tx, tontineId)).map((m) => toMemberDto(m)),
      };
    });
  }

  /**
   * Starts the tontine: fixes the payout order (revealing the draw if random),
   * then generates every round and every contribution, in one transaction.
   */
  async start(meta: RequestMeta, tontineId: string): Promise<TontineDto> {
    const { clock } = this.deps;
    return withTontineLock(this.deps.prisma, tontineId, async (tx) => {
      const actor = await requireActor(tx, tontineId, meta.userId);
      assertCan(actor, 'tontine.start');
      const current = await tx.tontine.findUniqueOrThrow({ where: { id: tontineId } });
      assertTransition(current.status, 'ACTIVE');
      const startDate = toCalendarDate(current.startDate);
      assertStartDateNotPast(startDate, today(clock));
      const members = await this.activeMembers(tx, tontineId);

      const order =
        current.payoutOrderMode === 'RANDOM_DRAW'
          ? await this.revealDraw(tx, meta, tontineId)
          : sortMembers(members).map((m) => m.id);
      if (current.payoutOrderMode === 'MANUAL' && members.some((m) => m.payoutPosition === null)) {
        throw new DomainError('INVALID_PAYOUT_ORDER', 'Set the payout order before starting');
      }
      assertValidPayoutOrder(
        members.map((m) => m.id),
        order,
      );

      const plan = planRounds({
        startDate,
        frequency: toFrequency(current),
        contributionAmount: current.contributionAmount,
        payoutOrder: order,
      });
      for (const round of plan) {
        await tx.round.create({
          data: {
            tontineId,
            number: round.number,
            dueDate: fromCalendarDate(round.dueDate),
            beneficiaryId: round.beneficiaryMembershipId,
            expectedPot: round.expectedPot,
            contributions: { createMany: { data: round.contributions } },
          },
        });
      }
      await tx.tontine.update({
        where: { id: tontineId },
        data: { status: 'ACTIVE', startedAt: clock.now() },
      });
      await this.audit(tx, meta, tontineId, 'TONTINE_STARTED', 'Tontine', tontineId, {
        roundCount: plan.length,
        potAmount: plan[0]?.expectedPot ?? 0,
        firstDueDate: plan[0]?.dueDate ?? null,
        lastDueDate: plan.at(-1)?.dueDate ?? null,
      });
      return this.load(tx, tontineId, actor);
    });
  }

  async getDraw(userId: string, tontineId: string): Promise<Draw> {
    await requireActor(this.deps.prisma, tontineId, userId);
    const draw = await this.deps.prisma.payoutDraw.findUnique({ where: { tontineId } });
    if (!draw) throw notFound('Draw');
    return toDrawDto(draw);
  }

  private async revealDraw(tx: Tx, meta: RequestMeta, tontineId: string): Promise<string[]> {
    const draw = await tx.payoutDraw.findUnique({ where: { tontineId } });
    if (!draw?.seed) {
      throw new DomainError('INVALID_STATUS_TRANSITION', 'The draw has not been committed');
    }
    const participants = draw.participants as unknown as DrawParticipant[];
    const order = computeDrawOrder(draw.seed, participants);
    await tx.payoutDraw.update({
      where: { tontineId },
      data: { revealedAt: this.deps.clock.now(), resultOrder: order },
    });
    await this.assignPositions(tx, tontineId, order);
    await this.audit(tx, meta, tontineId, 'DRAW_REVEALED', 'PayoutDraw', draw.id, {
      seed: draw.seed,
      seedCommitment: draw.seedCommitment,
      resultOrder: order,
    });
    return order;
  }

  private async assignPositions(tx: Tx, tontineId: string, order: readonly string[]) {
    // Clear first: positions are unique per tontine.
    await tx.membership.updateMany({ where: { tontineId }, data: { payoutPosition: null } });
    for (const [index, membershipId] of order.entries()) {
      await tx.membership.update({
        where: { id: membershipId },
        data: { payoutPosition: index + 1 },
      });
    }
  }

  private activeMembers(tx: Tx, tontineId: string) {
    return tx.membership.findMany({
      where: { tontineId, status: 'ACTIVE' },
      include: memberInclude,
    });
  }

  private async load(tx: Tx, tontineId: string, actor: Actor): Promise<TontineDto> {
    const row = await tx.tontine.findUniqueOrThrow({
      where: { id: tontineId },
      include: tontineInclude,
    });
    return toTontineDto(row, actor);
  }

  private audit(
    tx: Tx,
    meta: RequestMeta,
    tontineId: string,
    action: Parameters<typeof appendAuditEvent>[2]['action'],
    entityType: string,
    entityId: string,
    data: JsonValue,
  ) {
    return appendAuditEvent(tx, this.deps.clock, {
      tontineId,
      actorId: meta.userId,
      action,
      entityType,
      entityId,
      data,
      requestId: meta.requestId,
    });
  }
}
