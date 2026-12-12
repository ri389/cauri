import type { ContributionStatus } from './contribution.js';
import { DomainError } from './errors.js';
import { sumAmounts } from './money.js';

export interface PayoutCheckInput {
  roundNumber: number;
  expectedPot: number;
  alreadyPaidOut: boolean;
  /** Whether the previous round was paid out (true for round 1). */
  previousRoundPaidOut: boolean;
  contributions: readonly { status: ContributionStatus; amountDue: number }[];
}

/**
 * The beneficiary is paid once, in round order, and only when every
 * contribution of the round is confirmed. Returns the amount to pay out.
 */
export function assertCanRecordPayout(input: PayoutCheckInput): number {
  if (input.alreadyPaidOut) {
    throw new DomainError('PAYOUT_ALREADY_RECORDED', 'This round was already paid out', {
      roundNumber: input.roundNumber,
    });
  }
  if (!input.previousRoundPaidOut) {
    throw new DomainError('PREVIOUS_ROUND_NOT_PAID_OUT', 'Rounds must be paid out in order', {
      roundNumber: input.roundNumber,
    });
  }
  const unconfirmed = input.contributions.filter((c) => c.status !== 'CONFIRMED').length;
  if (unconfirmed > 0) {
    throw new DomainError(
      'ROUND_NOT_FULLY_CONFIRMED',
      'Every contribution of the round must be confirmed before the payout',
      { roundNumber: input.roundNumber, unconfirmed },
    );
  }
  const collected = sumAmounts(input.contributions.map((c) => c.amountDue));
  if (collected !== input.expectedPot) {
    throw new DomainError('ROUND_NOT_FULLY_CONFIRMED', 'Collected amount does not match the pot', {
      roundNumber: input.roundNumber,
      collected,
      expectedPot: input.expectedPot,
    });
  }
  return collected;
}

/** The tontine is complete once its last round is paid out. */
export function isLastRound(roundNumber: number, totalRounds: number): boolean {
  return roundNumber === totalRounds;
}
