import { daysBetween, type CalendarDate } from './calendar-date.js';
import { DUE_SOON_DAYS } from './constants.js';
import {
  displayStatus,
  isPastDue,
  type ContributionDisplayStatus,
  type ContributionStatus,
} from './contribution.js';
import { sumAmounts } from './money.js';

export interface RoundFact {
  number: number;
  dueDate: CalendarDate;
  beneficiaryMembershipId: string;
  expectedPot: number;
  paidOut: boolean;
}

export interface ContributionFact {
  roundNumber: number;
  membershipId: string;
  amountDue: number;
  status: ContributionStatus;
}

/** How urgently a due date must catch the eye. */
export type Urgency = 'DONE' | 'OVERDUE' | 'DUE_TODAY' | 'DUE_SOON' | 'UPCOMING';

export function dueUrgency(
  dueDate: CalendarDate,
  gracePeriodDays: number,
  today: CalendarDate,
  done = false,
): Urgency {
  if (done) return 'DONE';
  if (isPastDue(dueDate, gracePeriodDays, today)) return 'OVERDUE';
  const daysLeft = daysBetween(today, dueDate);
  if (daysLeft <= 0) return 'DUE_TODAY';
  return daysLeft <= DUE_SOON_DAYS ? 'DUE_SOON' : 'UPCOMING';
}

export interface RoundSummary {
  number: number;
  dueDate: CalendarDate;
  beneficiaryMembershipId: string;
  expectedPot: number;
  collectedAmount: number;
  declaredAmount: number;
  counts: Record<ContributionDisplayStatus, number>;
  fullyConfirmed: boolean;
  paidOut: boolean;
  urgency: Urgency;
}

export function summarizeRound(
  round: RoundFact,
  contributions: readonly ContributionFact[],
  gracePeriodDays: number,
  today: CalendarDate,
): RoundSummary {
  const own = contributions.filter((c) => c.roundNumber === round.number);
  const counts: Record<ContributionDisplayStatus, number> = {
    PENDING: 0,
    DECLARED: 0,
    CONFIRMED: 0,
    LATE: 0,
  };
  for (const c of own) {
    counts[displayStatus({ status: c.status, dueDate: round.dueDate }, gracePeriodDays, today)]++;
  }
  const amountOf = (status: ContributionStatus) =>
    sumAmounts(own.filter((c) => c.status === status).map((c) => c.amountDue));
  const fullyConfirmed = own.length > 0 && counts.CONFIRMED === own.length;
  return {
    number: round.number,
    dueDate: round.dueDate,
    beneficiaryMembershipId: round.beneficiaryMembershipId,
    expectedPot: round.expectedPot,
    collectedAmount: amountOf('CONFIRMED'),
    declaredAmount: amountOf('DECLARED'),
    counts,
    fullyConfirmed,
    paidOut: round.paidOut,
    // A round needs attention until its beneficiary is paid.
    urgency: dueUrgency(round.dueDate, gracePeriodDays, today, round.paidOut),
  };
}

/** The current round is the first one whose beneficiary is not paid yet. */
export function findCurrentRound<T extends Pick<RoundFact, 'number' | 'paidOut'>>(
  rounds: readonly T[],
): T | null {
  return [...rounds].sort((a, b) => a.number - b.number).find((r) => !r.paidOut) ?? null;
}

export interface TontineOverview {
  currentRound: RoundSummary | null;
  nextBeneficiaryMembershipId: string | null;
  totalCollected: number;
  totalExpected: number;
  roundsPaidOut: number;
  roundsTotal: number;
  lateContributionCount: number;
  lateAmount: number;
}

export function computeOverview(
  rounds: readonly RoundFact[],
  contributions: readonly ContributionFact[],
  gracePeriodDays: number,
  today: CalendarDate,
): TontineOverview {
  const current = findCurrentRound(rounds);
  const dueDateByRound = new Map(rounds.map((r) => [r.number, r.dueDate]));
  const late = contributions.filter((c) => {
    const dueDate = dueDateByRound.get(c.roundNumber);
    return (
      dueDate !== undefined &&
      displayStatus({ status: c.status, dueDate }, gracePeriodDays, today) === 'LATE'
    );
  });
  return {
    currentRound: current && summarizeRound(current, contributions, gracePeriodDays, today),
    nextBeneficiaryMembershipId: current?.beneficiaryMembershipId ?? null,
    totalCollected: sumAmounts(
      contributions.filter((c) => c.status === 'CONFIRMED').map((c) => c.amountDue),
    ),
    totalExpected: sumAmounts(rounds.map((r) => r.expectedPot)),
    roundsPaidOut: rounds.filter((r) => r.paidOut).length,
    roundsTotal: rounds.length,
    lateContributionCount: late.length,
    lateAmount: sumAmounts(late.map((c) => c.amountDue)),
  };
}

export interface MemberStanding {
  membershipId: string;
  payoutRoundNumber: number | null;
  hasReceivedPayout: boolean;
  confirmedCount: number;
  confirmedAmount: number;
  declaredCount: number;
  lateCount: number;
  lateAmount: number;
  /** Contributions whose due date has passed (or is today), whatever their status. */
  dueCount: number;
  upToDate: boolean;
}

export function computeMemberStanding(
  membershipId: string,
  rounds: readonly RoundFact[],
  contributions: readonly ContributionFact[],
  gracePeriodDays: number,
  today: CalendarDate,
): MemberStanding {
  const dueDateByRound = new Map(rounds.map((r) => [r.number, r.dueDate]));
  const own = contributions.flatMap((c) => {
    const dueDate = dueDateByRound.get(c.roundNumber);
    return c.membershipId === membershipId && dueDate !== undefined ? [{ ...c, dueDate }] : [];
  });
  const withStatus = own.map((c) => ({
    ...c,
    display: displayStatus(c, gracePeriodDays, today),
  }));
  const late = withStatus.filter((c) => c.display === 'LATE');
  const confirmed = withStatus.filter((c) => c.display === 'CONFIRMED');
  const payoutRound = rounds.find((r) => r.beneficiaryMembershipId === membershipId);
  return {
    membershipId,
    payoutRoundNumber: payoutRound?.number ?? null,
    hasReceivedPayout: payoutRound?.paidOut ?? false,
    confirmedCount: confirmed.length,
    confirmedAmount: sumAmounts(confirmed.map((c) => c.amountDue)),
    declaredCount: withStatus.filter((c) => c.display === 'DECLARED').length,
    lateCount: late.length,
    lateAmount: sumAmounts(late.map((c) => c.amountDue)),
    dueCount: own.filter((c) => daysBetween(today, c.dueDate) <= 0).length,
    upToDate: late.length === 0,
  };
}
