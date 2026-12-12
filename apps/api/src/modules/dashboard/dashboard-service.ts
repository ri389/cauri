import type { MyDashboard, MyDue, TontineDashboard } from '@cauri/contracts';
import { assertCan, computeOverview, displayStatus, dueUrgency } from '@cauri/domain';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { requireActor } from '../../db/transactions.js';
import { today, type Clock } from '../../lib/clock.js';
import { toCalendarDate } from '../../lib/dates.js';
import { loadTontineFacts, standingOf } from '../rounds/facts.js';
import { roundDetail } from '../rounds/round-service.js';
import { tontineInclude, toTontineDto } from '../tontines/mappers.js';

/** Upper bound of the cross-tontine "what I owe" list. */
export const MY_DUES_LIMIT = 50;

/** Screens that need several resources at once: one request on slow networks. */
export class DashboardService {
  constructor(private readonly deps: { prisma: PrismaClient; clock: Clock }) {}

  async tontineDashboard(userId: string, tontineId: string): Promise<TontineDashboard> {
    const { prisma, clock } = this.deps;
    const actor = await requireActor(prisma, tontineId, userId);
    assertCan(actor, 'tontine.view');
    const day = today(clock);
    const [row, facts] = await Promise.all([
      prisma.tontine.findUniqueOrThrow({ where: { id: tontineId }, include: tontineInclude }),
      loadTontineFacts(prisma, tontineId),
    ]);
    const grace = row.gracePeriodDays;
    const overview = computeOverview(facts.rounds, facts.contributions, grace, day);
    const currentRow = overview.currentRound
      ? facts.rows.find((r) => r.number === overview.currentRound?.number)
      : undefined;
    const pendingReviewCount =
      actor.role === 'ORGANIZER'
        ? await prisma.paymentDeclaration.count({
            where: { status: 'SUBMITTED', contribution: { round: { tontineId } } },
          })
        : 0;

    return {
      tontine: toTontineDto(row, actor),
      currentRound: currentRow ? await roundDetail(prisma, currentRow.id, facts, grace, day) : null,
      nextBeneficiary: currentRow
        ? {
            membershipId: currentRow.beneficiary.id,
            displayName: currentRow.beneficiary.user.displayName,
          }
        : null,
      totals: {
        collected: overview.totalCollected,
        expected: overview.totalExpected,
        roundsPaidOut: overview.roundsPaidOut,
        roundsTotal: overview.roundsTotal,
        lateContributionCount: overview.lateContributionCount,
        lateAmount: overview.lateAmount,
      },
      myStanding: standingOf(actor.membershipId, facts, grace, day),
      pendingReviewCount,
    };
  }

  /** What I owe across all my running tontines, and what waits for my review. */
  async myDashboard(userId: string): Promise<MyDashboard> {
    const { prisma, clock } = this.deps;
    const day = today(clock);
    const [contributions, reviews] = await Promise.all([
      prisma.contribution.findMany({
        where: {
          status: { not: 'CONFIRMED' },
          membership: { userId, status: 'ACTIVE' },
          round: { tontine: { status: 'ACTIVE' } },
        },
        include: {
          round: {
            select: {
              id: true,
              number: true,
              dueDate: true,
              tontine: { select: { id: true, name: true, gracePeriodDays: true } },
            },
          },
        },
        orderBy: [{ round: { dueDate: 'asc' } }, { round: { number: 'asc' } }],
        take: MY_DUES_LIMIT,
      }),
      // Few declarations wait at any time: counting them in memory is cheap.
      prisma.paymentDeclaration.findMany({
        where: {
          status: 'SUBMITTED',
          contribution: {
            round: {
              tontine: {
                status: 'ACTIVE',
                memberships: { some: { userId, role: 'ORGANIZER', status: 'ACTIVE' } },
              },
            },
          },
        },
        select: {
          contribution: {
            select: { round: { select: { tontine: { select: { id: true, name: true } } } } },
          },
        },
      }),
    ]);

    const dues = contributions.map((c): MyDue => {
      const dueDate = toCalendarDate(c.round.dueDate);
      const grace = c.round.tontine.gracePeriodDays;
      return {
        contributionId: c.id,
        tontineId: c.round.tontine.id,
        tontineName: c.round.tontine.name,
        roundId: c.round.id,
        roundNumber: c.round.number,
        dueDate,
        amountDue: c.amountDue,
        displayStatus: displayStatus({ status: c.status, dueDate }, grace, day),
        urgency: dueUrgency(dueDate, grace, day),
      };
    });
    const pendingByTontine = new Map<string, MyDashboard['pendingReviews'][number]>();
    for (const { contribution } of reviews) {
      const { id, name } = contribution.round.tontine;
      const entry = pendingByTontine.get(id) ?? { tontineId: id, tontineName: name, count: 0 };
      entry.count += 1;
      pendingByTontine.set(id, entry);
    }
    const pendingReviews = [...pendingByTontine.values()];
    return { dues, pendingReviews };
  }
}
