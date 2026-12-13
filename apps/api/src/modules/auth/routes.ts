import {
  authResponseSchema,
  changePasswordBodySchema,
  changePhoneBodySchema,
  loginBodySchema,
  logoutBodySchema,
  refreshBodySchema,
  registerBodySchema,
  tokenPairSchema,
  updateMeBodySchema,
  userSchema,
} from '@cauri/contracts';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { AppContext } from '../../app.js';
import { authenticateWith, bearerSecurity, currentAuth } from '../../http/authenticate.js';
import { errorResponses } from '../../http/responses.js';

export const authRoutes: FastifyPluginCallbackZod<AppContext> = (app, ctx, done) => {
  const { auth } = ctx;
  const authenticate = authenticateWith(auth);
  // Per-IP limit on credential endpoints (brute force, account creation spam).
  const rateLimit = { max: ctx.env.AUTH_RATE_LIMIT_PER_MINUTE, timeWindow: '1 minute' };
  const meta = (userAgent: string | undefined) => ({ userAgent });

  app.post(
    '/auth/register',
    {
      config: { rateLimit },
      schema: {
        tags: ['Auth'],
        summary: 'Create an account and open a session',
        body: registerBodySchema,
        response: { 201: authResponseSchema, ...errorResponses(400, 409, 429) },
      },
    },
    async (request, reply) => {
      const result = await auth.register(request.body, meta(request.headers['user-agent']));
      return reply.status(201).send(result);
    },
  );

  app.post(
    '/auth/login',
    {
      config: { rateLimit },
      schema: {
        tags: ['Auth'],
        summary: 'Sign in with a phone number and a password',
        body: loginBodySchema,
        response: { 200: authResponseSchema, ...errorResponses(400, 401, 429) },
      },
    },
    (request) => auth.login(request.body, meta(request.headers['user-agent'])),
  );

  app.post(
    '/auth/refresh',
    {
      config: { rateLimit },
      schema: {
        tags: ['Auth'],
        summary: 'Exchange a refresh token for a new token pair (rotation)',
        description:
          'Each refresh token is single-use. Reusing a consumed token after a short grace delay revokes the session.',
        body: refreshBodySchema,
        response: { 200: tokenPairSchema, ...errorResponses(400, 401, 429) },
      },
    },
    (request) => auth.refresh(request.body.refreshToken),
  );

  app.post(
    '/auth/logout',
    {
      schema: {
        tags: ['Auth'],
        summary: 'Close the session of a refresh token',
        body: logoutBodySchema,
        response: { 204: z.undefined(), ...errorResponses(400) },
      },
    },
    async (request, reply) => {
      await auth.logout(request.body.refreshToken);
      return reply.status(204).send();
    },
  );

  app.get(
    '/me',
    {
      onRequest: authenticate,
      schema: {
        tags: ['Auth'],
        summary: 'Current user',
        security: bearerSecurity,
        response: { 200: userSchema, ...errorResponses(401) },
      },
    },
    (request) => auth.getUser(currentAuth(request).userId),
  );

  app.patch(
    '/me',
    {
      onRequest: authenticate,
      schema: {
        tags: ['Auth'],
        summary: 'Update the current user profile',
        security: bearerSecurity,
        body: updateMeBodySchema,
        response: { 200: userSchema, ...errorResponses(400, 401) },
      },
    },
    (request) => auth.updateProfile(currentAuth(request).userId, request.body),
  );

  app.post(
    '/me/phone',
    {
      onRequest: authenticate,
      config: { rateLimit },
      schema: {
        tags: ['Auth'],
        summary: 'Change the login phone number (requires the password)',
        security: bearerSecurity,
        body: changePhoneBodySchema,
        response: { 200: userSchema, ...errorResponses(400, 401, 409, 422, 429) },
      },
    },
    (request) => auth.changePhone(currentAuth(request).userId, request.body),
  );

  app.post(
    '/me/password',
    {
      onRequest: authenticate,
      config: { rateLimit },
      schema: {
        tags: ['Auth'],
        summary: 'Change the password and sign out every other device',
        security: bearerSecurity,
        body: changePasswordBodySchema,
        response: { 204: z.undefined(), ...errorResponses(400, 401, 422, 429) },
      },
    },
    async (request, reply) => {
      await auth.changePassword(currentAuth(request), request.body);
      return reply.status(204).send();
    },
  );

  done();
};
