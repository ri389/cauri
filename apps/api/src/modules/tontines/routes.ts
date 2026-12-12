import {
  createTontineBodySchema,
  drawSchema,
  idSchema,
  invitationCodeSchema,
  invitationPreviewSchema,
  invitationSchema,
  memberListSchema,
  setPayoutOrderBodySchema,
  tontineListSchema,
  tontineSchema,
  updateTontineBodySchema,
} from '@cauri/contracts';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { AppContext } from '../../app.js';
import { authenticateWith, bearerSecurity, currentAuth } from '../../http/authenticate.js';
import { errorResponses } from '../../http/responses.js';

const tontineParams = z.object({ tontineId: idSchema });
const memberParams = tontineParams.extend({ membershipId: idSchema });
const codeParams = z.object({ code: invitationCodeSchema });

export const tontineRoutes: FastifyPluginCallbackZod<AppContext> = (app, ctx, done) => {
  const { tontines, memberships } = ctx;
  const authenticate = authenticateWith(ctx.auth);
  const meta = (request: Parameters<typeof currentAuth>[0]) => ({
    userId: currentAuth(request).userId,
    requestId: request.id,
  });
  const secured = { tags: ['Tontines'], security: bearerSecurity };

  // ---- Tontines -------------------------------------------------------------

  app.get(
    '/tontines',
    {
      onRequest: authenticate,
      schema: {
        ...secured,
        summary: 'My tontines',
        response: { 200: tontineListSchema, ...errorResponses(401) },
      },
    },
    async (request) => ({ items: await tontines.list(currentAuth(request).userId) }),
  );

  app.post(
    '/tontines',
    {
      onRequest: authenticate,
      schema: {
        ...secured,
        summary: 'Create a tontine (the caller becomes its organizer)',
        body: createTontineBodySchema,
        response: { 201: tontineSchema, ...errorResponses(400, 401, 422) },
      },
    },
    async (request, reply) =>
      reply.status(201).send(await tontines.create(meta(request), request.body)),
  );

  app.get(
    '/tontines/:tontineId',
    {
      onRequest: authenticate,
      schema: {
        ...secured,
        summary: 'A tontine I belong to',
        params: tontineParams,
        response: { 200: tontineSchema, ...errorResponses(401, 404) },
      },
    },
    (request) => tontines.get(currentAuth(request).userId, request.params.tontineId),
  );

  app.patch(
    '/tontines/:tontineId',
    {
      onRequest: authenticate,
      schema: {
        ...secured,
        summary: 'Update the settings (organizer; only the name once started)',
        params: tontineParams,
        body: updateTontineBodySchema,
        response: { 200: tontineSchema, ...errorResponses(400, 401, 403, 404, 409, 422) },
      },
    },
    (request) => tontines.update(meta(request), request.params.tontineId, request.body),
  );

  app.post(
    '/tontines/:tontineId/cancel',
    {
      onRequest: authenticate,
      schema: {
        ...secured,
        summary: 'Cancel a tontine that has not started (organizer)',
        params: tontineParams,
        response: { 200: tontineSchema, ...errorResponses(401, 403, 404, 409) },
      },
    },
    (request) => tontines.cancel(meta(request), request.params.tontineId),
  );

  app.post(
    '/tontines/:tontineId/lock-members',
    {
      onRequest: authenticate,
      schema: {
        ...secured,
        summary: 'Validate the member list (organizer)',
        description:
          'Closes the invitations. For a random order, commits the draw: SHA-256 of a secret seed is published now, the seed is revealed at start.',
        params: tontineParams,
        response: { 200: tontineSchema, ...errorResponses(401, 403, 404, 409, 422) },
      },
    },
    (request) => tontines.lockMembers(meta(request), request.params.tontineId),
  );

  app.post(
    '/tontines/:tontineId/unlock-members',
    {
      onRequest: authenticate,
      schema: {
        ...secured,
        summary: 'Reopen the member list before the start (organizer)',
        params: tontineParams,
        response: { 200: tontineSchema, ...errorResponses(401, 403, 404, 409) },
      },
    },
    (request) => tontines.unlockMembers(meta(request), request.params.tontineId),
  );

  app.put(
    '/tontines/:tontineId/payout-order',
    {
      onRequest: authenticate,
      schema: {
        ...secured,
        summary: 'Set the payout order (organizer, manual mode)',
        params: tontineParams,
        body: setPayoutOrderBodySchema,
        response: { 200: memberListSchema, ...errorResponses(400, 401, 403, 404, 409, 422) },
      },
    },
    (request) =>
      tontines.setPayoutOrder(meta(request), request.params.tontineId, request.body.membershipIds),
  );

  app.post(
    '/tontines/:tontineId/start',
    {
      onRequest: authenticate,
      schema: {
        ...secured,
        summary: 'Start the tontine and generate its rounds (organizer)',
        params: tontineParams,
        response: { 200: tontineSchema, ...errorResponses(401, 403, 404, 409, 422) },
      },
    },
    (request) => tontines.start(meta(request), request.params.tontineId),
  );

  app.get(
    '/tontines/:tontineId/draw',
    {
      onRequest: authenticate,
      schema: {
        ...secured,
        summary: 'The random draw, verifiable by every member',
        params: tontineParams,
        response: { 200: drawSchema, ...errorResponses(401, 404) },
      },
    },
    (request) => tontines.getDraw(currentAuth(request).userId, request.params.tontineId),
  );

  // ---- Members --------------------------------------------------------------

  app.get(
    '/tontines/:tontineId/members',
    {
      onRequest: authenticate,
      schema: {
        ...secured,
        summary: 'Members, in payout order once it is set',
        params: tontineParams,
        response: { 200: memberListSchema, ...errorResponses(401, 404) },
      },
    },
    (request) => memberships.listMembers(currentAuth(request).userId, request.params.tontineId),
  );

  app.delete(
    '/tontines/:tontineId/members/:membershipId',
    {
      onRequest: authenticate,
      schema: {
        ...secured,
        summary: 'Remove a member before the list is locked (organizer)',
        params: memberParams,
        response: { 204: z.undefined(), ...errorResponses(401, 403, 404, 409) },
      },
    },
    async (request, reply) => {
      await memberships.removeMember(
        meta(request),
        request.params.tontineId,
        request.params.membershipId,
      );
      return reply.status(204).send();
    },
  );

  app.post(
    '/tontines/:tontineId/leave',
    {
      onRequest: authenticate,
      schema: {
        ...secured,
        summary: 'Leave a tontine before the list is locked',
        params: tontineParams,
        response: { 204: z.undefined(), ...errorResponses(401, 403, 404, 409) },
      },
    },
    async (request, reply) => {
      await memberships.leave(meta(request), request.params.tontineId);
      return reply.status(204).send();
    },
  );

  // ---- Invitations ----------------------------------------------------------

  app.post(
    '/tontines/:tontineId/invitations',
    {
      onRequest: authenticate,
      schema: {
        ...secured,
        summary: 'Create the invitation link (the previous one stops working)',
        params: tontineParams,
        response: { 201: invitationSchema, ...errorResponses(401, 403, 404, 409) },
      },
    },
    async (request, reply) =>
      reply
        .status(201)
        .send(await memberships.createInvitation(meta(request), request.params.tontineId)),
  );

  app.get(
    '/tontines/:tontineId/invitations/current',
    {
      onRequest: authenticate,
      schema: {
        ...secured,
        summary: 'The active invitation link (organizer)',
        params: tontineParams,
        response: { 200: invitationSchema, ...errorResponses(401, 403, 404) },
      },
    },
    (request) =>
      memberships.currentInvitation(currentAuth(request).userId, request.params.tontineId),
  );

  app.delete(
    '/tontines/:tontineId/invitations/current',
    {
      onRequest: authenticate,
      schema: {
        ...secured,
        summary: 'Disable the invitation link (organizer)',
        params: tontineParams,
        response: { 204: z.undefined(), ...errorResponses(401, 403, 404) },
      },
    },
    async (request, reply) => {
      await memberships.revokeInvitation(meta(request), request.params.tontineId);
      return reply.status(204).send();
    },
  );

  app.get(
    '/invitations/:code',
    {
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
      schema: {
        tags: ['Tontines'],
        summary: 'Public preview of an invitation link',
        params: codeParams,
        response: { 200: invitationPreviewSchema, ...errorResponses(400, 404, 429) },
      },
    },
    (request) => memberships.preview(request.params.code),
  );

  app.post(
    '/invitations/:code/accept',
    {
      onRequest: authenticate,
      schema: {
        ...secured,
        summary: 'Join a tontine through its invitation link',
        params: codeParams,
        response: { 200: tontineSchema, ...errorResponses(400, 401, 404, 409, 422) },
      },
    },
    (request) => memberships.accept(meta(request), request.params.code),
  );

  done();
};
