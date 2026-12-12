/** Every due date is interpreted in Benin's time zone (UTC+1, no DST). */
export const APP_TIME_ZONE = 'Africa/Porto-Novo';

export const MIN_MEMBERS = 2;
export const MAX_MEMBERS = 100;

/** Amounts are whole FCFA (XOF has no minor unit). */
export const MIN_CONTRIBUTION_FCFA = 500;
export const MAX_CONTRIBUTION_FCFA = 5_000_000;

export const MAX_GRACE_PERIOD_DAYS = 14;

/** A due date within this many days is highlighted as "due soon". */
export const DUE_SOON_DAYS = 3;

export const REJECTION_REASON_MIN_LENGTH = 3;
export const REJECTION_REASON_MAX_LENGTH = 500;
