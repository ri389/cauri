/**
 * Reads the expiry of an access token without verifying it: the API verifies
 * every token it receives. The web server only needs to know when to refresh.
 */
export function accessTokenExpiry(token: string): Date | null {
  const payload = token.split('.')[1];
  if (!payload) return null;
  try {
    const json: unknown = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (typeof json !== 'object' || json === null || !('exp' in json)) return null;
    const { exp } = json;
    return typeof exp === 'number' ? new Date(exp * 1000) : null;
  } catch {
    return null;
  }
}

/** Refresh a little before the expiry, so a request never reaches the API with a dead token. */
export const REFRESH_MARGIN_MS = 30_000;

export function needsRefresh(token: string | undefined, now: Date): boolean {
  if (!token) return true;
  const expiry = accessTokenExpiry(token);
  return expiry === null || expiry.getTime() - now.getTime() < REFRESH_MARGIN_MS;
}
