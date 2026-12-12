import type { FastifyReply, FastifyRequest } from 'fastify';
import { ApiError, unauthenticated } from '../lib/api-error.js';
import type { AuthService } from '../modules/auth/auth-service.js';
import type { AccessTokenClaims } from '../modules/auth/tokens.js';

declare module 'fastify' {
  interface FastifyRequest {
    /** Set by the authentication hook on protected routes. */
    auth: AccessTokenClaims | null;
  }
}

const BEARER_PREFIX = /^Bearer\s+(.+)$/i;

/** onRequest hook for protected routes: `Authorization: Bearer <access token>`. */
export function authenticateWith(service: AuthService) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const match = BEARER_PREFIX.exec(request.headers.authorization ?? '');
    try {
      if (!match?.[1]) throw unauthenticated();
      request.auth = await service.authenticate(match[1].trim());
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        void reply.header('www-authenticate', 'Bearer realm="cauri"');
      }
      throw error;
    }
  };
}

/** The authenticated caller; only valid on routes protected by the hook. */
export function currentAuth(request: FastifyRequest): AccessTokenClaims {
  if (!request.auth) throw unauthenticated();
  return request.auth;
}

export const bearerSecurity = [{ bearerAuth: [] }];
