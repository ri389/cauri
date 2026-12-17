import { userSchema, type TokenPair } from '@cauri/contracts';
import { describe, expect, it, vi } from 'vitest';
import {
  ApiProblem,
  ApiUnavailable,
  createApiClient,
  type FetchLike,
  type TokenStore,
} from './api-client';

const NOW = Date.parse('2026-12-17T09:00:00Z');
const later = (minutes: number) => new Date(NOW + minutes * 60_000).toISOString();

const pair = (name: string, accessMinutes = 15): TokenPair => ({
  accessToken: `access-${name}`,
  accessTokenExpiresAt: later(accessMinutes),
  refreshToken: `refresh-${name}`,
  refreshTokenExpiresAt: later(90 * 24 * 60),
});

const user = {
  id: '01939d3c-0000-7000-8000-000000000001',
  phone: '+2290197000001',
  firstName: 'Awa',
  lastName: 'Sanni',
  displayName: 'Awa Sanni',
  phoneVerified: false,
  email: 'awa@exemple.bj',
  avatarUpdatedAt: null,
  createdAt: '2026-12-01T09:00:00.000Z',
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

const problem = (status: number, code: string) =>
  json(status, { type: 'about:blank', status, code, title: code });

function memoryStore(initial: TokenPair | null): TokenStore & { saved: (TokenPair | null)[] } {
  let value = initial;
  const saved: (TokenPair | null)[] = [];
  return {
    saved,
    load: () => Promise.resolve(value),
    save: (next) => {
      value = next;
      saved.push(next);
      return Promise.resolve();
    },
  };
}

function setup(initial: TokenPair | null, answer: (url: string, init: RequestInit) => Response) {
  const store = memoryStore(initial);
  const onSessionLost = vi.fn();
  const fetchFn = vi.fn<FetchLike>((url, init) => Promise.resolve(answer(url, init)));
  const client = createApiClient({
    baseUrl: 'https://api.test/api/v1',
    store,
    onSessionLost,
    fetch: fetchFn,
    now: () => NOW,
  });
  return { client, store, fetchFn, onSessionLost };
}

const authorization = (init: RequestInit) => (init.headers as Record<string, string>).authorization;

describe('createApiClient', () => {
  it('sends the access token and validates the answer', async () => {
    const { client, fetchFn } = setup(pair('a'), () => json(200, user));
    const me = await client.request('/me', { schema: userSchema });
    expect(me.firstName).toBe('Awa');
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(url).toBe('https://api.test/api/v1/me');
    expect(authorization(init ?? {})).toBe('Bearer access-a');
  });

  it('refreshes an access token about to expire, once for requests made together', async () => {
    const { client, store, fetchFn } = setup(pair('old', 0.2), (url) =>
      url.endsWith('/auth/refresh') ? json(200, pair('new')) : json(200, user),
    );
    await Promise.all([
      client.request('/me', { schema: userSchema }),
      client.request('/me', { schema: userSchema }),
    ]);
    const refreshes = fetchFn.mock.calls.filter(([url]) => url.endsWith('/auth/refresh'));
    expect(refreshes).toHaveLength(1);
    expect(JSON.parse(refreshes[0]?.[1].body as string)).toEqual({ refreshToken: 'refresh-old' });
    expect(store.saved.at(-1)?.accessToken).toBe('access-new');
    const calls = fetchFn.mock.calls.filter(([url]) => url.endsWith('/me'));
    expect(calls.map(([, init]) => authorization(init))).toEqual([
      'Bearer access-new',
      'Bearer access-new',
    ]);
  });

  it('refreshes and retries once when the API finds the token expired', async () => {
    let first = true;
    const { client } = setup(pair('a'), (url) => {
      if (url.endsWith('/auth/refresh')) return json(200, pair('b'));
      if (first) {
        first = false;
        return problem(401, 'TOKEN_EXPIRED');
      }
      return json(200, user);
    });
    await expect(client.request('/me', { schema: userSchema })).resolves.toMatchObject({
      firstName: 'Awa',
    });
  });

  it('ends the session when the refresh token is refused', async () => {
    const { client, store, onSessionLost } = setup(pair('old', 0), (url) =>
      url.endsWith('/auth/refresh') ? problem(401, 'SESSION_REVOKED') : json(200, user),
    );
    await expect(client.request('/me')).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(store.saved.at(-1)).toBeNull();
    expect(onSessionLost).toHaveBeenCalledOnce();
    expect(await client.hasSession()).toBe(false);
  });

  it('ends the session when the API revokes it', async () => {
    const { client, onSessionLost } = setup(pair('a'), () => problem(401, 'SESSION_REVOKED'));
    await expect(client.request('/me')).rejects.toBeInstanceOf(ApiProblem);
    expect(onSessionLost).toHaveBeenCalledOnce();
  });

  it('turns API errors into French messages and field errors', async () => {
    const { client } = setup(null, () =>
      json(400, {
        type: 'about:blank',
        status: 400,
        code: 'VALIDATION_FAILED',
        title: 'Validation failed',
        errors: [{ path: 'body.email', code: 'invalid_format', message: 'Invalid email' }],
      }),
    );
    const error = await client
      .request('/auth/register/code', { method: 'POST', body: {}, auth: false })
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiProblem);
    expect((error as ApiProblem).message).toBe('Certaines informations sont invalides.');
    expect((error as ApiProblem).fields()).toEqual({
      email: expect.stringContaining('adresse e-mail valide') as string,
    });
  });

  it('reports an unreachable API', async () => {
    const store = memoryStore(null);
    const client = createApiClient({
      baseUrl: 'https://api.test/api/v1',
      store,
      fetch: () => Promise.reject(new TypeError('Network request failed')),
    });
    await expect(client.request('/me', { auth: false })).rejects.toBeInstanceOf(ApiUnavailable);
  });

  it('refuses an authenticated request without a session', async () => {
    const { client, fetchFn } = setup(null, () => json(200, user));
    await expect(client.request('/me')).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('signs out on the API, then forgets the tokens', async () => {
    const { client, fetchFn, store } = setup(pair('a'), () => new Response(null, { status: 204 }));
    await client.endSession();
    expect(String(fetchFn.mock.calls[0]?.[0])).toMatch(/\/auth\/logout$/);
    expect(store.saved.at(-1)).toBeNull();
  });
});
