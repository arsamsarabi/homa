// CalDAV at /dav (9d), outside /api like /feeds and /mcp. HTTP Basic: the account's email (any
// case) or username, and an app password, which is an API key with the `dav` scope. Wrong
// sign-ins are counted per address and login, and per address with a higher cap, and blocked for a
// while past either limit: a wrong password for one login doesn't lock out another person behind the
// same address. OPTIONS and the /.well-known/caldav redirect need no sign-in.
import { DAV_HEADERS, DAV_ROOT, handleDav } from '@homa/dav';
import { type Db, repo } from '@homa/db';
import { type Context, Hono } from 'hono';
import { checkKey } from '@/api-keys';
import type { Auth } from '@/auth';
import { feedsChanged } from '@/follows';
import { clientIp } from '@/http/client-ip';
import { failureLimit } from '@/polls/rate-limit';
import { davStore } from './store';

/** Wrong sign-ins per address and login before that login is blocked there for the window. */
export const DAV_FAILURE_LIMIT = 10;
/** Wrong sign-ins per address, for any logins, before the address is blocked for the window. */
export const DAV_IP_FAILURE_LIMIT = 100;
const FAILURE_WINDOW_MS = 15 * 60_000;
const CHALLENGE = { 'WWW-Authenticate': 'Basic realm="Homa", charset="UTF-8"' };
const READS = ['GET', 'HEAD', 'PROPFIND', 'REPORT', 'OPTIONS'];

/** The user name and password in an `Authorization: Basic` header, or null. */
export function basicCredentials(header: string | undefined): { login: string; password: string } | null {
  const m = header?.match(/^Basic\s+([A-Za-z0-9+/=]+)\s*$/i);
  if (!m?.[1]) return null;
  const decoded = Buffer.from(m[1], 'base64').toString('utf8');
  const colon = decoded.indexOf(':');
  if (colon < 1) return null;
  return { login: decoded.slice(0, colon), password: decoded.slice(colon + 1) };
}

export function davApi(deps: { db: Db; auth: Auth; trustedProxy?: boolean }): Hono {
  const app = new Hono();
  const failures = failureLimit(DAV_FAILURE_LIMIT, FAILURE_WINDOW_MS);
  const ipFailures = failureLimit(DAV_IP_FAILURE_LIMIT, FAILURE_WINDOW_MS);

  app.all('/.well-known/caldav', (c) => c.redirect(`${DAV_ROOT}/`, 301));

  const serve = async (c: Context): Promise<Response> => {
    if (c.req.method === 'OPTIONS') return new Response(null, { status: 200, headers: DAV_HEADERS });
    const ip = clientIp(c, deps.trustedProxy);
    const creds = basicCredentials(c.req.header('authorization'));
    if (!creds) return new Response('Sign in with your email and an app password', { status: 401, headers: CHALLENGE });
    const pair = `${ip}|${creds.login.trim().toLowerCase()}`;
    if (ipFailures.blocked(ip) || failures.blocked(pair))
      return new Response('Too many failed sign-ins. Try again later.', { status: 429 });

    const user = await repo.findDavLogin(deps.db, creds.login);
    // Checked even for an unknown login, so the answer takes as long either way.
    const check = await checkKey(deps.auth, creds.password);
    if (!user || user.banned || !check.ok || check.userId !== user.id || !check.scopes.includes('dav')) {
      failures.fail(pair);
      ipFailures.fail(ip);
      return new Response('Wrong email or app password', { status: 401, headers: CHALLENGE });
    }

    const res = await handleDav(c.req.raw, davStore(deps.db, user));
    // A write may change what a follow feed shows, as for /api writes.
    if (!READS.includes(c.req.method)) feedsChanged();
    return res;
  };
  app.all(DAV_ROOT, serve);
  app.all(`${DAV_ROOT}/*`, serve);
  return app;
}
