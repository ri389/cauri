import {
  MAX_CONTRIBUTION_FCFA,
  MAX_MEMBERS,
  MIN_CONTRIBUTION_FCFA,
  MIN_MEMBERS,
} from './constants.js';
import { DomainError } from './errors.js';

/**
 * Money is always an integer number of FCFA. Floating-point values are
 * rejected everywhere: XOF has no cents and rounding errors are unacceptable.
 */
export function assertContributionAmount(amount: number): void {
  if (!Number.isSafeInteger(amount)) {
    throw new DomainError('INVALID_AMOUNT', 'Contribution amount must be a whole number of FCFA', {
      amount,
    });
  }
  if (amount < MIN_CONTRIBUTION_FCFA || amount > MAX_CONTRIBUTION_FCFA) {
    throw new DomainError(
      'INVALID_AMOUNT',
      `Contribution amount must be between ${MIN_CONTRIBUTION_FCFA} and ${MAX_CONTRIBUTION_FCFA} FCFA`,
      { amount, min: MIN_CONTRIBUTION_FCFA, max: MAX_CONTRIBUTION_FCFA },
    );
  }
}

export function assertMemberCount(count: number): void {
  if (!Number.isSafeInteger(count) || count < MIN_MEMBERS) {
    throw new DomainError('NOT_ENOUGH_MEMBERS', `A tontine needs at least ${MIN_MEMBERS} members`, {
      count,
      min: MIN_MEMBERS,
    });
  }
  if (count > MAX_MEMBERS) {
    throw new DomainError('TOO_MANY_MEMBERS', `A tontine accepts at most ${MAX_MEMBERS} members`, {
      count,
      max: MAX_MEMBERS,
    });
  }
}

/** Every member (beneficiary included) contributes each round: pot = amount × members. */
export function computePot(contributionAmount: number, memberCount: number): number {
  assertContributionAmount(contributionAmount);
  assertMemberCount(memberCount);
  return contributionAmount * memberCount;
}

export function sumAmounts(amounts: readonly number[]): number {
  let total = 0;
  for (const amount of amounts) {
    if (!Number.isSafeInteger(amount)) {
      throw new DomainError('INVALID_AMOUNT', 'Amounts must be whole numbers of FCFA', { amount });
    }
    total += amount;
  }
  return total;
}
