import { describe, expect, it } from 'vitest';
import { parseCalendarDate } from './calendar-date.js';
import {
  assertDeclarationReviewable,
  CONTRIBUTION_STATUSES,
  displayStatus,
  isPastDue,
  lastOnTimeDate,
  nextContributionStatus,
  normalizeRejectionReason,
  wasDeclaredLate,
  type ContributionEvent,
  type ContributionStatus,
} from './contribution.js';
import type { DomainError, DomainErrorCode } from './errors.js';

const d = (value: string) => parseCalendarDate(value);
const due = d('2026-12-10');

const codeOf = (fn: () => unknown) => {
  try {
    fn();
  } catch (error) {
    return (error as DomainError).code;
  }
  return null;
};

describe('lateness', () => {
  it('is late from the day after the due date', () => {
    expect(isPastDue(due, 0, d('2026-12-10'))).toBe(false);
    expect(isPastDue(due, 0, d('2026-12-11'))).toBe(true);
  });

  it('honours the grace period', () => {
    expect(lastOnTimeDate(due, 2)).toBe('2026-12-12');
    expect(isPastDue(due, 2, d('2026-12-12'))).toBe(false);
    expect(isPastDue(due, 2, d('2026-12-13'))).toBe(true);
  });

  it('derives the displayed status', () => {
    const today = d('2026-12-11');
    expect(displayStatus({ status: 'PENDING', dueDate: due }, 0, d('2026-12-09'))).toBe('PENDING');
    expect(displayStatus({ status: 'PENDING', dueDate: due }, 0, today)).toBe('LATE');
    // A declaration waiting for the organizer is never shown as late.
    expect(displayStatus({ status: 'DECLARED', dueDate: due }, 0, today)).toBe('DECLARED');
    expect(displayStatus({ status: 'CONFIRMED', dueDate: due }, 0, today)).toBe('CONFIRMED');
  });

  it('flags declarations made after the deadline', () => {
    expect(wasDeclaredLate(d('2026-12-10'), due, 0)).toBe(false);
    expect(wasDeclaredLate(d('2026-12-11'), due, 0)).toBe(true);
    expect(wasDeclaredLate(d('2026-12-11'), due, 1)).toBe(false);
  });
});

describe('nextContributionStatus', () => {
  const table: [ContributionStatus, ContributionEvent, ContributionStatus | DomainErrorCode][] = [
    ['PENDING', 'DECLARE', 'DECLARED'],
    ['PENDING', 'RECORD_PAYMENT', 'CONFIRMED'],
    ['PENDING', 'CONFIRM', 'CONTRIBUTION_NOT_DECLARED'],
    ['PENDING', 'REJECT', 'CONTRIBUTION_NOT_DECLARED'],
    ['DECLARED', 'DECLARE', 'CONTRIBUTION_ALREADY_DECLARED'],
    ['DECLARED', 'RECORD_PAYMENT', 'CONTRIBUTION_ALREADY_DECLARED'],
    ['DECLARED', 'CONFIRM', 'CONFIRMED'],
    ['DECLARED', 'REJECT', 'PENDING'],
    ['CONFIRMED', 'DECLARE', 'CONTRIBUTION_ALREADY_CONFIRMED'],
    ['CONFIRMED', 'RECORD_PAYMENT', 'CONTRIBUTION_ALREADY_CONFIRMED'],
    ['CONFIRMED', 'CONFIRM', 'CONTRIBUTION_ALREADY_CONFIRMED'],
    ['CONFIRMED', 'REJECT', 'CONTRIBUTION_ALREADY_CONFIRMED'],
  ];

  it.each(table)('%s + %s → %s', (from, event, expected) => {
    if ((CONTRIBUTION_STATUSES as readonly string[]).includes(expected)) {
      expect(nextContributionStatus(from, event)).toBe(expected);
    } else {
      expect(codeOf(() => nextContributionStatus(from, event))).toBe(expected);
    }
  });
});

describe('declaration review', () => {
  it('can only review a submitted declaration once', () => {
    expect(() => {
      assertDeclarationReviewable('SUBMITTED');
    }).not.toThrow();
    expect(
      codeOf(() => {
        assertDeclarationReviewable('CONFIRMED');
      }),
    ).toBe('DECLARATION_ALREADY_REVIEWED');
    expect(
      codeOf(() => {
        assertDeclarationReviewable('REJECTED');
      }),
    ).toBe('DECLARATION_ALREADY_REVIEWED');
  });

  it('normalizes the rejection reason', () => {
    expect(normalizeRejectionReason('  Référence   MoMo\n introuvable ')).toBe(
      'Référence MoMo introuvable',
    );
  });

  it.each(['', '  ', 'ok', 'x'.repeat(501)])('rejects the reason %j', (reason) => {
    expect(codeOf(() => normalizeRejectionReason(reason))).toBe('INVALID_REJECTION_REASON');
  });
});
