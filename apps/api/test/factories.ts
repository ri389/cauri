import { randomUUID } from 'node:crypto';
import {
  authResponseSchema,
  invitationSchema,
  tontineSchema,
  type CreateTontineBody,
  type Tontine,
} from '@cauri/contracts';
import type { LightMyRequestResponse } from 'fastify';
import { expect } from 'vitest';
import type { z } from 'zod';
import { uniquePhone, type TestContext } from './helpers.js';

export interface TestUser {
  userId: string;
  token: string;
  phone: string;
  /** Confirmed at sign-up. */
  email: string;
  displayName: string;
  api: ApiClient;
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** Minimal authenticated client over `app.inject`. */
export interface ApiClient {
  request(
    method: Method,
    url: string,
    payload?: object,
    headers?: Record<string, string>,
  ): Promise<LightMyRequestResponse>;
  get(url: string): Promise<LightMyRequestResponse>;
  post(
    url: string,
    payload?: object,
    headers?: Record<string, string>,
  ): Promise<LightMyRequestResponse>;
  put(url: string, payload?: object): Promise<LightMyRequestResponse>;
  patch(url: string, payload?: object): Promise<LightMyRequestResponse>;
  delete(url: string): Promise<LightMyRequestResponse>;
}

export function apiClient(ctx: TestContext, token: string | null): ApiClient {
  const request: ApiClient['request'] = (method, url, payload, headers = {}) =>
    ctx.app.inject({
      method,
      url: `/api/v1${url}`,
      headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
      ...(payload === undefined ? {} : { payload }),
    });
  return {
    request,
    get: (url) => request('GET', url),
    post: (url, payload, headers) => request('POST', url, payload, headers),
    put: (url, payload) => request('PUT', url, payload),
    patch: (url, payload) => request('PATCH', url, payload),
    delete: (url) => request('DELETE', url),
  };
}

/** Signs up a user; `displayName` is "first name(s) last name", split on the last space. */
export async function signUp(ctx: TestContext, displayName = 'Membre Test'): Promise<TestUser> {
  const cut = displayName.lastIndexOf(' ');
  if (cut <= 0) throw new Error(`signUp needs a first and a last name: "${displayName}"`);
  const firstName = displayName.slice(0, cut);
  const lastName = displayName.slice(cut + 1);
  const phone = uniquePhone();
  const email = `${phone.slice(1)}@cauri.test`;
  const codeResponse = await ctx.app.inject({
    method: 'POST',
    url: '/api/v1/auth/register/code',
    payload: { phone, email, firstName },
  });
  expect(codeResponse.statusCode).toBe(202);
  const response = await ctx.app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: {
      phone,
      email,
      code: ctx.mailer.lastCode(email),
      password: 'Motdepasse-solide1',
      firstName,
      lastName,
    },
  });
  expect(response.statusCode).toBe(201);
  const { user, tokens } = authResponseSchema.parse(response.json());
  return {
    userId: user.id,
    token: tokens.accessToken,
    phone,
    email,
    displayName,
    api: apiClient(ctx, tokens.accessToken),
  };
}

/** Logs the user in again, e.g. after moving a fixed clock past the access token lifetime. */
export async function signIn(ctx: TestContext, user: TestUser): Promise<TestUser> {
  const response = await ctx.app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { identifier: user.phone, password: 'Motdepasse-solide1' },
  });
  expect(response.statusCode).toBe(200);
  const { tokens } = authResponseSchema.parse(response.json());
  return { ...user, token: tokens.accessToken, api: apiClient(ctx, tokens.accessToken) };
}

/** Asserts the status code, then returns the JSON body (undefined when empty). */
export function expectStatus(response: LightMyRequestResponse, status: number): unknown {
  if (response.statusCode !== status) {
    throw new Error(`Expected HTTP ${status}, got ${response.statusCode}: ${response.body}`);
  }
  return response.body === '' ? undefined : response.json();
}

/** Asserts the status code, then parses the body with the given contract schema. */
export function expectBody<S extends z.ZodType>(
  response: LightMyRequestResponse,
  status: number,
  schema: S,
): z.output<S> {
  return schema.parse(expectStatus(response, status));
}

/** Array access that fails loudly instead of returning undefined. */
export function at<T>(items: readonly T[], index: number): T {
  const item = items[index];
  if (item === undefined) throw new Error(`No item at index ${index}`);
  return item;
}

export const DEFAULT_TONTINE: CreateTontineBody = {
  name: 'Tontine du marché',
  contributionAmount: 10_000,
  frequency: { unit: 'MONTH', interval: 1 },
  startDate: '2027-01-05',
  payoutOrderMode: 'MANUAL',
};

export async function createTontine(
  organizer: TestUser,
  overrides: Partial<CreateTontineBody> = {},
): Promise<Tontine> {
  const response = await organizer.api.post('/tontines', { ...DEFAULT_TONTINE, ...overrides });
  return tontineSchema.parse(expectStatus(response, 201));
}

export async function invite(organizer: TestUser, tontineId: string): Promise<string> {
  const response = await organizer.api.post(`/tontines/${tontineId}/invitations`);
  return invitationSchema.parse(expectStatus(response, 201)).code;
}

export async function join(member: TestUser, code: string): Promise<Tontine> {
  return tontineSchema.parse(
    expectStatus(await member.api.post(`/invitations/${code}/accept`), 200),
  );
}

/** An organizer and `memberCount - 1` members who joined through the link. */
export async function tontineWithMembers(
  ctx: TestContext,
  memberCount: number,
  overrides: Partial<CreateTontineBody> = {},
) {
  const organizer = await signUp(ctx, 'Organisatrice Sanni');
  const tontine = await createTontine(organizer, overrides);
  const code = await invite(organizer, tontine.id);
  const members: TestUser[] = [];
  for (let index = 1; index < memberCount; index++) {
    const member = await signUp(ctx, `Membre ${index}`);
    await join(member, code);
    members.push(member);
  }
  return { organizer, members, tontine, code };
}

export const idempotencyKey = () => ({ 'idempotency-key': randomUUID() });

export interface ActiveRound {
  id: string;
  number: number;
  beneficiaryId: string;
  /** Contribution id, by user id. */
  contributionOf: Map<string, string>;
}

/**
 * A started tontine (random draw). Every participant is returned in `everyone`
 * (organizer first), with their membership id; rounds come from the database.
 */
export async function activeTontine(
  ctx: TestContext,
  memberCount: number,
  overrides: Partial<CreateTontineBody> = {},
) {
  const setup = await tontineWithMembers(ctx, memberCount, {
    payoutOrderMode: 'RANDOM_DRAW',
    ...overrides,
  });
  const { organizer, tontine } = setup;
  expectStatus(await organizer.api.post(`/tontines/${tontine.id}/lock-members`), 200);
  expectStatus(await organizer.api.post(`/tontines/${tontine.id}/start`), 200);

  const rows = await ctx.prisma.round.findMany({
    where: { tontineId: tontine.id },
    orderBy: { number: 'asc' },
    include: { contributions: { include: { membership: { select: { userId: true } } } } },
  });
  const rounds: ActiveRound[] = rows.map((row) => ({
    id: row.id,
    number: row.number,
    beneficiaryId: row.beneficiaryId,
    contributionOf: new Map(row.contributions.map((c) => [c.membership.userId, c.id])),
  }));
  return { ...setup, everyone: [organizer, ...setup.members], rounds };
}

/** The contribution of `user` in `round`. */
export function contributionOf(round: ActiveRound, user: TestUser): string {
  const id = round.contributionOf.get(user.userId);
  if (id === undefined) throw new Error(`${user.displayName} has no contribution in this round`);
  return id;
}
