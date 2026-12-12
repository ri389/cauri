/** Pages reachable without an account. */
export const PUBLIC_PATHS = ['/connexion', '/rejoindre'] as const;

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/**
 * Where to go after signing in. Only a local path is accepted, so a crafted
 * link (`?suivant=https://evil.example`) cannot send the user to another site.
 */
export function safeNextPath(value: unknown, fallback = '/'): string {
  if (typeof value !== 'string' || value === '') return fallback;
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return fallback;
  if (value.startsWith('/connexion')) return fallback;
  return value;
}

export function loginPath(next?: string): string {
  const target = safeNextPath(next, '');
  return target === '' || target === '/'
    ? '/connexion'
    : `/connexion?suivant=${encodeURIComponent(target)}`;
}
