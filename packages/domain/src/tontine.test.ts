import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parseCalendarDate } from './calendar-date.js';
import { DomainError, type DomainErrorCode } from './errors.js';
import { FREQUENCY_UNITS } from './schedule.js';
import {
  assertActive,
  assertFieldsEditable,
  assertGracePeriod,
  assertOpenForJoining,
  assertStartDateNotPast,
  assertTransition,
  assertValidPayoutOrder,
  canTransition,
  planRounds,
  TONTINE_STATUSES,
  type TontineStatus,
} from './tontine.js';

const d = (value: string) => parseCalendarDate(value);

function expectCode(fn: () => unknown, code: DomainErrorCode) {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe(code);
    return;
  }
  throw new Error(`Expected ${code} to be thrown`);
}

describe('lifecycle transitions', () => {
  it.each<[TontineStatus, TontineStatus]>([
    ['DRAFT', 'MEMBERS_LOCKED'],
    ['DRAFT', 'CANCELLED'],
    ['MEMBERS_LOCKED', 'DRAFT'],
    ['MEMBERS_LOCKED', 'ACTIVE'],
    ['MEMBERS_LOCKED', 'CANCELLED'],
    ['ACTIVE', 'COMPLETED'],
  ])('allows %s → %s', (from, to) => {
    expect(canTransition(from, to)).toBe(true);
    expect(() => {
      assertTransition(from, to);
    }).not.toThrow();
  });

  it('allows nothing else', () => {
    const allowed = new Set([
      'DRAFT>MEMBERS_LOCKED',
      'DRAFT>CANCELLED',
      'MEMBERS_LOCKED>DRAFT',
      'MEMBERS_LOCKED>ACTIVE',
      'MEMBERS_LOCKED>CANCELLED',
      'ACTIVE>COMPLETED',
    ]);
    for (const from of TONTINE_STATUSES) {
      for (const to of TONTINE_STATUSES) {
        if (allowed.has(`${from}>${to}`)) continue;
        expect(canTransition(from, to)).toBe(false);
        expectCode(() => {
          assertTransition(from, to);
        }, 'INVALID_STATUS_TRANSITION');
      }
    }
  });

  it('only lets people join a draft, and only acts on an active tontine', () => {
    expect(() => {
      assertOpenForJoining('DRAFT');
    }).not.toThrow();
    expectCode(() => {
      assertOpenForJoining('MEMBERS_LOCKED');
    }, 'TONTINE_NOT_OPEN_FOR_JOINING');
    expect(() => {
      assertActive('ACTIVE');
    }).not.toThrow();
    expectCode(() => {
      assertActive('COMPLETED');
    }, 'TONTINE_NOT_ACTIVE');
  });
});

describe('settings validation', () => {
  it('bounds the grace period', () => {
    const monthly = { unit: 'MONTH', interval: 1 } as const;
    expect(() => {
      assertGracePeriod(0, monthly);
    }).not.toThrow();
    expect(() => {
      assertGracePeriod(14, monthly);
    }).not.toThrow();
    expectCode(() => {
      assertGracePeriod(15, monthly);
    }, 'INVALID_GRACE_PERIOD');
    expectCode(() => {
      assertGracePeriod(-1, monthly);
    }, 'INVALID_GRACE_PERIOD');
    expectCode(() => {
      assertGracePeriod(1.5, monthly);
    }, 'INVALID_GRACE_PERIOD');
  });

  it('keeps the grace period shorter than the time between two rounds', () => {
    expect(() => {
      assertGracePeriod(0, { unit: 'DAY', interval: 1 });
    }).not.toThrow();
    expectCode(() => {
      assertGracePeriod(1, { unit: 'DAY', interval: 1 });
    }, 'INVALID_GRACE_PERIOD');
    expect(() => {
      assertGracePeriod(4, { unit: 'DAY', interval: 5 });
    }).not.toThrow();
    expectCode(() => {
      assertGracePeriod(7, { unit: 'WEEK', interval: 1 });
    }, 'INVALID_GRACE_PERIOD');
  });

  it('refuses a start date in the past', () => {
    expect(() => {
      assertStartDateNotPast(d('2026-12-12'), d('2026-12-12'));
    }).not.toThrow();
    expectCode(() => {
      assertStartDateNotPast(d('2026-12-11'), d('2026-12-12'));
    }, 'START_DATE_IN_PAST');
  });
});

describe('assertFieldsEditable', () => {
  it('allows everything in draft', () => {
    expect(() => {
      assertFieldsEditable('DRAFT', ['name', 'contributionAmount', 'payoutOrderMode']);
    }).not.toThrow();
  });

  it('freezes the order mode once members are locked', () => {
    expect(() => {
      assertFieldsEditable('MEMBERS_LOCKED', ['startDate', 'name']);
    }).not.toThrow();
    expectCode(() => {
      assertFieldsEditable('MEMBERS_LOCKED', ['payoutOrderMode']);
    }, 'FIELD_LOCKED');
  });

  it('only allows renaming once active', () => {
    expect(() => {
      assertFieldsEditable('ACTIVE', ['name']);
    }).not.toThrow();
    expectCode(() => {
      assertFieldsEditable('ACTIVE', ['name', 'contributionAmount']);
    }, 'FIELD_LOCKED');
  });

  it('makes finished tontines read-only', () => {
    expectCode(() => {
      assertFieldsEditable('COMPLETED', ['name']);
    }, 'TONTINE_NOT_EDITABLE');
    expectCode(() => {
      assertFieldsEditable('CANCELLED', ['name']);
    }, 'TONTINE_NOT_EDITABLE');
  });
});

describe('assertValidPayoutOrder', () => {
  const members = ['a', 'b', 'c'];

  it('accepts any permutation', () => {
    expect(() => {
      assertValidPayoutOrder(members, ['c', 'a', 'b']);
    }).not.toThrow();
  });

  it.each([[['a', 'b']], [['a', 'b', 'c', 'd']], [['a', 'a', 'b']], [['a', 'b', 'x']]])(
    'rejects %j',
    (order) => {
      expectCode(() => {
        assertValidPayoutOrder(members, order);
      }, 'INVALID_PAYOUT_ORDER');
    },
  );
});

describe('planRounds', () => {
  it('builds one round per member in payout order, everyone contributing', () => {
    const plan = planRounds({
      startDate: d('2027-01-05'),
      frequency: { unit: 'MONTH', interval: 1 },
      contributionAmount: 10_000,
      payoutOrder: ['b', 'a', 'c'],
    });
    expect(
      plan.map((r) => [r.number, r.dueDate, r.beneficiaryMembershipId, r.expectedPot]),
    ).toEqual([
      [1, '2027-01-05', 'b', 30_000],
      [2, '2027-02-05', 'a', 30_000],
      [3, '2027-03-05', 'c', 30_000],
    ]);
    expect(plan[0]?.contributions).toEqual([
      { membershipId: 'b', amountDue: 10_000 },
      { membershipId: 'a', amountDue: 10_000 },
      { membershipId: 'c', amountDue: 10_000 },
    ]);
  });

  it('rejects duplicated beneficiaries and invalid amounts', () => {
    const input = {
      startDate: d('2027-01-05'),
      frequency: { unit: 'WEEK', interval: 1 } as const,
      contributionAmount: 1000,
    };
    expectCode(() => planRounds({ ...input, payoutOrder: ['a', 'a'] }), 'INVALID_PAYOUT_ORDER');
    expectCode(() => planRounds({ ...input, payoutOrder: ['a'] }), 'NOT_ENOUGH_MEMBERS');
    expectCode(
      () => planRounds({ ...input, contributionAmount: 10.5, payoutOrder: ['a', 'b'] }),
      'INVALID_AMOUNT',
    );
  });

  it('pays every member exactly once and balances the books (property)', () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.uuid(), { minLength: 2, maxLength: 60 }),
        fc.integer({ min: 500, max: 5_000_000 }),
        fc.record({
          unit: fc.constantFrom(...FREQUENCY_UNITS),
          interval: fc.integer({ min: 1, max: 12 }),
        }),
        (order, amount, frequency) => {
          const plan = planRounds({
            startDate: d('2027-01-31'),
            frequency,
            contributionAmount: amount,
            payoutOrder: order,
          });
          const n = order.length;
          expect(plan).toHaveLength(n);
          expect(new Set(plan.map((r) => r.beneficiaryMembershipId)).size).toBe(n);
          for (const round of plan) {
            expect(round.contributions).toHaveLength(n);
            const collected = round.contributions.reduce((sum, c) => sum + c.amountDue, 0);
            expect(collected).toBe(round.expectedPot);
          }
          // Each member pays exactly what they receive over the whole tontine.
          const paidByMember = plan
            .flatMap((r) => r.contributions)
            .filter((c) => c.membershipId === order[0]);
          expect(paidByMember.reduce((sum, c) => sum + c.amountDue, 0)).toBe(plan[0]?.expectedPot);
        },
      ),
      { numRuns: 60 },
    );
  });
});
