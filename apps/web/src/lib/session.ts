import 'server-only';
import { randomUUID } from 'node:crypto';
import type { TokenPair } from '@cauri/contracts';
import { cookies } from 'next/headers';
import { env } from './env';
import { ACCESS_COOKIE, FLASH_COOKIE, REFRESH_COOKIE, sessionCookies } from './session-cookies';

export async function saveSession(tokens: TokenPair): Promise<void> {
  const store = await cookies();
  for (const { name, value, options } of sessionCookies(tokens, env().NODE_ENV === 'production')) {
    store.set(name, value, options);
  }
}

export async function refreshTokenOf(): Promise<string | undefined> {
  return (await cookies()).get(REFRESH_COOKIE)?.value;
}

export async function clearSession(): Promise<void> {
  const store = await cookies();
  store.delete(ACCESS_COOKIE);
  store.delete(REFRESH_COOKIE);
}

/** A confirmation shown once on the next page ("Paiement déclaré…"). */
export async function flash(message: string): Promise<void> {
  (await cookies()).set(FLASH_COOKIE, `${randomUUID()}.${encodeURIComponent(message)}`, {
    path: '/',
    maxAge: 60,
    sameSite: 'lax',
    httpOnly: false,
    secure: env().NODE_ENV === 'production',
  });
}
