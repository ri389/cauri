import { tokenPairSchema, type TokenPair } from '@cauri/contracts';
import { NextResponse, type NextRequest } from 'next/server';
import { apiBase, env } from './lib/env';
import { isPublicPath, loginPath } from './lib/paths';
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  sessionCookies,
  type CookieToSet,
} from './lib/session-cookies';
import { needsRefresh } from './lib/tokens';

type RefreshOutcome = TokenPair | 'invalid' | 'unavailable';

async function refreshTokens(refreshToken: string): Promise<RefreshOutcome> {
  try {
    const response = await fetch(`${apiBase()}/auth/refresh`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ refreshToken }),
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });
    if (response.ok) return tokenPairSchema.parse(await response.json());
    return response.status === 401 || response.status === 400 ? 'invalid' : 'unavailable';
  } catch {
    return 'unavailable';
  }
}

function withCookies(response: NextResponse, cookies: readonly CookieToSet[]): NextResponse {
  for (const { name, value, options } of cookies) response.cookies.set(name, value, options);
  return response;
}

function clearSession(response: NextResponse): NextResponse {
  response.cookies.delete(ACCESS_COOKIE);
  response.cookies.delete(REFRESH_COOKIE);
  return response;
}

/**
 * Runs before every page and server action: keeps the access token fresh
 * (rotating the refresh token), and sends signed-out visitors to the login page.
 */
export async function proxy(request: NextRequest): Promise<NextResponse> {
  const { pathname, search } = request.nextUrl;
  const access = request.cookies.get(ACCESS_COOKIE)?.value;
  const refresh = request.cookies.get(REFRESH_COOKIE)?.value;
  const isLoginPage = pathname === '/connexion';
  const home = new URL('/', request.url);

  if (!needsRefresh(access, new Date())) {
    return isLoginPage ? NextResponse.redirect(home) : NextResponse.next();
  }

  if (refresh) {
    const outcome = await refreshTokens(refresh);
    if (typeof outcome === 'object') {
      const cookies = sessionCookies(outcome, env().NODE_ENV === 'production');
      // Rendering below must already see the new token.
      for (const { name, value } of cookies) request.cookies.set(name, value);
      const response = isLoginPage
        ? NextResponse.redirect(home)
        : NextResponse.next({ request: { headers: request.headers } });
      return withCookies(response, cookies);
    }
    // The API is down: keep the session, the page will show a network error.
    if (outcome === 'unavailable') return NextResponse.next();
  }

  const signedOut = access === undefined && refresh === undefined;
  if (isPublicPath(pathname)) {
    return signedOut ? NextResponse.next() : clearSession(NextResponse.next());
  }
  return clearSession(NextResponse.redirect(new URL(loginPath(pathname + search), request.url)));
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.svg|robots.txt).*)'],
};
