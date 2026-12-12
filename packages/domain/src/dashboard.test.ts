import { describe, expect, it } from 'vitest';
import { parseCalendarDate } from './calendar-date.js';
import {
  computeMemberStanding,
  computeOverview,
  dueUrgency,
  findCurrentRound,
  summarizeRound,
  type ContributionFact,
  type RoundFact,
} from './dashboard.js';

const d = (value: string) => parseCalendarDate(value);
const today = d('2026-12-12');

/**
 * Three members (a, b, c), 10 000 FCFA monthly, started 2026-10-12:
 * - round 1 (Oct 12): all confirmed, paid out to a
 * - round 2 (Nov 12): a confirmed, b declared, c pending → c is late
 * - round 3 (Dec 14): nothing paid yet, due in 2 days
 */
const rounds: RoundFact[] = [
  {
    number: 1,
    dueDate: d('2026-10-12'),
    beneficiaryMembershipId: 'a',
    expectedPot: 30_000,
    paidOut: true,
  },
  {
    number: 2,
    dueDate: d('2026-11-12'),
    beneficiaryMembershipId: 'b',
    expectedPot: 30_000,
    paidOut: false,
  },
  {
    number: 3,
    dueDate: d('2026-12-14'),
    beneficiaryMembershipId: 'c',
    expectedPot: 30_000,
    paidOut: false,
  },
];

const c = (
  roundNumber: number,
  membershipId: string,
  status: ContributionFact['status'],
): ContributionFact => ({
  roundNumber,
  membershipId,
  amountDue: 10_000,
  status,
});

const contributions: ContributionFact[] = [
  c(1, 'a', 'CONFIRMED'),
  c(1, 'b', 'CONFIRMED'),
  c(1, 'c', 'CONFIRMED'),
  c(2, 'a', 'CONFIRMED'),
  c(2, 'b', 'DECLARED'),
  c(2, 'c', 'PENDING'),
  c(3, 'a', 'PENDING'),
  c(3, 'b', 'PENDING'),
  c(3, 'c', 'PENDING'),
];

describe('dueUrgency', () => {
  it.each([
    ['2026-12-11', 0, 'OVERDUE'],
    ['2026-12-11', 1, 'DUE_TODAY'],
    ['2026-12-12', 0, 'DUE_TODAY'],
    ['2026-12-15', 0, 'DUE_SOON'],
    ['2026-12-16', 0, 'UPCOMING'],
  ] as const)('due %s with %i grace days → %s', (dueDate, grace, expected) => {
    expect(dueUrgency(d(dueDate), grace, today)).toBe(expected);
  });

  it('is DONE once settled', () => {
    expect(dueUrgency(d('2026-01-01'), 0, today, true)).toBe('DONE');
  });
});

describe('summarizeRound', () => {
  it('counts statuses and amounts of a late round', () => {
    expect(summarizeRound(rounds[1] as RoundFact, contributions, 0, today)).toEqual({
      number: 2,
      dueDate: '2026-11-12',
      beneficiaryMembershipId: 'b',
      expectedPot: 30_000,
      collectedAmount: 10_000,
      declaredAmount: 10_000,
      counts: { PENDING: 0, DECLARED: 1, CONFIRMED: 1, LATE: 1 },
      fullyConfirmed: false,
      paidOut: false,
      urgency: 'OVERDUE',
    });
  });

  it('marks a fully confirmed, paid-out round as done', () => {
    const summary = summarizeRound(rounds[0] as RoundFact, contributions, 0, today);
    expect(summary.fullyConfirmed).toBe(true);
    expect(summary.urgency).toBe('DONE');
    expect(summary.collectedAmount).toBe(30_000);
  });

  it('is not fully confirmed without contributions', () => {
    expect(summarizeRound(rounds[0] as RoundFact, [], 0, today).fullyConfirmed).toBe(false);
  });
});

describe('findCurrentRound', () => {
  it('returns the first round not paid out, whatever the input order', () => {
    expect(findCurrentRound([...rounds].reverse())?.number).toBe(2);
    expect(findCurrentRound(rounds.map((r) => ({ ...r, paidOut: true })))).toBeNull();
  });
});

describe('computeOverview', () => {
  it('aggregates the dashboard figures', () => {
    const overview = computeOverview(rounds, contributions, 0, today);
    expect(overview).toMatchObject({
      nextBeneficiaryMembershipId: 'b',
      totalCollected: 40_000,
      totalExpected: 90_000,
      roundsPaidOut: 1,
      roundsTotal: 3,
      lateContributionCount: 1,
      lateAmount: 10_000,
    });
    expect(overview.currentRound?.number).toBe(2);
  });

  it('handles a finished tontine', () => {
    const done = rounds.map((r) => ({ ...r, paidOut: true }));
    const overview = computeOverview(done, contributions, 0, today);
    expect(overview.currentRound).toBeNull();
    expect(overview.nextBeneficiaryMembershipId).toBeNull();
  });

  it('ignores contributions of unknown rounds', () => {
    const overview = computeOverview(rounds, [...contributions, c(9, 'a', 'PENDING')], 0, today);
    expect(overview.lateContributionCount).toBe(1);
  });
});

describe('computeMemberStanding', () => {
  it('describes a member who is up to date and already paid out', () => {
    expect(computeMemberStanding('a', rounds, contributions, 0, today)).toEqual({
      membershipId: 'a',
      payoutRoundNumber: 1,
      hasReceivedPayout: true,
      confirmedCount: 2,
      confirmedAmount: 20_000,
      declaredCount: 0,
      lateCount: 0,
      lateAmount: 0,
      dueCount: 2,
      upToDate: true,
    });
  });

  it('describes a late member waiting for their turn', () => {
    expect(computeMemberStanding('c', rounds, contributions, 0, today)).toMatchObject({
      payoutRoundNumber: 3,
      hasReceivedPayout: false,
      confirmedCount: 1,
      lateCount: 1,
      lateAmount: 10_000,
      upToDate: false,
    });
  });

  it('does not count a pending declaration as late', () => {
    expect(computeMemberStanding('b', rounds, contributions, 0, today)).toMatchObject({
      declaredCount: 1,
      lateCount: 0,
      upToDate: true,
    });
  });

  it('handles someone outside the payout order', () => {
    expect(computeMemberStanding('z', rounds, contributions, 0, today)).toMatchObject({
      payoutRoundNumber: null,
      hasReceivedPayout: false,
      dueCount: 0,
    });
  });
});
