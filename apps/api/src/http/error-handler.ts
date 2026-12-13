import type { ApiErrorCode, Problem } from '@cauri/contracts';
import { isDomainError, type DomainErrorCode } from '@cauri/domain';
import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  hasZodFastifySchemaValidationErrors,
  isResponseSerializationError,
} from 'fastify-type-provider-zod';
import { Prisma } from '../generated/prisma/client.js';
import { ApiError } from '../lib/api-error.js';

/**
 * HTTP status of each business-rule violation:
 * 422 = the request is well-formed but semantically invalid,
 * 409 = the request conflicts with the current state of the resource.
 * Typed as a Record so a new domain code cannot be forgotten.
 */
const DOMAIN_STATUS: Readonly<Record<DomainErrorCode, number>> = {
  INVALID_AMOUNT: 422,
  INVALID_MEMBER_COUNT: 422,
  INVALID_DATE: 422,
  INVALID_GRACE_PERIOD: 422,
  INVALID_FREQUENCY: 422,
  START_DATE_IN_PAST: 422,
  INVALID_PAYOUT_ORDER: 422,
  DUPLICATE_PARTICIPANT: 422,
  INVALID_DRAW_SEED: 422,
  INVALID_REJECTION_REASON: 422,
  NOT_ENOUGH_MEMBERS: 422,
  TOO_MANY_MEMBERS: 422,
  INVALID_STATUS_TRANSITION: 409,
  TONTINE_NOT_EDITABLE: 409,
  FIELD_LOCKED: 409,
  TONTINE_NOT_OPEN_FOR_JOINING: 409,
  TONTINE_NOT_ACTIVE: 409,
  CONTRIBUTION_ALREADY_DECLARED: 409,
  CONTRIBUTION_ALREADY_CONFIRMED: 409,
  CONTRIBUTION_NOT_DECLARED: 409,
  DECLARATION_ALREADY_REVIEWED: 409,
  ROUND_NOT_FULLY_CONFIRMED: 409,
  PREVIOUS_ROUND_NOT_PAID_OUT: 409,
  PAYOUT_ALREADY_RECORDED: 409,
  FORBIDDEN: 403,
};

export function domainErrorStatus(code: DomainErrorCode): number {
  return DOMAIN_STATUS[code];
}

const TITLES: Readonly<Record<number, string>> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  409: 'Conflict',
  413: 'Payload Too Large',
  415: 'Unsupported Media Type',
  422: 'Unprocessable Content',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
  503: 'Service Unavailable',
};

export function problem(
  request: FastifyRequest,
  status: number,
  code: ApiErrorCode,
  detail?: string,
  extra: Pick<Problem, 'errors' | 'details'> = {},
): Problem {
  return {
    type: `urn:cauri:problem:${code.toLowerCase().replaceAll('_', '-')}`,
    status,
    code,
    title: TITLES[status] ?? 'Error',
    ...(detail === undefined ? {} : { detail }),
    requestId: request.id,
    ...extra,
  };
}

function sendProblem(reply: FastifyReply, body: Problem): FastifyReply {
  return reply.status(body.status).type('application/problem+json').send(body);
}

/** Maps every error to a single response format (RFC 9457 style). */
export function registerErrorHandling(app: FastifyInstance): void {
  app.setNotFoundHandler((request, reply) =>
    sendProblem(
      reply,
      problem(request, 404, 'NOT_FOUND', `Route ${request.method} ${request.url} not found`),
    ),
  );

  app.setErrorHandler((error: FastifyError, request, reply) => {
    if (hasZodFastifySchemaValidationErrors(error)) {
      const errors = error.validation.map((issue) => {
        const zodIssue = issue.params.issue as { code?: string } | undefined;
        return {
          path: `${error.validationContext ?? 'body'}${issue.instancePath.replaceAll('/', '.')}`,
          code: zodIssue?.code ?? 'invalid',
          message: issue.message ?? 'Invalid value',
        };
      });
      return sendProblem(
        reply,
        problem(request, 400, 'VALIDATION_FAILED', 'The request is invalid', { errors }),
      );
    }

    if (isDomainError(error)) {
      return sendProblem(
        reply,
        problem(request, domainErrorStatus(error.code), error.code, error.message, {
          ...(error.details ? { details: error.details } : {}),
        }),
      );
    }

    if (error instanceof ApiError) {
      return sendProblem(
        reply,
        problem(request, error.status, error.code, error.message, {
          ...(error.details ? { details: error.details } : {}),
        }),
      );
    }

    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2025') {
        return sendProblem(reply, problem(request, 404, 'NOT_FOUND', 'Resource not found'));
      }
      if (error.code === 'P2002' || error.code === 'P2034') {
        // Unique violation or serialization failure caused by a concurrent request.
        request.log.warn({ err: error }, 'concurrent modification');
        return sendProblem(
          reply,
          problem(request, 409, 'CONCURRENT_MODIFICATION', 'The resource changed, please retry'),
        );
      }
    }

    if (isResponseSerializationError(error)) {
      request.log.error(
        { err: error, issues: error.cause.issues },
        'response does not match schema',
      );
      return sendProblem(reply, problem(request, 500, 'INTERNAL_ERROR'));
    }

    const status = error.statusCode ?? 500;
    if (status === 429) {
      return sendProblem(reply, problem(request, 429, 'RATE_LIMITED', 'Too many requests'));
    }
    if (status >= 400 && status < 500) {
      // Malformed JSON, unsupported content type, body too large...
      return sendProblem(reply, problem(request, status, 'VALIDATION_FAILED', error.message));
    }

    request.log.error({ err: error }, 'unhandled error');
    return sendProblem(reply, problem(request, 500, 'INTERNAL_ERROR'));
  });
}
