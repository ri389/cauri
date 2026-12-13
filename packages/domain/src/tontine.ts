import { compareDates, type CalendarDate } from './calendar-date.js';
import { MAX_GRACE_PERIOD_DAYS } from './constants.js';
import { DomainError } from './errors.js';
import { assertContributionAmount, assertMemberCount, computePot } from './money.js';
import { generateSchedule, shortestPeriodDays, type Frequency } from './schedule.js';

export const TONTINE_STATUSES = [
  'DRAFT',
  'MEMBERS_LOCKED',
  'ACTIVE',
  'COMPLETED',
  'CANCELLED',
] as const;
export type TontineStatus = (typeof TONTINE_STATUSES)[number];

export const PAYOUT_ORDER_MODES = ['MANUAL', 'RANDOM_DRAW'] as const;
export type PayoutOrderMode = (typeof PAYOUT_ORDER_MODES)[number];

/**
 * Lifecycle: DRAFT → MEMBERS_LOCKED → ACTIVE → COMPLETED.
 * Locking can be undone until the start; cancellation is only possible
 * before the start (money has not moved yet).
 */
const TRANSITIONS: Readonly<Record<TontineStatus, readonly TontineStatus[]>> = {
  DRAFT: ['MEMBERS_LOCKED', 'CANCELLED'],
  MEMBERS_LOCKED: ['DRAFT', 'ACTIVE', 'CANCELLED'],
  ACTIVE: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
};

export function canTransition(from: TontineStatus, to: TontineStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export function assertTransition(from: TontineStatus, to: TontineStatus): void {
  if (!canTransition(from, to)) {
    throw new DomainError(
      'INVALID_STATUS_TRANSITION',
      `A tontine cannot go from ${from} to ${to}`,
      { from, to },
    );
  }
}

export function assertOpenForJoining(status: TontineStatus): void {
  if (status !== 'DRAFT') {
    throw new DomainError(
      'TONTINE_NOT_OPEN_FOR_JOINING',
      'Members can only join or leave before the member list is locked',
      { status },
    );
  }
}

export function assertActive(status: TontineStatus): void {
  if (status !== 'ACTIVE') {
    throw new DomainError('TONTINE_NOT_ACTIVE', 'This action requires an active tontine', {
      status,
    });
  }
}

/**
 * The grace period is at most MAX_GRACE_PERIOD_DAYS, and shorter than the time
 * between two rounds: a contribution is late before the next one is due.
 */
export function assertGracePeriod(days: number, frequency: Frequency): void {
  const max = Math.min(MAX_GRACE_PERIOD_DAYS, shortestPeriodDays(frequency) - 1);
  if (!Number.isSafeInteger(days) || days < 0 || days > max) {
    throw new DomainError(
      'INVALID_GRACE_PERIOD',
      `Grace period must be between 0 and ${max} days`,
      {
        days,
        max,
      },
    );
  }
}

export function assertStartDateNotPast(startDate: CalendarDate, today: CalendarDate): void {
  if (compareDates(startDate, today) < 0) {
    throw new DomainError('START_DATE_IN_PAST', 'The start date cannot be in the past', {
      startDate,
      today,
    });
  }
}

export type TontineEditableField =
  'name' | 'contributionAmount' | 'frequency' | 'startDate' | 'gracePeriodDays' | 'payoutOrderMode';

/**
 * - DRAFT: everything can change.
 * - MEMBERS_LOCKED: everything except the order mode (a draw may be committed).
 * - ACTIVE: only the name; financial terms are frozen once money moves.
 * - COMPLETED / CANCELLED: read-only.
 */
export function assertFieldsEditable(
  status: TontineStatus,
  fields: readonly TontineEditableField[],
): void {
  if (status === 'COMPLETED' || status === 'CANCELLED') {
    throw new DomainError('TONTINE_NOT_EDITABLE', `A ${status} tontine cannot be modified`, {
      status,
    });
  }
  const allowed: readonly TontineEditableField[] =
    status === 'ACTIVE'
      ? ['name']
      : status === 'MEMBERS_LOCKED'
        ? ['name', 'contributionAmount', 'frequency', 'startDate', 'gracePeriodDays']
        : [
            'name',
            'contributionAmount',
            'frequency',
            'startDate',
            'gracePeriodDays',
            'payoutOrderMode',
          ];
  const locked = fields.filter((field) => !allowed.includes(field));
  if (locked.length > 0) {
    throw new DomainError(
      'FIELD_LOCKED',
      `These fields can no longer be modified: ${locked.join(', ')}`,
      {
        status,
        fields: locked,
      },
    );
  }
}

/** A manual payout order must be a permutation of the active members. */
export function assertValidPayoutOrder(
  memberIds: readonly string[],
  order: readonly string[],
): void {
  const members = new Set(memberIds);
  const seen = new Set<string>();
  const invalid =
    order.length !== members.size ||
    order.some((id) => {
      const bad = !members.has(id) || seen.has(id);
      seen.add(id);
      return bad;
    });
  if (invalid) {
    throw new DomainError(
      'INVALID_PAYOUT_ORDER',
      'The payout order must list every member exactly once',
      { expectedCount: members.size, receivedCount: order.length },
    );
  }
}

export interface RoundPlan {
  number: number;
  dueDate: CalendarDate;
  beneficiaryMembershipId: string;
  expectedPot: number;
  contributions: { membershipId: string; amountDue: number }[];
}

/**
 * Everything generated when a tontine starts: one round per member, in payout
 * order, and one contribution per member per round (beneficiary included).
 */
export function planRounds(input: {
  startDate: CalendarDate;
  frequency: Frequency;
  contributionAmount: number;
  payoutOrder: readonly string[];
}): RoundPlan[] {
  const { startDate, frequency, contributionAmount, payoutOrder } = input;
  assertContributionAmount(contributionAmount);
  assertMemberCount(payoutOrder.length);
  assertValidPayoutOrder(payoutOrder, payoutOrder);
  const pot = computePot(contributionAmount, payoutOrder.length);
  return generateSchedule(startDate, frequency, payoutOrder.length).map((round, index) => ({
    number: round.number,
    dueDate: round.dueDate,
    beneficiaryMembershipId: payoutOrder[index] as string,
    expectedPot: pot,
    contributions: payoutOrder.map((membershipId) => ({
      membershipId,
      amountDue: contributionAmount,
    })),
  }));
}
