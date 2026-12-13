import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  compareDates,
  daysBetween,
  parseCalendarDate,
  type CalendarDate,
} from './calendar-date.js';
import { DomainError } from './errors.js';
import {
  assertFrequency,
  FREQUENCY_UNITS,
  generateSchedule,
  shortestPeriodDays,
} from './schedule.js';

const d = (value: string) => parseCalendarDate(value);

describe('generateSchedule', () => {
  it('spaces weekly rounds by 7 days, round 1 on the start date', () => {
    expect(generateSchedule(d('2026-12-28'), { unit: 'WEEK', interval: 1 }, 3)).toEqual([
      { number: 1, dueDate: '2026-12-28' },
      { number: 2, dueDate: '2027-01-04' },
      { number: 3, dueDate: '2027-01-11' },
    ]);
  });

  it('keeps the day of month for monthly rounds, without drifting after February', () => {
    expect(
      generateSchedule(d('2026-01-31'), { unit: 'MONTH', interval: 1 }, 4).map((r) => r.dueDate),
    ).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
  });

  it('supports any interval: every day, every 2 weeks, every 3 months', () => {
    const dates = (unit: 'DAY' | 'WEEK' | 'MONTH', interval: number) =>
      generateSchedule(d('2026-11-30'), { unit, interval }, 3).map((r) => r.dueDate);
    expect(dates('DAY', 1)).toEqual(['2026-11-30', '2026-12-01', '2026-12-02']);
    expect(dates('DAY', 5)).toEqual(['2026-11-30', '2026-12-05', '2026-12-10']);
    expect(dates('WEEK', 2)).toEqual(['2026-11-30', '2026-12-14', '2026-12-28']);
    expect(dates('MONTH', 3)).toEqual(['2026-11-30', '2027-02-28', '2027-05-30']);
  });

  it('rejects an invalid number of rounds or interval', () => {
    const weekly = { unit: 'WEEK', interval: 1 } as const;
    expect(() => generateSchedule(d('2026-01-01'), weekly, 1)).toThrow(DomainError);
    expect(() => generateSchedule(d('2026-01-01'), weekly, 101)).toThrow(DomainError);
    expect(() => {
      assertFrequency({ unit: 'DAY', interval: 0 });
    }).toThrow(DomainError);
    expect(() => {
      assertFrequency({ unit: 'MONTH', interval: 13 });
    }).toThrow(DomainError);
    expect(() => {
      assertFrequency({ unit: 'WEEK', interval: 1.5 });
    }).toThrow(DomainError);
    expect(() => {
      assertFrequency({ unit: 'DAY', interval: 31 });
    }).not.toThrow();
  });

  it('always yields N strictly increasing, numbered rounds (property)', () => {
    const dateArb = fc
      .date({
        min: new Date('2020-01-01T00:00:00Z'),
        max: new Date('2040-12-31T00:00:00Z'),
        noInvalidDate: true,
      })
      .map((date) => date.toISOString().slice(0, 10) as CalendarDate);
    fc.assert(
      fc.property(
        dateArb,
        fc.record({
          unit: fc.constantFrom(...FREQUENCY_UNITS),
          interval: fc.integer({ min: 1, max: 12 }),
        }),
        fc.integer({ min: 2, max: 100 }),
        (start, frequency, count) => {
          const rounds = generateSchedule(start, frequency, count);
          expect(rounds).toHaveLength(count);
          expect(rounds[0]?.dueDate).toBe(start);
          rounds.forEach((round, index) => {
            expect(round.number).toBe(index + 1);
            const previous = rounds[index - 1];
            if (previous) {
              expect(compareDates(previous.dueDate, round.dueDate)).toBeLessThan(0);
              const gap = daysBetween(previous.dueDate, round.dueDate);
              if (frequency.unit === 'MONTH') {
                expect(gap).toBeGreaterThanOrEqual(shortestPeriodDays(frequency));
              } else {
                expect(gap).toBe(shortestPeriodDays(frequency));
              }
            }
          });
        },
      ),
    );
  });
});
