import { addDays, compareDates, type CalendarDate } from './calendar-date.js';
import { REJECTION_REASON_MAX_LENGTH, REJECTION_REASON_MIN_LENGTH } from './constants.js';
import { DomainError } from './errors.js';

export const CONTRIBUTION_STATUSES = ['PENDING', 'DECLARED', 'CONFIRMED'] as const;
/** What is stored. "Late" depends on today's date, so it is never stored. */
export type ContributionStatus = (typeof CONTRIBUTION_STATUSES)[number];

export const CONTRIBUTION_DISPLAY_STATUSES = ['PENDING', 'DECLARED', 'CONFIRMED', 'LATE'] as const;
export type ContributionDisplayStatus = (typeof CONTRIBUTION_DISPLAY_STATUSES)[number];

export const DECLARATION_STATUSES = ['SUBMITTED', 'CONFIRMED', 'REJECTED'] as const;
export type DeclarationStatus = (typeof DECLARATION_STATUSES)[number];

export const PAYMENT_METHODS = ['CASH', 'MTN_MOMO', 'MOOV_MONEY'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/** Last day a contribution can be declared without being late. */
export function lastOnTimeDate(dueDate: CalendarDate, gracePeriodDays: number): CalendarDate {
  return addDays(dueDate, gracePeriodDays);
}

/** True from the day after the due date (plus grace period). */
export function isPastDue(
  dueDate: CalendarDate,
  gracePeriodDays: number,
  today: CalendarDate,
): boolean {
  return compareDates(today, lastOnTimeDate(dueDate, gracePeriodDays)) > 0;
}

/**
 * Status shown to users. A declaration waiting for confirmation is not late:
 * the member has done their part, the organizer has to act.
 */
export function displayStatus(
  contribution: { status: ContributionStatus; dueDate: CalendarDate },
  gracePeriodDays: number,
  today: CalendarDate,
): ContributionDisplayStatus {
  if (contribution.status !== 'PENDING') return contribution.status;
  return isPastDue(contribution.dueDate, gracePeriodDays, today) ? 'LATE' : 'PENDING';
}

/** Whether a declaration made on `declaredOn` came after the deadline. */
export function wasDeclaredLate(
  declaredOn: CalendarDate,
  dueDate: CalendarDate,
  gracePeriodDays: number,
): boolean {
  return isPastDue(dueDate, gracePeriodDays, declaredOn);
}

export type ContributionEvent =
  /** The member declares a payment. */
  | 'DECLARE'
  /** The organizer confirms the pending declaration. */
  | 'CONFIRM'
  /** The organizer rejects the pending declaration. */
  | 'REJECT'
  /** The organizer records cash received in hand (declare + confirm at once). */
  | 'RECORD_PAYMENT';

/**
 * Contribution state machine:
 *   PENDING --DECLARE--> DECLARED --CONFIRM--> CONFIRMED
 *   DECLARED --REJECT--> PENDING
 *   PENDING --RECORD_PAYMENT--> CONFIRMED
 * CONFIRMED is terminal.
 */
export function nextContributionStatus(
  current: ContributionStatus,
  event: ContributionEvent,
): ContributionStatus {
  if (current === 'CONFIRMED') {
    throw new DomainError(
      'CONTRIBUTION_ALREADY_CONFIRMED',
      'This contribution is already confirmed',
    );
  }
  switch (event) {
    case 'DECLARE':
    case 'RECORD_PAYMENT':
      if (current === 'DECLARED') {
        throw new DomainError(
          'CONTRIBUTION_ALREADY_DECLARED',
          'A declaration is already waiting for confirmation',
        );
      }
      return event === 'DECLARE' ? 'DECLARED' : 'CONFIRMED';
    case 'CONFIRM':
    case 'REJECT':
      if (current !== 'DECLARED') {
        throw new DomainError(
          'CONTRIBUTION_NOT_DECLARED',
          'There is no declaration to review for this contribution',
        );
      }
      return event === 'CONFIRM' ? 'CONFIRMED' : 'PENDING';
  }
}

export function assertDeclarationReviewable(status: DeclarationStatus): void {
  if (status !== 'SUBMITTED') {
    throw new DomainError('DECLARATION_ALREADY_REVIEWED', 'This declaration was already reviewed', {
      status,
    });
  }
}

/** Trims and validates the reason the organizer gives when rejecting. */
export function normalizeRejectionReason(reason: string): string {
  const normalized = reason.trim().replace(/\s+/g, ' ');
  if (
    normalized.length < REJECTION_REASON_MIN_LENGTH ||
    normalized.length > REJECTION_REASON_MAX_LENGTH
  ) {
    throw new DomainError(
      'INVALID_REJECTION_REASON',
      `A rejection reason of ${REJECTION_REASON_MIN_LENGTH} to ${REJECTION_REASON_MAX_LENGTH} characters is required`,
      { length: normalized.length },
    );
  }
  return normalized;
}
