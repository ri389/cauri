import { randomUUID } from 'node:crypto';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyBaseLogger, type FastifyServerOptions } from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import type { Env } from './config/env.js';
import type { PrismaClient } from './db/prisma.js';
import { registerErrorHandling } from './http/error-handler.js';
import { registerOpenApi } from './http/openapi.js';
import { systemClock, type Clock } from './lib/clock.js';
import { AuthService } from './modules/auth/auth-service.js';
import { LoginThrottle } from './modules/auth/login-throttle.js';
import { argon2Hasher } from './modules/auth/passwords.js';
import { authRoutes } from './modules/auth/routes.js';
import {
  BrevoMailer,
  DevOutbox,
  LogMailer,
  ReservedAddressMailer,
  type Mailer,
} from './modules/auth/mailer.js';
import { AccessTokens } from './modules/auth/tokens.js';
import { AuditService } from './modules/audit/audit-service.js';
import { DashboardService } from './modules/dashboard/dashboard-service.js';
import { PaymentService } from './modules/payments/payment-service.js';
import { AvatarService } from './modules/profile/avatar-service.js';
import { profileRoutes } from './modules/profile/routes.js';
import { RoundService } from './modules/rounds/round-service.js';
import { readRoutes } from './modules/rounds/routes.js';
import { paymentRoutes } from './modules/payments/routes.js';
import { MembershipService } from './modules/tontines/membership-service.js';
import { tontineRoutes } from './modules/tontines/routes.js';
import { TontineService } from './modules/tontines/tontine-service.js';
import { devRoutes } from './routes/dev.js';
import { healthRoutes } from './routes/health.js';

/** Dependencies shared by every route plugin (explicit, easy to fake in tests). */
export interface AppContext {
  env: Env;
  prisma: PrismaClient;
  clock: Clock;
  auth: AuthService;
  tontines: TontineService;
  memberships: MembershipService;
  payments: PaymentService;
  rounds: RoundService;
  dashboards: DashboardService;
  auditLog: AuditService;
  avatars: AvatarService;
}

export interface AppDependencies {
  env: Env;
  prisma: PrismaClient;
  clock?: Clock;
  /**
   * Defaults to Brevo when configured, otherwise to writing emails to the log;
   * reserved addresses (…@cauri.test) are never sent to (see ReservedAddressMailer).
   */
  mailer?: Mailer;
}

export const API_PREFIX = '/api/v1';
const REQUEST_ID_HEADER = 'x-request-id';
const MAX_BODY_BYTES = 64 * 1024;

function loggerOptions(env: Env): FastifyServerOptions['logger'] {
  return {
    level: env.LOG_LEVEL,
    redact: ['req.headers.authorization', 'req.headers.cookie', 'req.headers["idempotency-key"]'],
    ...(env.NODE_ENV === 'development'
      ? { transport: { target: 'pino-pretty', options: { translateTime: 'SYS:HH:MM:ss' } } }
      : {}),
  };
}

function defaultMailer(env: Env, logger: FastifyBaseLogger): Mailer {
  if (env.BREVO_API_KEY !== undefined && env.MAIL_FROM_EMAIL !== undefined) {
    return new BrevoMailer({
      apiKey: env.BREVO_API_KEY,
      fromEmail: env.MAIL_FROM_EMAIL,
      fromName: env.MAIL_FROM_NAME,
    });
  }
  return new LogMailer(logger, env.NODE_ENV === 'development');
}

/**
 * Builds the HTTP application without starting it. Route plugins receive their
 * dependencies through {@link AppContext}, so tests can inject a test database
 * and a fixed clock.
 */
export async function buildApp(deps: AppDependencies) {
  const { env, prisma } = deps;
  const clock = deps.clock ?? systemClock;
  const app = Fastify({
    logger: loggerOptions(env),
    bodyLimit: MAX_BODY_BYTES,
    trustProxy: env.TRUST_PROXY,
    requestIdHeader: REQUEST_ID_HEADER,
    genReqId: () => randomUUID(),
  }).withTypeProvider<ZodTypeProvider>();

  // In development, emails to reserved addresses are kept for the e2e tests.
  const outbox = env.NODE_ENV === 'development' ? new DevOutbox() : undefined;
  const auth = new AuthService({
    prisma,
    clock,
    accessTokens: new AccessTokens(env.JWT_ACCESS_SECRET, clock),
    hasher: argon2Hasher,
    throttle: new LoginThrottle(clock),
    mailer: deps.mailer ?? new ReservedAddressMailer(defaultMailer(env, app.log), outbox),
    logger: app.log,
    appUrl: env.PUBLIC_URL,
  });
  const context: AppContext = {
    env,
    prisma,
    clock,
    auth,
    tontines: new TontineService({ prisma, clock }),
    memberships: new MembershipService({ prisma, clock }),
    payments: new PaymentService({ prisma, clock }),
    rounds: new RoundService({ prisma, clock }),
    dashboards: new DashboardService({ prisma, clock }),
    auditLog: new AuditService({ prisma, clock }),
    avatars: new AvatarService({ prisma, clock }),
  };

  app.decorateRequest('auth', null);
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  registerErrorHandling(app);

  app.addHook('onSend', async (request, reply) => {
    reply.header(REQUEST_ID_HEADER, request.id);
  });

  // The API serves JSON only; the docs page needs inline scripts, hence no CSP.
  await app.register(helmet, { contentSecurityPolicy: false });
  // Opt-in per route (authentication endpoints).
  await app.register(rateLimit, { global: false });
  await registerOpenApi(app);

  await app.register(healthRoutes, context);
  await app.register(authRoutes, { ...context, prefix: API_PREFIX });
  await app.register(tontineRoutes, { ...context, prefix: API_PREFIX });
  await app.register(paymentRoutes, { ...context, prefix: API_PREFIX });
  await app.register(readRoutes, { ...context, prefix: API_PREFIX });
  await app.register(profileRoutes, { ...context, prefix: API_PREFIX });
  if (outbox) await app.register(devRoutes, { outbox, prefix: API_PREFIX });

  return app;
}

export type App = Awaited<ReturnType<typeof buildApp>>;
