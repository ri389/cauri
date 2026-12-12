import {
  contributionSchema,
  declarePaymentBodySchema,
  idSchema,
  payoutSchema,
  recordPaymentBodySchema,
  recordPayoutBodySchema,
  rejectDeclarationBodySchema,
} from '@cauri/contracts';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { AppContext } from '../../app.js';
import { authenticateWith, bearerSecurity, currentAuth } from '../../http/authenticate.js';
import {
  idempotencyHeaders,
  idempotencyKeyOf,
  requireIdempotencyKey,
  sendIdempotent,
} from '../../http/idempotency.js';
import { errorResponses } from '../../http/responses.js';

const contributionParams = z.object({ contributionId: idSchema });
const declarationParams = z.object({ declarationId: idSchema });
const roundParams = z.object({ roundId: idSchema });

export const paymentRoutes: FastifyPluginCallbackZod<AppContext> = (app, ctx, done) => {
  const { payments } = ctx;
  const authenticate = authenticateWith(ctx.auth);
  const meta = (request: FastifyRequest) => ({
    userId: currentAuth(request).userId,
    requestId: request.id,
  });
  const idempotentMeta = (request: FastifyRequest) => ({
    ...meta(request),
    idempotencyKey: idempotencyKeyOf(request),
  });
  const secured = { tags: ['Payments'], security: bearerSecurity };
  const idempotent = [authenticate, requireIdempotencyKey];

  app.post(
    '/contributions/:contributionId/declarations',
    {
      onRequest: idempotent,
      schema: {
        ...secured,
        summary: 'Declare that I paid my contribution',
        description:
          'The organizer then confirms or rejects the declaration. Requires an Idempotency-Key: ' +
          'a retry with the same key returns the original response.',
        params: contributionParams,
        headers: idempotencyHeaders,
        body: declarePaymentBodySchema,
        response: { 201: contributionSchema, ...errorResponses(400, 401, 403, 404, 409, 422) },
      },
    },
    async (request, reply) =>
      sendIdempotent(
        reply,
        await payments.declare(
          idempotentMeta(request),
          request.params.contributionId,
          request.body,
        ),
      ),
  );

  app.post(
    '/contributions/:contributionId/payments',
    {
      onRequest: idempotent,
      schema: {
        ...secured,
        summary: 'Record a payment received directly (organizer)',
        description: 'For cash handed to the organizer: the contribution is confirmed at once.',
        params: contributionParams,
        headers: idempotencyHeaders,
        body: recordPaymentBodySchema,
        response: { 201: contributionSchema, ...errorResponses(400, 401, 403, 404, 409, 422) },
      },
    },
    async (request, reply) =>
      sendIdempotent(
        reply,
        await payments.recordPayment(
          idempotentMeta(request),
          request.params.contributionId,
          request.body,
        ),
      ),
  );

  app.post(
    '/declarations/:declarationId/confirm',
    {
      onRequest: authenticate,
      schema: {
        ...secured,
        summary: 'Confirm a declared payment (organizer)',
        params: declarationParams,
        response: { 200: contributionSchema, ...errorResponses(401, 403, 404, 409) },
      },
    },
    (request) => payments.confirm(meta(request), request.params.declarationId),
  );

  app.post(
    '/declarations/:declarationId/reject',
    {
      onRequest: authenticate,
      schema: {
        ...secured,
        summary: 'Reject a declared payment, with a reason (organizer)',
        params: declarationParams,
        body: rejectDeclarationBodySchema,
        response: { 200: contributionSchema, ...errorResponses(400, 401, 403, 404, 409, 422) },
      },
    },
    (request) => payments.reject(meta(request), request.params.declarationId, request.body.reason),
  );

  app.post(
    '/rounds/:roundId/payout',
    {
      onRequest: idempotent,
      schema: {
        ...secured,
        summary: 'Record the payout of the pot to the round beneficiary (organizer)',
        description:
          'Allowed once every contribution of the round is confirmed, in round order. ' +
          'The payout of the last round completes the tontine.',
        params: roundParams,
        headers: idempotencyHeaders,
        body: recordPayoutBodySchema,
        response: { 201: payoutSchema, ...errorResponses(400, 401, 403, 404, 409, 422) },
      },
    },
    async (request, reply) =>
      sendIdempotent(
        reply,
        await payments.recordPayout(idempotentMeta(request), request.params.roundId, request.body),
      ),
  );

  done();
};
