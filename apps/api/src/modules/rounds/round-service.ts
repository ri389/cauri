import type { PendingDeclarationList, RoundDetail, RoundList } from '@cauri/contracts';
import { assertCan, type CalendarDate } from '@cauri/domain';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { requireActor, type Tx } from '../../db/transactions.js';
import { notFound } from '../../lib/api-error.js';
import { today, type Clock } from '../../lib/clock.js';
import {
  contributionInclude,
  declarationInclude,
  payoutInclude,
  toContributionDto,
  toDeclarationDto,
  toPayoutDto,
} from '../payments/mappers.js';
import { toCalendarDate } from '../../lib/dates.js';
import { loadTontineFacts, toRoundSummaryDto, type TontineFacts } from './facts.js';

/**
 * Read side of rounds. Every member sees every contribution: transparency
 * between members is what makes a tontine trustworthy.
 */
export class RoundService {
  constructor(private readonly deps: { prisma: PrismaClient; clock: Clock }) {}

  async listRounds(userId: string, tontineId: string): Promise<RoundList> {
    const { prisma, clock } = this.deps;
    assertCan(await requireActor(prisma, tontineId, userId), 'tontine.view');
    const tontine = await prisma.tontine.findUniqueOrThrow({
      where: { id: tontineId },
      select: { gracePeriodDays: true },
    });
    const facts = await loadTontineFacts(prisma, tontineId);
    const day = today(clock);
    return {
      items: facts.rows.map((row) => toRoundSummaryDto(row, facts, tontine.gracePeriodDays, day)),
    };
  }

  /** Declarations waiting for the organizer's review, oldest first. */
  async pendingDeclarations(userId: string, tontineId: string): Promise<PendingDeclarationList> {
    const { prisma } = this.deps;
    assertCan(await requireActor(prisma, tontineId, userId), 'declaration.review');
    const rows = await prisma.paymentDeclaration.findMany({
      where: { status: 'SUBMITTED', contribution: { round: { tontineId } } },
      include: {
        ...declarationInclude,
        contribution: {
          select: {
            membership: { select: { id: true, user: { select: { displayName: true } } } },
            round: { select: { id: true, number: true, dueDate: true } },
          },
        },
      },
      orderBy: [{ declaredAt: 'asc' }, { id: 'asc' }],
    });
    return {
      items: rows.map((row) => ({
        declaration: toDeclarationDto(row),
        roundId: row.contribution.round.id,
        roundNumber: row.contribution.round.number,
        dueDate: toCalendarDate(row.contribution.round.dueDate),
        membershipId: row.contribution.membership.id,
        displayName: row.contribution.membership.user.displayName,
      })),
    };
  }

  async getRound(userId: string, roundId: string): Promise<RoundDetail> {
    const { prisma, clock } = this.deps;
    const round = await prisma.round.findUnique({
      where: { id: roundId },
      select: { tontineId: true, tontine: { select: { gracePeriodDays: true } } },
    });
    if (!round) throw notFound('Round');
    // Non-members get the same 404 as for a round that does not exist.
    assertCan(await requireActor(prisma, round.tontineId, userId), 'tontine.view');
    const facts = await loadTontineFacts(prisma, round.tontineId);
    return roundDetail(prisma, roundId, facts, round.tontine.gracePeriodDays, today(clock));
  }
}

/** A round with its contributions (in payout order) and its payout. */
export async function roundDetail(
  db: Tx,
  roundId: string,
  facts: TontineFacts,
  gracePeriodDays: number,
  day: CalendarDate,
): Promise<RoundDetail> {
  const row = facts.rows.find((r) => r.id === roundId);
  if (!row) throw notFound('Round');
  const [contributions, payout] = await Promise.all([
    db.contribution.findMany({
      where: { roundId },
      include: contributionInclude,
      orderBy: { membership: { payoutPosition: 'asc' } },
    }),
    db.payout.findUnique({ where: { roundId }, include: payoutInclude }),
  ]);
  return {
    ...toRoundSummaryDto(row, facts, gracePeriodDays, day),
    contributions: contributions.map((c) => toContributionDto(c, gracePeriodDays, day)),
    payout: payout && toPayoutDto(payout),
  };
}
