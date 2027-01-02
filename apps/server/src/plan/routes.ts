// REST routes for the planning wizard (8b). Both need a signed-in user; another user's task is a 404.
import type { Db } from '@homa/db';
import { createRoute, type OpenAPIHono } from '@hono/zod-openapi';
import { type Auth, requireUser, type UserVars } from '@/auth';
import { ApiError, errorResponses as errors, jsonBody, jsonContent, newApi } from '@/http/openapi';
import { confirmPlan, previewPlan } from './plan-service';
import { PlanClash, PlanConfirmed, PlanConfirmInput, PlanPreview, PlanPreviewInput } from './schemas';

const tags = ['Plan'];
const r = {
  previewPlan: createRoute({
    method: 'post',
    path: '/plan/preview',
    operationId: 'previewPlan',
    tags,
    summary: 'Propose blocks for your tasks in your free time; nothing is written',
    request: jsonBody(PlanPreviewInput),
    responses: {
      402: errors[402],
      200: jsonContent(PlanPreview, 'The candidates, busy time and the proposal'),
      400: errors[400],
      401: errors[401],
      404: errors[404],
    },
  }),
  confirmPlan: createRoute({
    method: 'post',
    path: '/plan/confirm',
    operationId: 'confirmPlan',
    tags,
    summary: 'Add the planned blocks to the calendar, all or nothing; a retry with the same key replays',
    request: jsonBody(PlanConfirmInput),
    responses: {
      402: errors[402],
      200: jsonContent(PlanConfirmed, 'The blocks made or moved'),
      400: errors[400],
      401: errors[401],
      403: errors[403],
      404: errors[404],
      409: jsonContent(PlanClash, 'Some blocks now overlap busy time or each other; nothing was written'),
      422: jsonContent(ApiError, 'This key was already used for another plan'),
    },
  }),
};

/** Plan routes. Without `deps` (the OpenAPI dump) they're described but answer 401. */
export function planApi(deps?: { db: Db; auth: Auth }): OpenAPIHono<UserVars> {
  const app = newApi<UserVars>();
  app.use('/plan/*', requireUser(deps?.auth));

  const db = (): Db => {
    // requireUser answers 401 without deps, so handlers only run with a database.
    if (!deps) throw new Error('plan routes ran without a database');
    return deps.db;
  };

  return app
    .openapi(r.previewPlan, async (c) => c.json(await previewPlan(db(), c.var.userId, c.req.valid('json')), 200))
    .openapi(r.confirmPlan, async (c) => {
      const out = await confirmPlan(db(), c.var.userId, c.req.valid('json'));
      if ('changed' in out) return c.json({ error: 'This plan changed; try again' }, 422);
      if ('clashes' in out)
        return c.json({ error: 'Some of these times are no longer free', clashes: out.clashes }, 409);
      return c.json(out.ok, 200);
    });
}
