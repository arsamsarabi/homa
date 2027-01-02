// REST routes for routines and their runs (8a). Every route needs a signed-in user; another
// user's routine or run is a 404.
import type { Db } from '@homa/db';
import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi';
import { type Auth, requireUser, type UserVars } from '@/auth';
import { errorResponses as errors, jsonBody, jsonContent, newApi } from '@/http/openapi';
import { routineOut, runOut } from './responses';
import * as routines from './routines-service';
import {
  Id,
  RefillResult,
  Routine,
  RoutineInput,
  RoutinePatch,
  RoutineRun,
  RunDeleteQuery,
  RunPatch,
  RunsQuery,
} from './schemas';

const tags = ['Routines'];
const one: Record<200 | 401 | 404, ReturnType<typeof jsonContent>> = {
  200: jsonContent(Routine, 'The routine'),
  401: errors[401],
  404: errors[404],
};
const r = {
  listRoutines: createRoute({
    method: 'get',
    path: '/routines',
    operationId: 'listRoutines',
    tags,
    summary: 'Your routines (paused and archived too), with stats and the next session',
    responses: { 200: jsonContent(z.array(Routine), 'Routines'), 401: errors[401] },
  }),
  createRoutine: createRoute({
    method: 'post',
    path: '/routines',
    operationId: 'createRoutine',
    tags,
    summary: 'Create a routine; its sessions for this week and next are placed in free time',
    request: jsonBody(RoutineInput),
    responses: { 402: errors[402], 201: jsonContent(Routine, 'Created'), 400: errors[400], 401: errors[401] },
  }),
  getRoutine: createRoute({
    method: 'get',
    path: '/routines/{id}',
    operationId: 'getRoutine',
    tags,
    summary: 'A routine with its stats and next session',
    request: { params: Id },
    responses: one,
  }),
  updateRoutine: createRoute({
    method: 'patch',
    path: '/routines/{id}',
    operationId: 'updateRoutine',
    tags,
    summary: 'Change, pause or archive a routine, then top up its sessions',
    description:
      'Placed sessions keep their times; a higher target adds sessions; a new calendar takes upcoming open sessions with it.',
    request: { params: Id, ...jsonBody(RoutinePatch) },
    responses: { 402: errors[402], ...one, 400: errors[400] },
  }),
  deleteRoutine: createRoute({
    method: 'delete',
    path: '/routines/{id}',
    operationId: 'deleteRoutine',
    tags,
    summary: 'Delete a routine and its upcoming open sessions; past events stay as plain events',
    request: { params: Id },
    responses: { 204: { description: 'Deleted' }, 401: errors[401], 404: errors[404] },
  }),
  replaceRoutine: createRoute({
    method: 'post',
    path: '/routines/{id}/replace',
    operationId: 'replaceRoutineRuns',
    tags,
    summary: 'Re-place upcoming sessions: delete the open future ones and place them again',
    request: { params: Id },
    responses: one,
  }),
  listRuns: createRoute({
    method: 'get',
    path: '/routines/{id}/runs',
    operationId: 'listRoutineRuns',
    tags,
    summary: "A routine's sessions starting in [from, to), oldest first",
    request: { params: Id, query: RunsQuery },
    responses: {
      200: jsonContent(z.array(RoutineRun), 'Sessions'),
      400: errors[400],
      401: errors[401],
      404: errors[404],
    },
  }),
  updateRun: createRoute({
    method: 'patch',
    path: '/routine-runs/{id}',
    operationId: 'updateRoutineRun',
    tags,
    summary: 'Mark a session done or skipped, open it again, or change its completion note',
    request: { params: Id, ...jsonBody(RunPatch) },
    responses: { 200: jsonContent(RoutineRun, 'The session'), 400: errors[400], 401: errors[401], 404: errors[404] },
  }),
  deleteRun: createRoute({
    method: 'delete',
    path: '/routine-runs/{id}',
    operationId: 'deleteRoutineRun',
    tags,
    summary: "Delete a session's event: it counts as skipped, or with refill=true another is placed in its week",
    request: { params: Id, query: RunDeleteQuery },
    responses: { 200: jsonContent(RefillResult, 'Deleted'), 400: errors[400], 401: errors[401], 404: errors[404] },
  }),
};

const PATHS = ['/routines', '/routines/*', '/routine-runs/*'];

/** Routine routes. Without `deps` (the OpenAPI dump) they're described but answer 401. */
export function routinesApi(deps?: { db: Db; auth: Auth }): OpenAPIHono<UserVars> {
  const app = newApi<UserVars>();
  for (const path of PATHS) app.use(path, requireUser(deps?.auth));

  const db = (): Db => {
    // requireUser answers 401 without deps, so handlers only run with a database.
    if (!deps) throw new Error('routine routes ran without a database');
    return deps.db;
  };

  return app
    .openapi(r.listRoutines, async (c) =>
      c.json(
        (await routines.listRoutines(db(), c.var.userId)).map((x) => routineOut(x)),
        200,
      ),
    )
    .openapi(r.createRoutine, async (c) =>
      c.json(routineOut(await routines.createRoutine(db(), c.var.userId, c.req.valid('json'))), 201),
    )
    .openapi(r.getRoutine, async (c) =>
      c.json(routineOut(await routines.getRoutine(db(), c.var.userId, c.req.valid('param').id)), 200),
    )
    .openapi(r.updateRoutine, async (c) =>
      c.json(
        routineOut(await routines.updateRoutine(db(), c.var.userId, c.req.valid('param').id, c.req.valid('json'))),
        200,
      ),
    )
    .openapi(r.deleteRoutine, async (c) => {
      await routines.deleteRoutine(db(), c.var.userId, c.req.valid('param').id);
      return c.body(null, 204);
    })
    .openapi(r.replaceRoutine, async (c) =>
      c.json(routineOut(await routines.replaceRuns(db(), c.var.userId, c.req.valid('param').id)), 200),
    )
    .openapi(r.listRuns, async (c) => {
      const list = await routines.listRuns(db(), c.var.userId, c.req.valid('param').id, c.req.valid('query'));
      return c.json(
        list.map((x) => runOut(x)),
        200,
      );
    })
    .openapi(r.updateRun, async (c) => {
      const run = await routines.updateRun(db(), c.var.userId, c.req.valid('param').id, c.req.valid('json'));
      return c.json(runOut(run), 200);
    })
    .openapi(r.deleteRun, async (c) => {
      const refill = c.req.valid('query').refill === 'true';
      return c.json(await routines.deleteRun(db(), c.var.userId, c.req.valid('param').id, refill), 200);
    });
}
