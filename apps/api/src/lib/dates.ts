import { parseCalendarDate, type CalendarDate } from '@cauri/domain';

/** PostgreSQL `date` columns come back as UTC-midnight Date objects. */
export function toCalendarDate(value: Date): CalendarDate {
  return parseCalendarDate(value.toISOString().slice(0, 10));
}

export function fromCalendarDate(value: CalendarDate): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

export function toIso(value: Date): string;
export function toIso(value: Date | null): string | null;
export function toIso(value: Date | null): string | null {
  return value === null ? null : value.toISOString();
}
