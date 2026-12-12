import { SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../../lib/api-error.js';
import { fixedClock } from '../../lib/clock.js';
import { AccessTokens, generateRefreshToken, hashToken, sessionExpiry } from './tokens.js';

const SECRET = 'unit-test-secret-at-least-32-characters';

describe('AccessTokens', () => {
  it('round-trips the user and session ids', async () => {
    const tokens = new AccessTokens(SECRET, fixedClock('2026-12-12T09:00:00Z'));
    const { token, expiresAt } = await tokens.sign({ userId: 'u-1', sessionId: 's-1' });
    expect(expiresAt.toISOString()).toBe('2026-12-12T09:15:00.000Z');
    await expect(tokens.verify(token)).resolves.toEqual({ userId: 'u-1', sessionId: 's-1' });
  });

  it('rejects a token signed with another key', async () => {
    const clock = fixedClock('2026-12-12T09:00:00Z');
    const { token } = await new AccessTokens(`${SECRET}-other`, clock).sign({
      userId: 'u-1',
      sessionId: 's-1',
    });
    await expect(new AccessTokens(SECRET, clock).verify(token)).rejects.toMatchObject({
      code: 'INVALID_TOKEN',
    });
  });

  it('rejects a well-signed token without a session id', async () => {
    const key = new TextEncoder().encode(SECRET);
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('u-1')
      .setIssuer('cauri-api')
      .setAudience('cauri')
      .setExpirationTime('5m')
      .sign(key);
    const error: unknown = await new AccessTokens(SECRET, { now: () => new Date() })
      .verify(token)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ code: 'INVALID_TOKEN' });
  });
});

describe('refresh tokens', () => {
  it('are random, URL-safe and stored as SHA-256 hashes', () => {
    const token = generateRefreshToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(generateRefreshToken()).not.toBe(token);
    expect(hashToken(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(token)).toBe(hashToken(token));
  });

  it('give web sessions 30 days and mobile sessions 90 days', () => {
    const now = new Date('2026-12-12T00:00:00Z');
    expect(sessionExpiry('WEB', now).toISOString()).toBe('2027-01-11T00:00:00.000Z');
    expect(sessionExpiry('MOBILE', now).toISOString()).toBe('2027-03-12T00:00:00.000Z');
  });
});
