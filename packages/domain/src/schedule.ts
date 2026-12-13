import { addDays, addMonthsClamped, type CalendarDate } from './calendar-date.js';
import { DomainError } from './errors.js';
import { assertMemberCount } from './money.js';

export const FREQUENCY_UNITS = ['DAY', 'WEEK', 'MONTH'] as const;
export type FrequencyUnit = (typeof FREQUENCY_UNITS)[number];

/** One round every `interval` units: every day, every 2 weeks, every 3 months... */
export interface Frequency {
  unit: FrequencyUnit;
  interval: number;
}

/** Longest interval allowed per unit (a round every 31 days, 12 weeks or 12 months). */
export const MAX_FREQUENCY_INTERVAL: Readonly<Record<FrequencyUnit, number>> = {
  DAY: 31,
  WEEK: 12,
  MONTH: 12,
};

export function assertFrequency(frequency: Frequency): void {
  const { unit, interval } = frequency;
  const max = MAX_FREQUENCY_INTERVAL[unit];
  if (!Number.isSafeInteger(interval) || interval < 1 || interval > max) {
    throw new DomainError(
      'INVALID_FREQUENCY',
      `The interval must be between 1 and ${max} for unit ${unit}`,
      { unit, interval },
    );
  }
}

/** Fewest days between two due dates (a month counts as its shortest, 28 days). */
export function shortestPeriodDays(frequency: Frequency): number {
  const perUnit = { DAY: 1, WEEK: 7, MONTH: 28 }[frequency.unit];
  return perUnit * frequency.interval;
}

export interface ScheduledRound {
  /** 1-based round number. */
  number: number;
  dueDate: CalendarDate;
}

/**
 * Due date of every round. Round 1 is due on the start date. Monthly rounds
 * are always computed from the start date (not from the previous round) so a
 * tontine started on the 31st falls back to the 28th in February and returns
 * to the 31st in March instead of drifting.
 */
export function generateSchedule(
  startDate: CalendarDate,
  frequency: Frequency,
  roundCount: number,
): ScheduledRound[] {
  assertMemberCount(roundCount);
  assertFrequency(frequency);
  const { unit, interval } = frequency;
  return Array.from({ length: roundCount }, (_, index) => ({
    number: index + 1,
    dueDate:
      unit === 'MONTH'
        ? addMonthsClamped(startDate, interval * index)
        : addDays(startDate, (unit === 'WEEK' ? 7 : 1) * interval * index),
  }));
}
