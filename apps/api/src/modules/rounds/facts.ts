import type { RoundSummary as RoundSummaryDto } from '@cauri/contracts';
import {
  computeMemberStanding,
  summarizeRound,
  type CalendarDate,
  type ContributionFact,
  type MemberStanding,
  type RoundFact,
} from '@cauri/domain';
import type { Prisma } from '../../generated/prisma/client.js';
import type { Tx } from '../../db/transactions.js';
import { toCalendarDate } from '../../lib/dates.js';

const roundFactsInclude = {
  beneficiary: { select: { id: true, user: { select: { displayName: true } } } },
  payout: { select: { id: true } },
  contributions: { select: { membershipId: true, amountDue: true, status: true } },
} satisfies Prisma.RoundInclude;

type RoundFactsRow = Prisma.RoundGetPayload<{ include: typeof roundFactsInclude }>;

/**
 * Everything the read side computes from: the rounds and contributions of a
 * tontine, as plain facts for the pure functions of `@cauri/domain`.
 */
export interface TontineFacts {
  rows: RoundFactsRow[];
  rounds: RoundFact[];
  contributions: ContributionFact[];
}

export async function loadTontineFacts(db: Tx, tontineId: string): Promise<TontineFacts> {
  const rows = await db.round.findMany({
    where: { tontineId },
    orderBy: { number: 'asc' },
    include: roundFactsInclude,
  });
  return {
    rows,
    rounds: rows.map(toRoundFact),
    contributions: rows.flatMap((row) =>
      row.contributions.map((c) => ({
        roundNumber: row.number,
        membershipId: c.membershipId,
        amountDue: c.amountDue,
        status: c.status,
      })),
    ),
  };
}

function toRoundFact(row: RoundFactsRow): RoundFact {
  return {
    number: row.number,
    dueDate: toCalendarDate(row.dueDate),
    beneficiaryMembershipId: row.beneficiaryId,
    expectedPot: row.expectedPot,
    paidOut: row.payout !== null,
  };
}

export function toRoundSummaryDto(
  row: RoundFactsRow,
  facts: TontineFacts,
  gracePeriodDays: number,
  today: CalendarDate,
): RoundSummaryDto {
  const summary = summarizeRound(toRoundFact(row), facts.contributions, gracePeriodDays, today);
  return {
    id: row.id,
    number: summary.number,
    dueDate: summary.dueDate,
    beneficiary: {
      membershipId: row.beneficiary.id,
      displayName: row.beneficiary.user.displayName,
    },
    expectedPot: summary.expectedPot,
    collectedAmount: summary.collectedAmount,
    declaredAmount: summary.declaredAmount,
    counts: summary.counts,
    fullyConfirmed: summary.fullyConfirmed,
    paidOut: summary.paidOut,
    urgency: summary.urgency,
  };
}

/** Standing of a member, or null before the tontine starts (no rounds yet). */
export function standingOf(
  membershipId: string,
  facts: TontineFacts,
  gracePeriodDays: number,
  today: CalendarDate,
): Omit<MemberStanding, 'membershipId'> | null {
  if (facts.rounds.length === 0) return null;
  const { membershipId: _id, ...standing } = computeMemberStanding(
    membershipId,
    facts.rounds,
    facts.contributions,
    gracePeriodDays,
    today,
  );
  return standing;
}
