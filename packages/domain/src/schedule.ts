import { addDays, addMonthsClamped, type CalendarDate } from './calendar-date.js';
import { assertMemberCount } from './money.js';

export const FREQUENCIES = ['WEEKLY', 'MONTHLY'] as const;
export type Frequency = (typeof FREQUENCIES)[number];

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
  return Array.from({ length: roundCount }, (_, index) => ({
    number: index + 1,
    dueDate:
      frequency === 'WEEKLY' ? addDays(startDate, 7 * index) : addMonthsClamped(startDate, index),
  }));
}
