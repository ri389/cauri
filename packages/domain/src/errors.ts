/**
 * Business-rule violations. Each code is stable and is mapped by the API to
 * an HTTP status and a public error code, so clients (web, mobile) can react
 * to it and display a localized message.
 */
export const DOMAIN_ERROR_CODES = [
  'INVALID_AMOUNT',
  'INVALID_MEMBER_COUNT',
  'INVALID_DATE',
  'INVALID_GRACE_PERIOD',
  'INVALID_FREQUENCY',
  'START_DATE_IN_PAST',
  'INVALID_STATUS_TRANSITION',
  'TONTINE_NOT_EDITABLE',
  'FIELD_LOCKED',
  'TONTINE_NOT_OPEN_FOR_JOINING',
  'TONTINE_NOT_ACTIVE',
  'NOT_ENOUGH_MEMBERS',
  'TOO_MANY_MEMBERS',
  'INVALID_PAYOUT_ORDER',
  'DUPLICATE_PARTICIPANT',
  'INVALID_DRAW_SEED',
  'CONTRIBUTION_ALREADY_DECLARED',
  'CONTRIBUTION_ALREADY_CONFIRMED',
  'CONTRIBUTION_NOT_DECLARED',
  'DECLARATION_ALREADY_REVIEWED',
  'INVALID_REJECTION_REASON',
  'ROUND_NOT_FULLY_CONFIRMED',
  'PREVIOUS_ROUND_NOT_PAID_OUT',
  'PAYOUT_ALREADY_RECORDED',
  'FORBIDDEN',
] as const;

export type DomainErrorCode = (typeof DOMAIN_ERROR_CODES)[number];

export class DomainError extends Error {
  override readonly name = 'DomainError';

  constructor(
    readonly code: DomainErrorCode,
    message: string,
    readonly details?: Readonly<Record<string, unknown>>,
  ) {
    super(message);
  }
}

export function isDomainError(error: unknown): error is DomainError {
  return error instanceof DomainError;
}
