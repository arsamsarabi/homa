// The public feed route, GET /feeds/{token}.ics (7g): no session, the token is the credential.
// Mounted outside /api. Unknown or revoked tokens are a 404. Rate-limited per address and per link.
import { NotFoundError, TooManyRequestsError } from '@homa/core';
import type { Db } from '@homa/db';
import { Hono } from 'hono';
import { clientIp } from '@/http/client-ip';
import { fixedWindow } from '@/polls/rate-limit';
import { feedIcs, hashFeedToken } from './feed';

const FILE = /^([A-Za-z0-9_-]{43})\.ics$/;

export function feedsApi(deps: { db: Db; trustedProxy?: boolean }): Hono {
  const app = new Hono();
  // Each app gets its own counters. Calendar apps poll hourly, so 60 a minute is plenty.
  const perIp = fixedWindow(60, 60_000);
  const perLink = fixedWindow(60, 60_000);
  app.get('/feeds/:file', async (c) => {
    if (!perIp(clientIp(c, deps.trustedProxy))) throw new TooManyRequestsError();
    const token = FILE.exec(c.req.param('file'))?.[1];
    if (!token) throw new NotFoundError();
    const hash = hashFeedToken(token);
    if (!perLink(hash)) throw new TooManyRequestsError();
    return c.body(await feedIcs(deps.db, hash), 200, {
      'content-type': 'text/calendar; charset=utf-8',
      'cache-control': 'private, max-age=300',
    });
  });
  return app;
}
