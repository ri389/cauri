import type { TokenPair } from '@cauri/contracts';

/**
 * The browser only ever holds two httpOnly cookies. Tokens never reach client
 * JavaScript, so an XSS cannot steal them; SameSite=Lax blocks cross-site
 * form posts to our server actions.
 */
export const ACCESS_COOKIE = 'cauri_access';
export const REFRESH_COOKIE = 'cauri_refresh';
/** A one-shot confirmation message, read by client JavaScript then deleted. */
export const FLASH_COOKIE = 'cauri_flash';

export interface CookieToSet {
  name: string;
  value: string;
  options: {
    httpOnly: boolean;
    secure: boolean;
    sameSite: 'lax';
    path: string;
    expires: Date;
  };
}

export function sessionCookies(tokens: TokenPair, secure: boolean): CookieToSet[] {
  const base = { httpOnly: true, secure, sameSite: 'lax' as const, path: '/' };
  return [
    {
      name: ACCESS_COOKIE,
      value: tokens.accessToken,
      options: { ...base, expires: new Date(tokens.accessTokenExpiresAt) },
    },
    {
      name: REFRESH_COOKIE,
      value: tokens.refreshToken,
      options: { ...base, expires: new Date(tokens.refreshTokenExpiresAt) },
    },
  ];
}
