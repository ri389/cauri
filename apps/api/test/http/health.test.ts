import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { parseEnv } from '../../src/config/env.js';
import { createPrismaClient } from '../../src/db/prisma.js';
import { createTestContext, TEST_JWT_SECRET, type TestContext } from '../helpers.js';

let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext();
});

afterAll(async () => {
  await ctx.close();
});

describe('health probes', () => {
  it('reports liveness', async () => {
    const response = await ctx.app.inject({ method: 'GET', url: '/health' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok' });
  });

  it('reports readiness when the database answers', async () => {
    const response = await ctx.app.inject({ method: 'GET', url: '/ready' });
    expect(response.statusCode).toBe(200);
  });

  it('echoes a request id, generating one when absent', async () => {
    const generated = await ctx.app.inject({ method: 'GET', url: '/health' });
    expect(generated.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);

    const forwarded = await ctx.app.inject({
      method: 'GET',
      url: '/health',
      headers: { 'x-request-id': 'trace-123' },
    });
    expect(forwarded.headers['x-request-id']).toBe('trace-123');
  });

  it('sets security headers', async () => {
    const response = await ctx.app.inject({ method: 'GET', url: '/health' });
    expect(response.headers['x-content-type-options']).toBe('nosniff');
  });
});

describe('readiness without a database', () => {
  it('answers 503 with a problem', async () => {
    // A client pointing to a closed port simulates a database outage.
    const env = parseEnv({
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      DATABASE_URL: 'postgresql://nobody:nothing@127.0.0.1:1/none',
      JWT_ACCESS_SECRET: TEST_JWT_SECRET,
    });
    const prisma = createPrismaClient(env.DATABASE_URL);
    const app = await buildApp({ env, prisma });
    try {
      const response = await app.inject({ method: 'GET', url: '/ready' });
      expect(response.statusCode).toBe(503);
      expect(response.headers['content-type']).toContain('application/problem+json');
      expect(response.json()).toMatchObject({ status: 503, code: 'INTERNAL_ERROR' });
    } finally {
      await app.close();
      await prisma.$disconnect();
    }
  });
});
