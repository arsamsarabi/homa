// REST routes for managing API keys (9b). Session only: the Bearer middleware refuses every key here.
import type { Db } from '@homa/db';
import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi';
import { type Auth, requireUser, type UserVars } from '@/auth';
import { requireFeature } from '@/billing';
import { errorResponses as errors, jsonBody, jsonContent, newApi } from '@/http/openapi';
import { createKey, listKeys, revokeKey } from './api-keys-service';
import { ApiKeyInput, ApiKeyList, CreatedApiKey } from './schemas';

const tags = ['API keys'];
const r = {
  list: createRoute({
    method: 'get',
    path: '/api-keys',
    operationId: 'listApiKeys',
    tags,
    summary: 'Your API keys, newest first (never the secrets). Needs a session, not a key.',
    responses: { 200: jsonContent(ApiKeyList, 'Keys'), 401: errors[401], 403: errors[403] },
  }),
  create: createRoute({
    method: 'post',
    path: '/api-keys',
    operationId: 'createApiKey',
    tags,
    summary: 'Make an API key. The secret is in this response only. Needs a session, not a key.',
    request: jsonBody(ApiKeyInput),
    responses: {
      201: jsonContent(CreatedApiKey, 'Created'),
      400: errors[400],
      401: errors[401],
      402: errors[402],
      403: errors[403],
    },
  }),
  revoke: createRoute({
    method: 'delete',
    path: '/api-keys/{id}',
    operationId: 'revokeApiKey',
    tags,
    summary: 'Revoke an API key; it stops working at once. Needs a session, not a key.',
    request: { params: z.object({ id: z.string().min(1).max(100) }) },
    responses: { 204: { description: 'Revoked' }, 401: errors[401], 403: errors[403], 404: errors[404] },
  }),
};

/** API key routes. Without `deps` (the OpenAPI dump) they're described but answer 401. */
export function apiKeysApi(deps?: { db: Db; auth: Auth }): OpenAPIHono<UserVars> {
  const app = newApi<UserVars>();
  app.use('/api-keys', requireUser(deps?.auth));
  app.use('/api-keys/*', requireUser(deps?.auth));
  const need = (): Auth => {
    // requireUser answers 401 without deps, so this only runs with auth.
    if (!deps) throw new Error('API keys ran without auth');
    return deps.auth;
  };
  return app
    .openapi(r.list, async (c) => c.json({ keys: await listKeys(need(), c.req.raw.headers) }, 200))
    .openapi(r.create, async (c) => {
      const input = c.req.valid('json');
      // CalDAV app passwords are free; keys that reach /api or MCP are not.
      if (!(input.scopes.length === 1 && input.scopes[0] === 'dav') && deps)
        await requireFeature(deps.db, c.var.userId, 'apiKeys');
      return c.json(await createKey(need(), c.var.userId, input), 201);
    })
    .openapi(r.revoke, async (c) => {
      await revokeKey(need(), c.req.raw.headers, c.req.valid('param').id);
      return c.body(null, 204);
    });
}
