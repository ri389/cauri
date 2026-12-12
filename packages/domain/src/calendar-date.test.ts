import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  addDays,
  addMonthsClamped,
  calendarDateAt,
  compareDates,
  daysBetween,
  daysInMonth,
  isCalendarDate,
  parseCalendarDate,
  type CalendarDate,
} from './calendar-date.js';
import { DomainError } from './errors.js';

const d = (value: string) => parseCalendarDate(value);

const calendarDateArb = fc
  .date({
    min: new Date('2000-01-01T00:00:00Z'),
    max: new Date('2099-12-31T00:00:00Z'),
    noInvalidDate: true,
  })
  .map((date) => date.toISOString().slice(0, 10) as CalendarDate);

describe('parseCalendarDate', () => {
  it('accepts valid dates', () => {
    expect(d('2026-12-12')).toBe('2026-12-12');
    expect(d('2028-02-29')).toBe('2028-02-29');
  });

  it.each([
    '2026-02-30',
    '2027-02-29',
    '2026-13-01',
    '2026-00-10',
    '26-01-01',
    '2026-1-1',
    '0999-01-01',
    '',
  ])('rejects %j', (value) => {
    expect(isCalendarDate(value)).toBe(false);
    expect(() => parseCalendarDate(value)).toThrow(DomainError);
  });

  it('rejects non-strings', () => {
    expect(isCalendarDate(20261212)).toBe(false);
    expect(isCalendarDate(null)).toBe(false);
  });
});

describe('date arithmetic', () => {
  it('adds days across months and years', () => {
    expect(addDays(d('2026-12-28'), 7)).toBe('2027-01-04');
    expect(addDays(d('2026-03-01'), -1)).toBe('2026-02-28');
  });

  it('knows month lengths', () => {
    expect(daysInMonth(2028, 2)).toBe(29);
    expect(daysInMonth(2026, 2)).toBe(28);
    expect(daysInMonth(2026, 4)).toBe(30);
  });

  it('clamps to the end of shorter months', () => {
    expect(addMonthsClamped(d('2026-01-31'), 1)).toBe('2026-02-28');
    expect(addMonthsClamped(d('2028-01-31'), 1)).toBe('2028-02-29');
    expect(addMonthsClamped(d('2026-01-31'), 3)).toBe('2026-04-30');
    expect(addMonthsClamped(d('2026-11-15'), 2)).toBe('2027-01-15');
    expect(addMonthsClamped(d('2026-01-15'), -1)).toBe('2025-12-15');
  });

  it('compares and measures distances', () => {
    expect(compareDates(d('2026-01-01'), d('2026-01-02'))).toBeLessThan(0);
    expect(compareDates(d('2026-01-02'), d('2026-01-01'))).toBeGreaterThan(0);
    expect(compareDates(d('2026-01-01'), d('2026-01-01'))).toBe(0);
    expect(daysBetween(d('2026-02-01'), d('2026-03-01'))).toBe(28);
    expect(daysBetween(d('2026-03-01'), d('2026-02-01'))).toBe(-28);
  });

  it('addDays and daysBetween are inverse (property)', () => {
    fc.assert(
      fc.property(calendarDateArb, fc.integer({ min: -2000, max: 2000 }), (date, days) => {
        const moved = addDays(date, days);
        expect(isCalendarDate(moved)).toBe(true);
        expect(daysBetween(date, moved)).toBe(days);
      }),
    );
  });
});

describe('calendarDateAt', () => {
  it('uses Benin time (UTC+1) by default', () => {
    // 23:30 UTC on Dec 31 is already Jan 1 in Cotonou.
    expect(calendarDateAt(new Date('2026-12-31T23:30:00Z'))).toBe('2027-01-01');
    expect(calendarDateAt(new Date('2026-12-31T22:59:00Z'))).toBe('2026-12-31');
  });

  it('accepts another time zone', () => {
    expect(calendarDateAt(new Date('2026-12-31T23:30:00Z'), 'UTC')).toBe('2026-12-31');
  });
});
