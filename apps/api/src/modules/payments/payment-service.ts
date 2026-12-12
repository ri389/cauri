import type {
  Contribution as ContributionDto,
  DeclarePaymentBody,
  Payout as PayoutDto,
} from '@cauri/contracts';
import {
  assertActive,
  assertCan,
  assertCanRecordPayout,
  assertDeclarationReviewable,
  assertTransition,
  isLastRound,
  nextContributionStatus,
  normalizeRejectionReason,
  wasDeclaredLate,
  type Actor,
  type JsonValue,
} from '@cauri/domain';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { requireActor, withTontineLock, type Tx } from '../../db/transactions.js';
import { notFound } from '../../lib/api-error.js';
import { today, type Clock } from '../../lib/clock.js';
import { toCalendarDate } from '../../lib/dates.js';
import { appendAuditEvent, type AuditEntry } from '../audit/audit-writer.js';
import { runIdempotent, type IdempotentResult } from '../idempotency/idempotency.js';
import type { RequestMeta } from '../tontines/tontine-service.js';
import { contributionInclude, payoutInclude, toContributionDto, toPayoutDto } from './mappers.js';

/** Validated payment details (the reference is already trimmed, or null). */
export interface PaymentInput {
  method: DeclarePaymentBody['method'];
  reference: string | null;
}

/** The caller of an idempotent write: who they are and the key they sent. */
export interface IdempotentMeta extends RequestMeta {
  idempotencyKey: string;
}

export class PaymentService {
  constructor(private readonly deps: { prisma: PrismaClient; clock: Clock }) {}

  /** A member declares that they paid their own contribution. */
  declare(
    meta: IdempotentMeta,
    contributionId: string,
    input: PaymentInput,
  ): Promise<IdempotentResult<ContributionDto>> {
    return this.onContribution(meta, contributionId, async (tx, actor, tontine) => {
      const contribution = await this.loadContribution(tx, contributionId);
      assertCan(actor, 'contribution.declare', { ownerMembershipId: contribution.membershipId });

      const request = {
        userId: meta.userId,
        key: meta.idempotencyKey,
        endpoint: 'POST /contributions/:contributionId/declarations',
        payload: { contributionId, ...input },
      };
      return runIdempotent(tx, this.deps.clock, request, async () => {
        assertActive(tontine.status);
        const status = nextContributionStatus(contribution.status, 'DECLARE');
        const now = this.deps.clock.now();
        const declaredLate = wasDeclaredLate(
          today(this.deps.clock),
          toCalendarDate(contribution.round.dueDate),
          tontine.gracePeriodDays,
        );
        const declaration = await tx.paymentDeclaration.create({
          data: {
            contributionId,
            declaredById: meta.userId,
            method: input.method,
            reference: input.reference,
            amount: contribution.amountDue,
            declaredLate,
            declaredAt: now,
          },
        });
        await tx.contribution.update({ where: { id: contributionId }, data: { status } });
        await this.audit(tx, meta, tontine.id, {
          action: 'CONTRIBUTION_DECLARED',
          entityType: 'PaymentDeclaration',
          entityId: declaration.id,
          data: {
            contributionId,
            roundNumber: contribution.round.number,
            membershipId: contribution.membershipId,
            amount: contribution.amountDue,
            method: input.method,
            reference: input.reference,
            declaredLate,
          },
        });
        return { status: 201, body: await this.contributionDto(tx, contributionId, tontine) };
      });
    });
  }

  /** The organizer records a payment received directly (cash in hand). */
  recordPayment(
    meta: IdempotentMeta,
    contributionId: string,
    input: PaymentInput,
  ): Promise<IdempotentResult<ContributionDto>> {
    return this.onContribution(meta, contributionId, async (tx, actor, tontine) => {
      assertCan(actor, 'payment.record');
      const contribution = await this.loadContribution(tx, contributionId);

      const request = {
        userId: meta.userId,
        key: meta.idempotencyKey,
        endpoint: 'POST /contributions/:contributionId/payments',
        payload: { contributionId, ...input },
      };
      return runIdempotent(tx, this.deps.clock, request, async () => {
        assertActive(tontine.status);
        const status = nextContributionStatus(contribution.status, 'RECORD_PAYMENT');
        const now = this.deps.clock.now();
        const declaredLate = wasDeclaredLate(
          today(this.deps.clock),
          toCalendarDate(contribution.round.dueDate),
          tontine.gracePeriodDays,
        );
        const declaration = await tx.paymentDeclaration.create({
          data: {
            contributionId,
            declaredById: meta.userId,
            method: input.method,
            reference: input.reference,
            amount: contribution.amountDue,
            status: 'CONFIRMED',
            declaredLate,
            declaredAt: now,
            reviewedById: meta.userId,
            reviewedAt: now,
          },
        });
        await tx.contribution.update({
          where: { id: contributionId },
          data: { status, confirmedAt: now },
        });
        await this.audit(tx, meta, tontine.id, {
          action: 'PAYMENT_RECORDED',
          entityType: 'PaymentDeclaration',
          entityId: declaration.id,
          data: {
            contributionId,
            roundNumber: contribution.round.number,
            membershipId: contribution.membershipId,
            amount: contribution.amountDue,
            method: input.method,
            reference: input.reference,
            declaredLate,
          },
        });
        return { status: 201, body: await this.contributionDto(tx, contributionId, tontine) };
      });
    });
  }

  /** The organizer confirms they received the declared payment. */
  confirm(meta: RequestMeta, declarationId: string): Promise<ContributionDto> {
    return this.onDeclaration(meta, declarationId, async (tx, actor, tontine) => {
      assertActive(tontine.status);
      assertCan(actor, 'declaration.review');
      const declaration = await this.loadDeclaration(tx, declarationId);
      assertDeclarationReviewable(declaration.status);
      const status = nextContributionStatus(declaration.contribution.status, 'CONFIRM');
      const now = this.deps.clock.now();

      await tx.paymentDeclaration.update({
        where: { id: declarationId },
        data: { status: 'CONFIRMED', reviewedById: meta.userId, reviewedAt: now },
      });
      await tx.contribution.update({
        where: { id: declaration.contributionId },
        data: { status, confirmedAt: now },
      });
      await this.audit(tx, meta, tontine.id, {
        action: 'DECLARATION_CONFIRMED',
        entityType: 'PaymentDeclaration',
        entityId: declarationId,
        data: {
          contributionId: declaration.contributionId,
          roundNumber: declaration.contribution.round.number,
          membershipId: declaration.contribution.membershipId,
          amount: declaration.amount,
        },
      });
      return this.contributionDto(tx, declaration.contributionId, tontine);
    });
  }

  /** The organizer did not receive the money: the member has to pay again. */
  reject(meta: RequestMeta, declarationId: string, reason: string): Promise<ContributionDto> {
    return this.onDeclaration(meta, declarationId, async (tx, actor, tontine) => {
      assertActive(tontine.status);
      assertCan(actor, 'declaration.review');
      const declaration = await this.loadDeclaration(tx, declarationId);
      assertDeclarationReviewable(declaration.status);
      const status = nextContributionStatus(declaration.contribution.status, 'REJECT');
      const rejectionReason = normalizeRejectionReason(reason);

      await tx.paymentDeclaration.update({
        where: { id: declarationId },
        data: {
          status: 'REJECTED',
          reviewedById: meta.userId,
          reviewedAt: this.deps.clock.now(),
          rejectionReason,
        },
      });
      await tx.contribution.update({ where: { id: declaration.contributionId }, data: { status } });
      await this.audit(tx, meta, tontine.id, {
        action: 'DECLARATION_REJECTED',
        entityType: 'PaymentDeclaration',
        entityId: declarationId,
        data: {
          contributionId: declaration.contributionId,
          roundNumber: declaration.contribution.round.number,
          membershipId: declaration.contribution.membershipId,
          reason: rejectionReason,
        },
      });
      return this.contributionDto(tx, declaration.contributionId, tontine);
    });
  }

  /**
   * The organizer hands the pot to the round's beneficiary. Rounds are paid
   * out in order, once every contribution is confirmed; the last payout
   * completes the tontine.
   */
  async recordPayout(
    meta: IdempotentMeta,
    roundId: string,
    input: PaymentInput,
  ): Promise<IdempotentResult<PayoutDto>> {
    const round = await this.deps.prisma.round.findUnique({
      where: { id: roundId },
      select: { tontineId: true },
    });
    if (!round) throw notFound('Round');

    return withTontineLock(this.deps.prisma, round.tontineId, async (tx) => {
      const actor = await requireActor(tx, round.tontineId, meta.userId);
      assertCan(actor, 'payout.record');
      const tontine = await tx.tontine.findUniqueOrThrow({ where: { id: round.tontineId } });

      const request = {
        userId: meta.userId,
        key: meta.idempotencyKey,
        endpoint: 'POST /rounds/:roundId/payout',
        payload: { roundId, ...input },
      };
      return runIdempotent(tx, this.deps.clock, request, async () => {
        assertActive(tontine.status);
        const current = await tx.round.findUniqueOrThrow({
          where: { id: roundId },
          include: { contributions: true, payout: { select: { id: true } } },
        });
        const previous =
          current.number === 1
            ? null
            : await tx.round.findUniqueOrThrow({
                where: { tontineId_number: { tontineId: tontine.id, number: current.number - 1 } },
                select: { payout: { select: { id: true } } },
              });
        const amount = assertCanRecordPayout({
          roundNumber: current.number,
          expectedPot: current.expectedPot,
          alreadyPaidOut: current.payout !== null,
          previousRoundPaidOut: previous?.payout !== null,
          contributions: current.contributions,
        });

        const now = this.deps.clock.now();
        const payout = await tx.payout.create({
          data: {
            roundId,
            amount,
            method: input.method,
            reference: input.reference,
            recordedById: meta.userId,
            paidAt: now,
          },
          include: payoutInclude,
        });
        await this.audit(tx, meta, tontine.id, {
          action: 'PAYOUT_RECORDED',
          entityType: 'Payout',
          entityId: payout.id,
          data: {
            roundId,
            roundNumber: current.number,
            beneficiaryMembershipId: current.beneficiaryId,
            amount,
            method: input.method,
            reference: input.reference,
          },
        });

        const totalRounds = await tx.round.count({ where: { tontineId: tontine.id } });
        if (isLastRound(current.number, totalRounds)) {
          assertTransition(tontine.status, 'COMPLETED');
          await tx.tontine.update({
            where: { id: tontine.id },
            data: { status: 'COMPLETED', completedAt: now },
          });
          await this.audit(tx, meta, tontine.id, {
            action: 'TONTINE_COMPLETED',
            entityType: 'Tontine',
            entityId: tontine.id,
            data: { roundCount: totalRounds },
          });
        }
        return { status: 201, body: toPayoutDto(payout) };
      });
    });
  }

  // ---- Helpers ----------------------------------------------------------------

  /**
   * Resolves the contribution's tontine and locks it. The tontine status is
   * checked by each operation: an idempotent replay must still succeed after
   * the tontine is completed.
   */
  private async onContribution<T>(
    meta: RequestMeta,
    contributionId: string,
    fn: (tx: Tx, actor: Actor, tontine: TontineTerms) => Promise<T>,
  ): Promise<T> {
    const found = await this.deps.prisma.contribution.findUnique({
      where: { id: contributionId },
      select: { round: { select: { tontineId: true } } },
    });
    if (!found) throw notFound('Contribution');
    return this.onTontine(meta, found.round.tontineId, fn);
  }

  private async onDeclaration<T>(
    meta: RequestMeta,
    declarationId: string,
    fn: (tx: Tx, actor: Actor, tontine: TontineTerms) => Promise<T>,
  ): Promise<T> {
    const found = await this.deps.prisma.paymentDeclaration.findUnique({
      where: { id: declarationId },
      select: { contribution: { select: { round: { select: { tontineId: true } } } } },
    });
    if (!found) throw notFound('Declaration');
    return this.onTontine(meta, found.contribution.round.tontineId, fn);
  }

  private onTontine<T>(
    meta: RequestMeta,
    tontineId: string,
    fn: (tx: Tx, actor: Actor, tontine: TontineTerms) => Promise<T>,
  ): Promise<T> {
    return withTontineLock(this.deps.prisma, tontineId, async (tx) => {
      // Non-members get a 404, as if the contribution did not exist.
      const actor = await requireActor(tx, tontineId, meta.userId);
      const tontine = await tx.tontine.findUniqueOrThrow({
        where: { id: tontineId },
        select: { id: true, status: true, gracePeriodDays: true },
      });
      return fn(tx, actor, tontine);
    });
  }

  private loadContribution(tx: Tx, contributionId: string) {
    return tx.contribution.findUniqueOrThrow({
      where: { id: contributionId },
      include: { round: { select: { number: true, dueDate: true } } },
    });
  }

  private loadDeclaration(tx: Tx, declarationId: string) {
    return tx.paymentDeclaration.findUniqueOrThrow({
      where: { id: declarationId },
      include: {
        contribution: {
          select: { status: true, membershipId: true, round: { select: { number: true } } },
        },
      },
    });
  }

  private async contributionDto(
    tx: Tx,
    contributionId: string,
    tontine: TontineTerms,
  ): Promise<ContributionDto> {
    const row = await tx.contribution.findUniqueOrThrow({
      where: { id: contributionId },
      include: contributionInclude,
    });
    return toContributionDto(row, tontine.gracePeriodDays, today(this.deps.clock));
  }

  private audit(
    tx: Tx,
    meta: RequestMeta,
    tontineId: string,
    entry: Pick<AuditEntry, 'action' | 'entityType' | 'entityId'> & { data: JsonValue },
  ) {
    return appendAuditEvent(tx, this.deps.clock, {
      ...entry,
      tontineId,
      actorId: meta.userId,
      requestId: meta.requestId,
    });
  }
}

interface TontineTerms {
  id: string;
  status: 'DRAFT' | 'MEMBERS_LOCKED' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED';
  gracePeriodDays: number;
}
