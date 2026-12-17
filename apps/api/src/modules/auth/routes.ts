import {
  authResponseSchema,
  changeEmailBodySchema,
  changePasswordBodySchema,
  changePhoneBodySchema,
  confirmEmailBodySchema,
  deleteAccountBodySchema,
  loginBodySchema,
  logoutBodySchema,
  passwordResetBodySchema,
  passwordResetRequestBodySchema,
  refreshBodySchema,
  registerBodySchema,
  signupCodeBodySchema,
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
    '/auth/register/code',
    {
      config: { rateLimit },
      schema: {
        tags: ['Auth'],
        summary: 'Sign-up, step 1: send a code to the email address',
        description:
          'Checks that the phone number and the address are free, then emails a 6-digit code (15 minutes, at most 3 per address and hour).',
        body: signupCodeBodySchema,
        response: { 202: z.undefined(), ...errorResponses(400, 409, 429, 503) },
      },
    },
    async (request, reply) => {
      await auth.requestSignupCode(request.body);
      return reply.status(202).send();
    },
  );

  app.post(
    '/auth/register',
    {
      config: { rateLimit },
      schema: {
        tags: ['Auth'],
        summary: 'Sign-up, step 2: create the account with the emailed code, and open a session',
        body: registerBodySchema,
        response: { 201: authResponseSchema, ...errorResponses(400, 409, 422, 429) },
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
        summary: 'Sign in with a phone number or an email address, and a password',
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

  app.post(
    '/auth/password-reset/request',
    {
      config: { rateLimit },
      schema: {
        tags: ['Auth'],
        summary: 'Forgotten password: email a one-time code to the account',
        description:
          'The account is found by its email address or its phone number; the 6-digit code always goes to its confirmed email address. Always answers 202, whether the account exists (with an address) or not. At most 3 codes per account per hour; a new code cancels the previous one.',
        body: passwordResetRequestBodySchema,
        response: { 202: z.undefined(), ...errorResponses(400, 429) },
      },
    },
    async (request, reply) => {
      await auth.requestPasswordReset(request.body.identifier);
      return reply.status(202).send();
    },
  );

  app.post(
    '/auth/password-reset/confirm',
    {
      config: { rateLimit },
      schema: {
        tags: ['Auth'],
        summary: 'Set a new password with the emailed code, and sign in',
        description:
          'The code lives 15 minutes and survives 5 wrong attempts. Every existing session is closed.',
        body: passwordResetBodySchema,
        response: { 200: authResponseSchema, ...errorResponses(400, 422, 429) },
      },
    },
    (request) => auth.resetPassword(request.body, meta(request.headers['user-agent'])),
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
    '/me/email',
    {
      onRequest: authenticate,
      config: { rateLimit },
      schema: {
        tags: ['Auth'],
        summary: 'Send a code to a new email address (requires the password)',
        description:
          'The address is saved once confirmed with POST /me/email/confirm. At most 3 codes per hour.',
        security: bearerSecurity,
        body: changeEmailBodySchema,
        response: { 202: z.undefined(), ...errorResponses(400, 401, 409, 422, 429, 503) },
      },
    },
    async (request, reply) => {
      await auth.requestEmailChange(currentAuth(request).userId, request.body);
      return reply.status(202).send();
    },
  );

  app.post(
    '/me/email/confirm',
    {
      onRequest: authenticate,
      config: { rateLimit },
      schema: {
        tags: ['Auth'],
        summary: 'Confirm the new email address with the code it received',
        description: 'The code lives 15 minutes and survives 5 wrong attempts.',
        security: bearerSecurity,
        body: confirmEmailBodySchema,
        response: { 200: userSchema, ...errorResponses(400, 401, 409, 422, 429) },
      },
    },
    (request) => auth.confirmEmail(currentAuth(request).userId, request.body.code),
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

  app.delete(
    '/me',
    {
      onRequest: authenticate,
      config: { rateLimit },
      schema: {
        tags: ['Auth'],
        summary: 'Delete the account (requires the password)',
        description:
          'Erases names, phone, email, photo, password and sessions; the member appears as "Compte supprimé" in past tontines. Refused while the person belongs to a tontine in preparation or in progress.',
        security: bearerSecurity,
        body: deleteAccountBodySchema,
        response: { 204: z.undefined(), ...errorResponses(400, 401, 409, 422, 429) },
      },
    },
    async (request, reply) => {
      await auth.deleteAccount(currentAuth(request).userId, request.body.currentPassword);
      return reply.status(204).send();
    },
  );

  done();
};
