import { cookies } from 'next/headers';
import { apiBase } from '@/lib/env';
import { ACCESS_COOKIE } from '@/lib/session-cookies';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const empty = (status: number) => new Response(null, { status });

/**
 * Profile photos, relayed from the API with the session of the visitor (the
 * browser never holds the access token). The API decides who may see them.
 */
export async function GET(request: Request, { params }: { params: Promise<{ userId: string }> }) {
  const { userId } = await params;
  if (!UUID.test(userId)) return empty(404);
  const token = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (!token) return empty(401);

  const headers = new Headers({ authorization: `Bearer ${token}` });
  const ifNoneMatch = request.headers.get('if-none-match');
  if (ifNoneMatch) headers.set('if-none-match', ifNoneMatch);

  let upstream: Response;
  try {
    upstream = await fetch(`${apiBase()}/users/${userId}/avatar`, {
      headers,
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    return empty(503);
  }

  const etag = upstream.headers.get('etag');
  const cacheHeaders: Record<string, string> = {
    // The URL carries the photo version: a new photo gets a new URL.
    'cache-control': 'private, max-age=31536000, immutable',
    ...(etag ? { etag } : {}),
  };
  if (upstream.status === 304) return new Response(null, { status: 304, headers: cacheHeaders });
  if (!upstream.ok) return empty(upstream.status === 401 ? 401 : 404);
  return new Response(upstream.body, {
    headers: { ...cacheHeaders, 'content-type': 'image/webp', 'x-content-type-options': 'nosniff' },
  });
}
