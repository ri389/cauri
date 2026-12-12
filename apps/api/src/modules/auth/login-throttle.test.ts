import { describe, expect, it } from 'vitest';
import { fixedClock } from '../../lib/clock.js';
import { LoginThrottle } from './login-throttle.js';

describe('LoginThrottle', () => {
  it('blocks after the maximum number of failures within the window', () => {
    const clock = fixedClock('2026-12-12T09:00:00Z');
    const throttle = new LoginThrottle(clock, 3, 60_000);
    throttle.recordFailure('a');
    throttle.recordFailure('a');
    expect(throttle.isBlocked('a')).toBe(false);
    throttle.recordFailure('a');
    expect(throttle.isBlocked('a')).toBe(true);
    expect(throttle.isBlocked('b')).toBe(false);
  });

  it('forgets failures older than the window', () => {
    const clock = fixedClock('2026-12-12T09:00:00Z');
    const throttle = new LoginThrottle(clock, 2, 60_000);
    throttle.recordFailure('a');
    throttle.recordFailure('a');
    clock.set('2026-12-12T09:01:01Z');
    expect(throttle.isBlocked('a')).toBe(false);
  });

  it('resets after a successful login', () => {
    const throttle = new LoginThrottle(fixedClock('2026-12-12T09:00:00Z'), 1);
    throttle.recordFailure('a');
    throttle.reset('a');
    expect(throttle.isBlocked('a')).toBe(false);
  });

  it('prunes stale keys to bound memory', () => {
    const clock = fixedClock('2026-12-12T09:00:00Z');
    const throttle = new LoginThrottle(clock, 1, 60_000, 2);
    throttle.recordFailure('a');
    throttle.recordFailure('b');
    clock.set('2026-12-12T10:00:00Z');
    throttle.recordFailure('c');
    expect(throttle.isBlocked('c')).toBe(true);
    expect(throttle.isBlocked('a')).toBe(false);
  });
});
