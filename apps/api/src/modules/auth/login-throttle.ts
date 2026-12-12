import type { Clock } from '../../lib/clock.js';

/**
 * Blocks a phone number after too many failed logins, whatever the client IP
 * (the per-IP limit is handled by the rate-limit plugin).
 *
 * Kept in memory: enough for a single API instance. With several instances it
 * would move to PostgreSQL or Redis (see docs/decisions.md).
 */
export class LoginThrottle {
  private readonly failures = new Map<string, number[]>();

  constructor(
    private readonly clock: Clock,
    private readonly maxFailures = 5,
    private readonly windowMs = 15 * 60_000,
    private readonly maxTrackedKeys = 10_000,
  ) {}

  isBlocked(key: string): boolean {
    return this.recent(key).length >= this.maxFailures;
  }

  recordFailure(key: string): void {
    if (this.failures.size >= this.maxTrackedKeys) this.prune();
    this.failures.set(key, [...this.recent(key), this.clock.now().getTime()]);
  }

  reset(key: string): void {
    this.failures.delete(key);
  }

  private recent(key: string): number[] {
    const now = this.clock.now().getTime();
    return (this.failures.get(key) ?? []).filter((time) => now - time < this.windowMs);
  }

  private prune(): void {
    for (const key of [...this.failures.keys()]) {
      if (this.recent(key).length === 0) this.failures.delete(key);
    }
  }
}
