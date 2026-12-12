import { describe, expect, it } from 'vitest';
import { DomainError } from './errors.js';
import { assertContributionAmount, assertMemberCount, computePot, sumAmounts } from './money.js';

const codeOf = (fn: () => unknown) => {
  try {
    fn();
  } catch (error) {
    return error instanceof DomainError ? error.code : 'NOT_A_DOMAIN_ERROR';
  }
  return 'NO_ERROR';
};

describe('money', () => {
  it('accepts whole FCFA amounts within bounds', () => {
    expect(() => {
      assertContributionAmount(500);
    }).not.toThrow();
    expect(() => {
      assertContributionAmount(5_000_000);
    }).not.toThrow();
  });

  it.each([499, 5_000_001, 1000.5, Number.NaN, Number.POSITIVE_INFINITY, -1000])(
    'rejects %d as a contribution amount',
    (amount) => {
      expect(
        codeOf(() => {
          assertContributionAmount(amount);
        }),
      ).toBe('INVALID_AMOUNT');
    },
  );

  it('bounds the member count', () => {
    expect(
      codeOf(() => {
        assertMemberCount(1);
      }),
    ).toBe('NOT_ENOUGH_MEMBERS');
    expect(
      codeOf(() => {
        assertMemberCount(2.5);
      }),
    ).toBe('NOT_ENOUGH_MEMBERS');
    expect(
      codeOf(() => {
        assertMemberCount(101);
      }),
    ).toBe('TOO_MANY_MEMBERS');
    expect(
      codeOf(() => {
        assertMemberCount(100);
      }),
    ).toBe('NO_ERROR');
  });

  it('computes the pot: every member contributes, beneficiary included', () => {
    expect(computePot(10_000, 12)).toBe(120_000);
    // The largest possible pot still fits in a 32-bit signed integer (Postgres int4).
    expect(computePot(5_000_000, 100)).toBeLessThan(2 ** 31);
  });

  it('sums integer amounts only', () => {
    expect(sumAmounts([])).toBe(0);
    expect(sumAmounts([1000, 2500])).toBe(3500);
    expect(codeOf(() => sumAmounts([1000, 0.1]))).toBe('INVALID_AMOUNT');
  });
});
