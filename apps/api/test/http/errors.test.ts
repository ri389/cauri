import { problemSchema } from '@cauri/contracts';
import { DomainError } from '@cauri/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { Prisma } from '../../src/generated/prisma/client.js';
import { ApiError } from '../../src/lib/api-error.js';
import { createTestContext, type TestContext } from '../helpers.js';

let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext();
  // Test-only routes exercising every branch of the error handler.
  ctx.app.post(
    '/test/validate',
    {
      schema: {
        body: z.object({ amount: z.number().int(), name: z.string().min(3) }),
        querystring: z.object({ page: z.coerce.number().int().optional() }),
      },
    },
    () => ({ ok: true }),
  );
  ctx.app.get('/test/domain', () => {
    throw new DomainError('CONTRIBUTION_ALREADY_CONFIRMED', 'Already confirmed', { id: 'c-1' });
  });
  ctx.app.get('/test/forbidden', () => {
    throw new DomainError('FORBIDDEN', 'Nope');
  });
  ctx.app.get('/test/api', () => {
    throw new ApiError(401, 'UNAUTHENTICATED', 'Login required');
  });
  ctx.app.get('/test/crash', () => {
    throw new Error('secret internal detail');
  });
  ctx.app.get(
    '/test/bad-response',
    { schema: { response: { 200: z.object({ id: z.number() }) } } },
    () => ({ id: 'not-a-number' }) as unknown as { id: number },
  );
  ctx.app.get('/test/prisma-not-found', async () => {
    await ctx.prisma.user.update({
      where: { id: '00000000-0000-7000-8000-000000000000' },
      data: { displayName: 'x' },
    });
    return {};
  });
  ctx.app.get('/test/concurrent', () => {
    throw new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
      code: 'P2002',
      clientVersion: 'test',
    });
  });
  ctx.app.get(
    '/test/limited',
    { config: { rateLimit: { max: 1, timeWindow: '1 minute' } } },
    () => ({ ok: true }),
  );
  await ctx.app.ready();
});

afterAll(async () => {
  await ctx.close();
});

function expectProblem(response: { headers: Record<string, unknown>; json: () => unknown }) {
  expect(String(response.headers['content-type'])).toContain('application/problem+json');
  const body = problemSchema.parse(response.json());
  expect(body.requestId).toBe(response.headers['x-request-id']);
  return body;
}

describe('error format', () => {
  it('reports every invalid field with a path', async () => {
    const response = await ctx.app.inject({
      method: 'POST',
      url: '/test/validate',
      payload: { amount: 10.5, name: 'x' },
    });
    expect(response.statusCode).toBe(400);
    const body = expectProblem(response);
    expect(body.code).toBe('VALIDATION_FAILED');
    expect(body.errors?.map((e) => e.path).sort()).toEqual(['body.amount', 'body.name']);
  });

  it('prefixes query string errors', async () => {
    const response = await ctx.app.inject({
      method: 'POST',
      url: '/test/validate?page=abc',
      payload: { amount: 1, name: 'abc' },
    });
    expect(expectProblem(response).errors?.[0]?.path).toBe('querystring.page');
  });

  it('rejects malformed JSON as a validation problem', async () => {
    const response = await ctx.app.inject({
      method: 'POST',
      url: '/test/validate',
      headers: { 'content-type': 'application/json' },
      payload: '{"amount":',
    });
    expect(response.statusCode).toBe(400);
    expect(expectProblem(response).code).toBe('VALIDATION_FAILED');
  });

  it('maps business-rule violations to 409/403 with their code and details', async () => {
    const conflict = await ctx.app.inject({ method: 'GET', url: '/test/domain' });
    expect(conflict.statusCode).toBe(409);
    expect(expectProblem(conflict)).toMatchObject({
      code: 'CONTRIBUTION_ALREADY_CONFIRMED',
      type: 'urn:cauri:problem:contribution-already-confirmed',
      details: { id: 'c-1' },
    });

    const forbidden = await ctx.app.inject({ method: 'GET', url: '/test/forbidden' });
    expect(forbidden.statusCode).toBe(403);
    expect(expectProblem(forbidden).code).toBe('FORBIDDEN');
  });

  it('passes API errors through', async () => {
    const response = await ctx.app.inject({ method: 'GET', url: '/test/api' });
    expect(response.statusCode).toBe(401);
    expect(expectProblem(response).code).toBe('UNAUTHENTICATED');
  });

  it('maps a missing database record to 404', async () => {
    const response = await ctx.app.inject({ method: 'GET', url: '/test/prisma-not-found' });
    expect(response.statusCode).toBe(404);
    expect(expectProblem(response).code).toBe('NOT_FOUND');
  });

  it('hides internal details of unexpected errors', async () => {
    const response = await ctx.app.inject({ method: 'GET', url: '/test/crash' });
    expect(response.statusCode).toBe(500);
    const body = expectProblem(response);
    expect(body.code).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(body)).not.toContain('secret');
  });

  it('never sends a response that breaks its schema', async () => {
    const response = await ctx.app.inject({ method: 'GET', url: '/test/bad-response' });
    expect(response.statusCode).toBe(500);
    expect(expectProblem(response).code).toBe('INTERNAL_ERROR');
  });

  it('turns a race on a unique constraint into a retryable 409', async () => {
    const response = await ctx.app.inject({ method: 'GET', url: '/test/concurrent' });
    expect(response.statusCode).toBe(409);
    expect(expectProblem(response).code).toBe('CONCURRENT_MODIFICATION');
  });

  it('reports rate limiting as a problem', async () => {
    await ctx.app.inject({ method: 'GET', url: '/test/limited' });
    const response = await ctx.app.inject({ method: 'GET', url: '/test/limited' });
    expect(response.statusCode).toBe(429);
    expect(expectProblem(response).code).toBe('RATE_LIMITED');
  });

  it('rejects oversized bodies', async () => {
    const response = await ctx.app.inject({
      method: 'POST',
      url: '/test/validate',
      payload: { amount: 1, name: 'x'.repeat(70_000) },
    });
    expect(response.statusCode).toBe(413);
    expect(expectProblem(response).code).toBe('VALIDATION_FAILED');
  });

  it('answers unknown routes with a problem', async () => {
    const response = await ctx.app.inject({ method: 'GET', url: '/api/v1/nothing-here' });
    expect(response.statusCode).toBe(404);
    expect(expectProblem(response).code).toBe('NOT_FOUND');
  });
});
