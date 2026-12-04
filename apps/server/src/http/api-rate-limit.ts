// The general per-address limit on /api, /mcp and /dav (phase 10), on top of the tighter ones on
// sign-in, guest and booking routes and the per-key limit. It stops one client from flooding the
// server; a person using the app never comes near it.
import type { Context, MiddlewareHandler, Next } from 'hono';
import { fixedWindow } from '@/polls/rate-limit';
import { clientIp } from './client-ip';

const WINDOW_MS = 60_000;

/** Answers 429 once an address passes `perMinute` requests in a minute. */
export function apiRateLimit(perMinute: number, trustedProxy = false): MiddlewareHandler {
  const allow = fixedWindow(perMinute, WINDOW_MS);
  return async (c: Context, next: Next): Promise<Response | undefined> => {
    const ip = clientIp(c, trustedProxy);
    // 'local': no socket, so a request made inside this process (MCP tools calling /api), already counted at /mcp.
    if (ip !== 'local' && !allow(ip)) {
      c.header('Retry-After', String(WINDOW_MS / 1000));
      return c.json({ message: 'Too many requests. Wait a minute and try again.' }, 429);
    }
    await next();
  };
}
