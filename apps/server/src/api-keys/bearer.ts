// `Authorization: Bearer <key>` on /api/* (9b). A good key stands in for a session: requireUser
// takes its user from `apiKeyUserId`. Keys outside their scopes, or on blocked routes, get 403;
// unknown, revoked or expired keys and banned people's keys get 401. No header: nothing changes.

import { type Db, repo } from '@homa/db';
import type { MiddlewareHandler } from 'hono';
import { createMiddleware } from 'hono/factory';
import type { Auth, UserVars } from '@/auth';
import { requireFeature } from '@/billing';
import { checkKey } from './api-keys-service';
import { keyAccess } from './scopes';

export const INVALID_KEY = 'That API key is unknown, revoked or expired.';
export const KEY_NOT_ALLOWED = "This API key isn't allowed to do that.";

/** The key in an `Authorization: Bearer` header, or null when there isn't one. */
export function bearerKey(header: string | undefined): string | null {
  const m = header?.match(/^Bearer\s+(\S+)\s*$/i);
  return m?.[1] ?? null;
}

export function apiKeyAuth(deps: { db: Db; auth: Auth }): MiddlewareHandler<UserVars> {
  return createMiddleware<UserVars>(async (c, next) => {
    const key = bearerKey(c.req.header('authorization'));
    if (!key) return next();
    const check = await checkKey(deps.auth, key);
    if (!check.ok || (await repo.isBanned(deps.db, check.userId))) return c.json({ error: INVALID_KEY }, 401);
    if (keyAccess(check.scopes, c.req.method, c.req.path) === 'forbidden')
      return c.json({ error: KEY_NOT_ALLOWED }, 403);
    await requireFeature(deps.db, check.userId, 'apiKeys');
    c.set('apiKeyUserId', check.userId);
    await next();
  });
}
