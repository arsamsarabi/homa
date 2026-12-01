// The caller's address, for rate limits. X-Forwarded-For is only trusted behind our own proxy
// (HOMA_TRUSTED_PROXY), and then only its last entry: the one the proxy appended itself.
import type { Context } from 'hono';
import { getConnInfo } from 'hono/bun';

export function clientIp(c: Context, trustedProxy = false): string {
  if (trustedProxy) {
    const last = c.req.header('x-forwarded-for')?.split(',').at(-1)?.trim();
    if (last) return last;
  }
  try {
    return getConnInfo(c).remote.address ?? 'local';
  } catch {
    // No Bun server behind the request (app.request() in tests).
    return 'local';
  }
}
