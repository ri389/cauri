import { describe, expect, it } from 'vitest';
import { fixedClock, systemClock, today } from './clock.js';

describe('clock', () => {
  it('reads the system time', () => {
    const before = Date.now();
    expect(systemClock.now().getTime()).toBeGreaterThanOrEqual(before);
  });

  it('can be frozen and moved by tests', () => {
    const clock = fixedClock('2026-12-31T22:30:00Z');
    expect(clock.now().toISOString()).toBe('2026-12-31T22:30:00.000Z');
    // 23:30 in Cotonou: still Dec 31.
    expect(today(clock)).toBe('2026-12-31');
    clock.set('2026-12-31T23:30:00Z');
    expect(today(clock)).toBe('2027-01-01');
  });

  it('returns a copy, so callers cannot mutate the clock', () => {
    const clock = fixedClock('2026-01-01T00:00:00Z');
    clock.now().setFullYear(2000);
    expect(clock.now().getUTCFullYear()).toBe(2026);
  });
});
