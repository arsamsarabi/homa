// The MCP endpoint (9b): Streamable HTTP at /mcp, stateless (a new server and transport per
// request), authenticated with a `read` or `write` API key. Outside /api, like /feeds.

import type { Db } from '@homa/db';
import { repo } from '@homa/db';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { Hono } from 'hono';
import { bearerKey, checkKey, INVALID_KEY, KEY_NOT_ALLOWED } from '@/api-keys';
import type { Auth } from '@/auth';
import { requireFeature } from '@/billing';
import { version } from '@/http/openapi';
import { type Dispatch, registerTools } from './tools';

/** `fetch` is the whole app's, so tool calls go through /api with the same key. */
export function mcpApi(deps: { db: Db; auth: Auth; fetch: (req: Request) => Response | Promise<Response> }): Hono {
  const app = new Hono();
  app.all('/mcp', async (c) => {
    const key = bearerKey(c.req.header('authorization'));
    const check = key ? await checkKey(deps.auth, key) : null;
    if (!key || !check?.ok || (await repo.isBanned(deps.db, check.userId))) {
      c.header('WWW-Authenticate', 'Bearer');
      return c.json({ error: key ? INVALID_KEY : 'An API key is needed: Authorization: Bearer <key>' }, 401);
    }
    if (!check.scopes.includes('read') && !check.scopes.includes('write'))
      return c.json({ error: KEY_NOT_ALLOWED }, 403);
    await requireFeature(deps.db, check.userId, 'apiKeys');

    const api: Dispatch = async (method: string, path: string, body?: unknown) => {
      const res = await deps.fetch(
        new Request(new URL(`/api${path}`, c.req.url).toString(), {
          method,
          headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
          body: body === undefined ? undefined : JSON.stringify(body),
        }),
      );
      const text = await res.text();
      return { status: res.status, body: text ? (JSON.parse(text) as unknown) : null };
    };
    const server = new McpServer({ name: 'homa', version });
    registerTools(server, { userId: check.userId, scopes: check.scopes, api });
    // JSON replies, not SSE: every tool answers at once, and nothing is kept between requests.
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    await server.connect(transport);
    try {
      return await transport.handleRequest(c.req.raw);
    } finally {
      await server.close();
    }
  });
  return app;
}
