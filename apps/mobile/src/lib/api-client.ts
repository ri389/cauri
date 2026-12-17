import {
  IDEMPOTENCY_KEY_HEADER,
  errorMessageFr,
  fieldMessageFr,
  problemSchema,
  tokenPairSchema,
  type ApiErrorCode,
  type TokenPair,
} from '@cauri/contracts';
import type { z } from 'zod';

/** An error answered by the API, with a message ready for French users. */
export class ApiProblem extends Error {
  override readonly name = 'ApiProblem';

  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
    readonly fieldErrors: readonly { path: string; message: string }[] = [],
  ) {
    super(errorMessageFr(code));
  }

  /** The invalid fields (last part of their path), each with its French message. */
  fields(): Record<string, string> {
    const fields: Record<string, string> = {};
    for (const { path } of this.fieldErrors) {
      const field = path.split('.').at(-1) ?? '';
      fields[field] ??= fieldMessageFr(field);
    }
    return fields;
  }
}

/** The API could not be reached at all (no network, server down, timeout). */
export class ApiUnavailable extends Error {
  override readonly name = 'ApiUnavailable';
}

/** Where the session's tokens live between launches (the phone's secure storage). */
export interface TokenStore {
  load(): Promise<TokenPair | null>;
  save(tokens: TokenPair | null): Promise<void>;
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** What the client needs of `fetch` (the global one by default). */
export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export interface RequestOptions<S extends z.ZodType> {
  method?: Method;
  /** Sent as JSON. */
  body?: unknown;
  /** Sent as is, instead of `body` (e.g. a photo). */
  raw?: { data: Blob; contentType: string };
  /** Validates (and types) the response. Omit for empty responses. */
  schema?: S;
  /** Required by the API on payment writes: the same key for every retry. */
  idempotencyKey?: string;
  /** Send the access token (default). Off for sign-in and sign-up. */
  auth?: boolean;
}

export interface ApiClientOptions {
  /** Ends with /api/v1. */
  baseUrl: string;
  store: TokenStore;
  /** Called when the session ends without the person asking (expired, revoked). */
  onSessionLost?: () => void;
  fetch?: FetchLike;
  now?: () => number;
  timeoutMs?: number;
}

/** Refresh a little before the access token expires: the request may take a while. */
const REFRESH_MARGIN_MS = 30_000;

export type ApiClient = ReturnType<typeof createApiClient>;

/**
 * Calls the API with the session's access token, refreshed before it expires
 * (and once more if the API still finds it expired). Refreshes are shared:
 * several requests at once trigger a single one, as the refresh token is
 * single-use.
 */
export function createApiClient(options: ApiClientOptions) {
  const { baseUrl, store, onSessionLost, timeoutMs = 15_000 } = options;
  const fetchFn = options.fetch ?? fetch;
  const now = options.now ?? Date.now;
  // undefined until read from the store.
  let tokens: TokenPair | null | undefined;
  let refreshing: Promise<TokenPair | null> | null = null;

  async function current(): Promise<TokenPair | null> {
    tokens ??= await store.load();
    return tokens;
  }

  async function setTokens(next: TokenPair | null): Promise<void> {
    tokens = next;
    await store.save(next);
  }

  async function send<S extends z.ZodType>(
    path: string,
    { method = 'GET', body, raw, schema, idempotencyKey }: RequestOptions<S>,
    accessToken: string | null,
  ): Promise<z.output<S>> {
    const headers: Record<string, string> = { accept: 'application/json' };
    if (raw) headers['content-type'] = raw.contentType;
    else if (body !== undefined) headers['content-type'] = 'application/json';
    if (idempotencyKey) headers[IDEMPOTENCY_KEY_HEADER] = idempotencyKey;
    if (accessToken) headers.authorization = `Bearer ${accessToken}`;

    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, timeoutMs);
    let response: Response;
    try {
      response = await fetchFn(`${baseUrl}${path}`, {
        method,
        headers,
        body: raw ? raw.data : body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (error) {
      throw new ApiUnavailable('The API is unreachable', { cause: error });
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) {
      const problem = problemSchema.safeParse(await response.json().catch(() => null));
      if (!problem.success) throw new ApiUnavailable(`Unexpected API response ${response.status}`);
      throw new ApiProblem(response.status, problem.data.code, problem.data.errors ?? []);
    }
    if (response.status === 204 || !schema) return undefined as z.output<S>;
    return schema.parse(await response.json());
  }

  async function endSession(): Promise<void> {
    await setTokens(null);
    onSessionLost?.();
  }

  /** A new token pair, or null when the session is over. */
  function refresh(): Promise<TokenPair | null> {
    refreshing ??= (async () => {
      try {
        const stored = await current();
        if (!stored) return null;
        try {
          const pair = await send(
            '/auth/refresh',
            {
              method: 'POST',
              body: { refreshToken: stored.refreshToken },
              schema: tokenPairSchema,
            },
            null,
          );
          await setTokens(pair);
          return pair;
        } catch (error) {
          if (error instanceof ApiProblem && error.status === 401) {
            await endSession();
            return null;
          }
          throw error;
        }
      } finally {
        refreshing = null;
      }
    })();
    return refreshing;
  }

  async function validAccessToken(): Promise<string> {
    let pair = await current();
    if (pair && Date.parse(pair.accessTokenExpiresAt) - now() < REFRESH_MARGIN_MS) {
      pair = await refresh();
    }
    if (!pair) throw new ApiProblem(401, 'UNAUTHENTICATED');
    return pair.accessToken;
  }

  return {
    async request<S extends z.ZodType = z.ZodUndefined>(
      path: `/${string}`,
      requestOptions: RequestOptions<S> = {},
    ): Promise<z.output<S>> {
      if (requestOptions.auth === false) return send(path, requestOptions, null);
      const accessToken = await validAccessToken();
      try {
        return await send(path, requestOptions, accessToken);
      } catch (error) {
        if (!(error instanceof ApiProblem) || error.status !== 401) throw error;
        if (error.code !== 'TOKEN_EXPIRED') {
          // Revoked, password changed elsewhere, account deleted: the session is over.
          await endSession();
          throw error;
        }
        const pair = await refresh();
        if (!pair) throw error;
        return send(path, requestOptions, pair.accessToken);
      }
    },

    /** After sign-in, sign-up or a password reset. */
    startSession(pair: TokenPair): Promise<void> {
      return setTokens(pair);
    },

    /** Signs out: the API closes the session (best effort), the phone forgets it. */
    async endSession(): Promise<void> {
      const stored = await current();
      if (stored) {
        await send(
          '/auth/logout',
          { method: 'POST', body: { refreshToken: stored.refreshToken } },
          null,
        ).catch(() => undefined);
      }
      await setTokens(null);
    },

    async hasSession(): Promise<boolean> {
      return (await current()) !== null;
    },

    /** The API address, for resources loaded outside `request` (profile photos). */
    baseUrl,

    /** A valid access token, for those resources' authorization header. */
    accessToken: validAccessToken,
  };
}
