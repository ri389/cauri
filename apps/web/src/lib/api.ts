import 'server-only';
import {
  IDEMPOTENCY_KEY_HEADER,
  errorMessageFr,
  problemSchema,
  type ApiErrorCode,
} from '@cauri/contracts';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import type { z } from 'zod';
import { apiBase } from './env';
import { ACCESS_COOKIE } from './session-cookies';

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
}

/** The API could not be reached at all (down, network error, timeout). */
export class ApiUnavailable extends Error {
  override readonly name = 'ApiUnavailable';
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

interface RequestOptions<S extends z.ZodType> {
  method?: Method;
  /** Sent as JSON. */
  body?: unknown;
  /** Sent as is, instead of `body` (e.g. an image upload). */
  raw?: { data: Blob; contentType: string };
  /** Validates (and types) the response body. Omit for 204 responses. */
  schema?: S;
  /** Required by the API on payment writes. */
  idempotencyKey?: string;
  /** Send the session's access token (default). Off for login and sign-up. */
  auth?: boolean;
}

const TIMEOUT_MS = 15_000;

/**
 * Server-side call to the API. Pages and server actions only: the access token
 * comes from the httpOnly cookie, refreshed beforehand by `proxy.ts`.
 */
export async function api<S extends z.ZodType = z.ZodUndefined>(
  path: `/${string}`,
  options: RequestOptions<S> = {},
): Promise<z.output<S>> {
  const { method = 'GET', body, raw, schema, idempotencyKey, auth = true } = options;
  const requestHeaders = new Headers({ accept: 'application/json' });
  if (raw) requestHeaders.set('content-type', raw.contentType);
  else if (body !== undefined) requestHeaders.set('content-type', 'application/json');
  if (idempotencyKey) requestHeaders.set(IDEMPOTENCY_KEY_HEADER, idempotencyKey);
  // Lets the API rate-limit per browser rather than per web server.
  const forwardedFor = (await headers()).get('x-forwarded-for');
  if (forwardedFor) requestHeaders.set('x-forwarded-for', forwardedFor);
  if (auth) {
    const token = (await cookies()).get(ACCESS_COOKIE)?.value;
    if (!token) redirect('/connexion');
    requestHeaders.set('authorization', `Bearer ${token}`);
  }

  let response: Response;
  try {
    response = await fetch(`${apiBase()}${path}`, {
      method,
      headers: requestHeaders,
      body: raw ? raw.data : body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    throw new ApiUnavailable('The API is unreachable', { cause: error });
  }

  if (!response.ok) {
    const problem = problemSchema.safeParse(await response.json().catch(() => null));
    if (!problem.success) throw new ApiUnavailable(`Unexpected API response ${response.status}`);
    // The session is gone (expired, revoked, password changed elsewhere).
    if (response.status === 401 && auth) redirect('/connexion');
    throw new ApiProblem(response.status, problem.data.code, problem.data.errors ?? []);
  }
  if (response.status === 204 || !schema) return undefined as z.output<S>;
  return schema.parse(await response.json());
}
