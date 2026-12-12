import { describe, expect, it } from 'vitest';
import type { DomainError } from './errors.js';
import { assertCanRecordPayout, isLastRound, type PayoutCheckInput } from './payout.js';

const confirmed = { status: 'CONFIRMED' as const, amountDue: 10_000 };

const valid: PayoutCheckInput = {
  roundNumber: 2,
  expectedPot: 30_000,
  alreadyPaidOut: false,
  previousRoundPaidOut: true,
  contributions: [confirmed, confirmed, confirmed],
};

const codeOf = (fn: () => unknown) => {
  try {
    fn();
  } catch (error) {
    return (error as DomainError).code;
  }
  return null;
};

describe('assertCanRecordPayout', () => {
  it('returns the full pot when every contribution is confirmed', () => {
    expect(assertCanRecordPayout(valid)).toBe(30_000);
  });

  it('refuses a second payout', () => {
    expect(codeOf(() => assertCanRecordPayout({ ...valid, alreadyPaidOut: true }))).toBe(
      'PAYOUT_ALREADY_RECORDED',
    );
  });

  it('enforces round order', () => {
    expect(codeOf(() => assertCanRecordPayout({ ...valid, previousRoundPaidOut: false }))).toBe(
      'PREVIOUS_ROUND_NOT_PAID_OUT',
    );
  });

  it('refuses while a contribution is not confirmed', () => {
    const contributions = [
      confirmed,
      confirmed,
      { status: 'DECLARED' as const, amountDue: 10_000 },
    ];
    expect(codeOf(() => assertCanRecordPayout({ ...valid, contributions }))).toBe(
      'ROUND_NOT_FULLY_CONFIRMED',
    );
  });

  it('refuses when the collected amount differs from the pot', () => {
    expect(codeOf(() => assertCanRecordPayout({ ...valid, expectedPot: 40_000 }))).toBe(
      'ROUND_NOT_FULLY_CONFIRMED',
    );
  });

  it('detects the last round', () => {
    expect(isLastRound(3, 3)).toBe(true);
    expect(isLastRound(2, 3)).toBe(false);
  });
});
