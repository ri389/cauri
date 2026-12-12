import { calendarDateAt, type CalendarDate } from '@cauri/domain';

/** Injected everywhere "now" matters, so tests control time. */
export interface Clock {
  now(): Date;
}

export const systemClock: Clock = { now: () => new Date() };

/** Today's date in Benin. */
export function today(clock: Clock): CalendarDate {
  return calendarDateAt(clock.now());
}

/** A clock frozen at a given instant, that tests can move forward. */
export function fixedClock(start: Date | string): Clock & { set(instant: Date | string): void } {
  let current = new Date(start);
  return {
    now: () => new Date(current),
    set(instant) {
      current = new Date(instant);
    },
  };
}
