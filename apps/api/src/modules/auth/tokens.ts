import { createHash, randomBytes } from 'node:crypto';
import type { ClientType } from '@cauri/contracts';
import { errors, jwtVerify, SignJWT } from 'jose';
import { ApiError } from '../../lib/api-error.js';
import type { Clock } from '../../lib/clock.js';

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

/** Sliding lifetime of a session: refreshed tokens push the expiry forward. */
export const SESSION_TTL_DAYS: Readonly<Record<ClientType, number>> = { WEB: 30, MOBILE: 90 };

/**
 * A refresh token presented again within this delay is not treated as theft:
 * a mobile app often fires several requests that refresh concurrently.
 */
export const REFRESH_REUSE_GRACE_MS = 10_000;

const ISSUER = 'cauri-api';
const AUDIENCE = 'cauri';
const MS_PER_DAY = 86_400_000;

export interface AccessTokenClaims {
  userId: string;
  sessionId: string;
}

/** Short-lived JWT (HS256) carrying the user id and the session id. */
export class AccessTokens {
  private readonly key: Uint8Array;

  constructor(
    secret: string,
    private readonly clock: Clock,
  ) {
    this.key = new TextEncoder().encode(secret);
  }

  async sign(claims: AccessTokenClaims): Promise<{ token: string; expiresAt: Date }> {
    const issuedAt = Math.floor(this.clock.now().getTime() / 1000);
    const expiresAt = issuedAt + ACCESS_TOKEN_TTL_SECONDS;
    const token = await new SignJWT({ sid: claims.sessionId })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(claims.userId)
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setIssuedAt(issuedAt)
      .setExpirationTime(expiresAt)
      .sign(this.key);
    return { token, expiresAt: new Date(expiresAt * 1000) };
  }

  async verify(token: string): Promise<AccessTokenClaims> {
    let payload;
    try {
      ({ payload } = await jwtVerify(token, this.key, {
        issuer: ISSUER,
        audience: AUDIENCE,
        algorithms: ['HS256'],
        currentDate: this.clock.now(),
      }));
    } catch (error) {
      if (error instanceof errors.JWTExpired) {
        throw new ApiError(401, 'TOKEN_EXPIRED', 'Access token expired');
      }
      throw new ApiError(401, 'INVALID_TOKEN', 'Invalid access token');
    }
    if (typeof payload.sub !== 'string' || typeof payload.sid !== 'string') {
      throw new ApiError(401, 'INVALID_TOKEN', 'Invalid access token');
    }
    return { userId: payload.sub, sessionId: payload.sid };
  }
}

/** Opaque refresh token: 256 random bits, base64url. */
export function generateRefreshToken(): string {
  return randomBytes(32).toString('base64url');
}

/** Only this hash is stored: a database leak does not leak usable tokens. */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function sessionExpiry(clientType: ClientType, now: Date): Date {
  return new Date(now.getTime() + SESSION_TTL_DAYS[clientType] * MS_PER_DAY);
}
