import {
  auditChainVerificationSchema,
  auditEventPageSchema,
  idSchema,
  myDashboardSchema,
  paginationQuerySchema,
  pendingDeclarationListSchema,
  roundDetailSchema,
  roundListSchema,
  tontineDashboardSchema,
} from '@cauri/contracts';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { AppContext } from '../../app.js';
import { authenticateWith, bearerSecurity, currentAuth } from '../../http/authenticate.js';
import { errorResponses } from '../../http/responses.js';

const tontineParams = z.object({ tontineId: idSchema });
const roundParams = z.object({ roundId: idSchema });

/** Read side: rounds, dashboards and the audit log. */
export const readRoutes: FastifyPluginCallbackZod<AppContext> = (app, ctx, done) => {
  const { rounds, dashboards, auditLog } = ctx;
  const authenticate = authenticateWith(ctx.auth);
  const userId = (request: Parameters<typeof currentAuth>[0]) => currentAuth(request).userId;
  const secured = { security: bearerSecurity };

  app.get(
    '/me/dashboard',
    {
      onRequest: authenticate,
      schema: {
        ...secured,
        tags: ['Dashboard'],
        summary: 'What I owe across my tontines, and declarations waiting for my review',
        response: { 200: myDashboardSchema, ...errorResponses(401) },
      },
    },
    (request) => dashboards.myDashboard(userId(request)),
  );

  app.get(
    '/tontines/:tontineId/dashboard',
    {
      onRequest: authenticate,
      schema: {
        ...secured,
        tags: ['Dashboard'],
        summary: 'Tontine home screen: current round, totals and my standing',
        params: tontineParams,
        response: { 200: tontineDashboardSchema, ...errorResponses(401, 404) },
      },
    },
    (request) => dashboards.tontineDashboard(userId(request), request.params.tontineId),
  );

  app.get(
    '/tontines/:tontineId/rounds',
    {
      onRequest: authenticate,
      schema: {
        ...secured,
        tags: ['Rounds'],
        summary: 'Every round, with its collection progress',
        params: tontineParams,
        response: { 200: roundListSchema, ...errorResponses(401, 404) },
      },
    },
    (request) => rounds.listRounds(userId(request), request.params.tontineId),
  );

  app.get(
    '/tontines/:tontineId/pending-declarations',
    {
      onRequest: authenticate,
      schema: {
        ...secured,
        tags: ['Payments'],
        summary: 'Declarations waiting for my review (organizer)',
        params: tontineParams,
        response: { 200: pendingDeclarationListSchema, ...errorResponses(401, 403, 404) },
      },
    },
    (request) => rounds.pendingDeclarations(userId(request), request.params.tontineId),
  );

  app.get(
    '/rounds/:roundId',
    {
      onRequest: authenticate,
      schema: {
        ...secured,
        tags: ['Rounds'],
        summary: 'A round with every contribution and its payout',
        params: roundParams,
        response: { 200: roundDetailSchema, ...errorResponses(401, 404) },
      },
    },
    (request) => rounds.getRound(userId(request), request.params.roundId),
  );

  app.get(
    '/tontines/:tontineId/audit/events',
    {
      onRequest: authenticate,
      schema: {
        ...secured,
        tags: ['Audit'],
        summary: 'Audit log, most recent first',
        params: tontineParams,
        querystring: paginationQuerySchema,
        response: { 200: auditEventPageSchema, ...errorResponses(400, 401, 404) },
      },
    },
    (request) => auditLog.listEvents(userId(request), request.params.tontineId, request.query),
  );

  app.get(
    '/tontines/:tontineId/audit/verification',
    {
      onRequest: authenticate,
      schema: {
        ...secured,
        tags: ['Audit'],
        summary: 'Recompute the hash chain of the audit log',
        description:
          'Any member can check that no event was modified, removed or inserted afterwards.',
        params: tontineParams,
        response: { 200: auditChainVerificationSchema, ...errorResponses(401, 404) },
      },
    },
    (request) => auditLog.verifyChain(userId(request), request.params.tontineId),
  );

  done();
};
