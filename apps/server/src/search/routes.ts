// REST route for search (9a). Needs a signed-in user; results are only what that user may see.
import type { Db } from '@homa/db';
import { createRoute, type OpenAPIHono } from '@hono/zod-openapi';
import { type Auth, requireUser, type UserVars } from '@/auth';
import { errorResponses as errors, jsonContent, newApi } from '@/http/openapi';
import { SearchQuery, SearchResults } from './schemas';
import { search } from './search-service';

const r = {
  search: createRoute({
    method: 'get',
    path: '/search',
    operationId: 'search',
    tags: ['Search'],
    summary: 'Find your events, tasks and routines, and event titles on calendars shared with you',
    request: { query: SearchQuery },
    responses: {
      200: jsonContent(SearchResults, 'Best matches first'),
      400: errors[400],
      401: errors[401],
    },
  }),
};

/** Search routes. Without `deps` (the OpenAPI dump) they're described but answer 401. */
export function searchApi(deps?: { db: Db; auth: Auth }): OpenAPIHono<UserVars> {
  const app = newApi<UserVars>();
  app.use('/search', requireUser(deps?.auth));
  return app.openapi(r.search, async (c) => {
    // requireUser answers 401 without deps, so this only runs with a database.
    if (!deps) throw new Error('search ran without a database');
    return c.json({ results: await search(deps.db, c.var.userId, c.req.valid('query')) }, 200);
  });
}
