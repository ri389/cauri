import { APP_TIME_ZONE } from './constants.js';
import { DomainError } from './errors.js';

/**
 * A date without time or time zone, formatted `YYYY-MM-DD`. Due dates are
 * calendar dates: "the 5th of the month", not an instant. The brand prevents
 * passing an unchecked string where a validated date is expected.
 */
export type CalendarDate = string & { readonly __brand: 'CalendarDate' };

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

interface DateParts {
  year: number;
  month: number; // 1-12
  day: number;
}

function toParts(date: CalendarDate): DateParts {
  const match = DATE_PATTERN.exec(date);
  // A CalendarDate is always valid by construction.
  if (!match) throw new DomainError('INVALID_DATE', `Invalid calendar date: ${date}`);
  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
}

function fromUtcMs(ms: number): CalendarDate {
  return new Date(ms).toISOString().slice(0, 10) as CalendarDate;
}

function toUtcMs(date: CalendarDate): number {
  const { year, month, day } = toParts(date);
  return Date.UTC(year, month - 1, day);
}

export function isCalendarDate(value: unknown): value is CalendarDate {
  if (typeof value !== 'string') return false;
  const match = DATE_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1000) return false;
  // Round-trip through Date rejects impossible dates such as 2026-02-30.
  const ms = Date.UTC(year, month - 1, day);
  return fromUtcMs(ms) === value;
}

export function parseCalendarDate(value: string): CalendarDate {
  if (!isCalendarDate(value)) {
    throw new DomainError('INVALID_DATE', `Invalid calendar date: ${value}`, { value });
  }
  return value;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function addDays(date: CalendarDate, days: number): CalendarDate {
  return fromUtcMs(toUtcMs(date) + days * MS_PER_DAY);
}

/**
 * Adds months while keeping the day of month, clamped to the last day when
 * the target month is shorter (Jan 31 + 1 month = Feb 28/29).
 */
export function addMonthsClamped(date: CalendarDate, months: number): CalendarDate {
  const { year, month, day } = toParts(date);
  const monthIndex = month - 1 + months;
  const targetYear = year + Math.floor(monthIndex / 12);
  const targetMonth = (((monthIndex % 12) + 12) % 12) + 1;
  const targetDay = Math.min(day, daysInMonth(targetYear, targetMonth));
  return fromUtcMs(Date.UTC(targetYear, targetMonth - 1, targetDay));
}

/** Negative if a < b, zero if equal, positive if a > b. */
export function compareDates(a: CalendarDate, b: CalendarDate): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Number of days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: CalendarDate, to: CalendarDate): number {
  return Math.round((toUtcMs(to) - toUtcMs(from)) / MS_PER_DAY);
}

/** The calendar date an instant falls on in the given time zone (Benin by default). */
export function calendarDateAt(instant: Date, timeZone: string = APP_TIME_ZONE): CalendarDate {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? '';
  return parseCalendarDate(`${get('year')}-${get('month')}-${get('day')}`);
}
