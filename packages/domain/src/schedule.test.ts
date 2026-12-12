import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  compareDates,
  daysBetween,
  parseCalendarDate,
  type CalendarDate,
} from './calendar-date.js';
import { DomainError } from './errors.js';
import { generateSchedule } from './schedule.js';

const d = (value: string) => parseCalendarDate(value);

describe('generateSchedule', () => {
  it('spaces weekly rounds by 7 days, round 1 on the start date', () => {
    expect(generateSchedule(d('2026-12-28'), 'WEEKLY', 3)).toEqual([
      { number: 1, dueDate: '2026-12-28' },
      { number: 2, dueDate: '2027-01-04' },
      { number: 3, dueDate: '2027-01-11' },
    ]);
  });

  it('keeps the day of month for monthly rounds, without drifting after February', () => {
    expect(generateSchedule(d('2026-01-31'), 'MONTHLY', 4).map((r) => r.dueDate)).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
    ]);
  });

  it('rejects an invalid number of rounds', () => {
    expect(() => generateSchedule(d('2026-01-01'), 'WEEKLY', 1)).toThrow(DomainError);
    expect(() => generateSchedule(d('2026-01-01'), 'WEEKLY', 101)).toThrow(DomainError);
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
        fc.constantFrom('WEEKLY' as const, 'MONTHLY' as const),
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
              if (frequency === 'WEEKLY') expect(gap).toBe(7);
              else expect(gap).toBeGreaterThanOrEqual(28);
            }
          });
        },
      ),
    );
  });
});
