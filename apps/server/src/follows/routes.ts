// REST routes for following people and for your followers (7g). Every route needs a signed-in user.
import type { Db } from '@homa/db';
import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi';
import { type Auth, requireUser, type UserVars } from '@/auth';
import { errorResponses as errors, jsonContent, newApi } from '@/http/openapi';
import type { NotifySettings } from '@/reminders';
import * as follows from './follows-service';
import { FeedLink, Follow, Follower, PersonId } from './schemas';

const tags = ['Follows'];
const r = {
  listFollows: createRoute({
    method: 'get',
    path: '/follows',
    operationId: 'listFollows',
    tags,
    summary: 'The people you follow, by name',
    responses: { 200: jsonContent(z.array(Follow), 'Follows'), 401: errors[401] },
  }),
  follow: createRoute({
    method: 'put',
    path: '/follows/{personId}',
    operationId: 'follow',
    tags,
    summary: 'Follow a person whose calendars you can see (again: no change)',
    request: { params: PersonId },
    responses: { 200: jsonContent(Follow, 'Following'), 400: errors[400], 401: errors[401], 404: errors[404] },
  }),
  unfollow: createRoute({
    method: 'delete',
    path: '/follows/{personId}',
    operationId: 'unfollow',
    tags,
    summary: 'Stop following a person',
    request: { params: PersonId },
    responses: { 204: { description: 'Unfollowed' }, 401: errors[401], 404: errors[404] },
  }),
  makeFeed: createRoute({
    method: 'post',
    path: '/follows/{personId}/feed',
    operationId: 'makeFollowFeed',
    tags,
    summary: 'Make a private ICS link for this follow, replacing any earlier one',
    request: { params: PersonId },
    responses: { 200: jsonContent(FeedLink, 'The new link'), 401: errors[401], 404: errors[404] },
  }),
  dropFeed: createRoute({
    method: 'delete',
    path: '/follows/{personId}/feed',
    operationId: 'dropFollowFeed',
    tags,
    summary: 'Turn off the private ICS link for this follow',
    request: { params: PersonId },
    responses: { 204: { description: 'Turned off' }, 401: errors[401], 404: errors[404] },
  }),
  listFollowers: createRoute({
    method: 'get',
    path: '/followers',
    operationId: 'listFollowers',
    tags,
    summary: 'The people who follow you, with their effective level',
    responses: { 200: jsonContent(z.array(Follower), 'Followers'), 401: errors[401] },
  }),
  removeFollower: createRoute({
    method: 'delete',
    path: '/followers/{personId}',
    operationId: 'removeFollower',
    tags,
    summary: 'Remove a follower (they can follow again while they can see you)',
    request: { params: PersonId },
    responses: { 204: { description: 'Removed' }, 401: errors[401], 404: errors[404] },
  }),
};

const PATHS = ['/follows', '/follows/*', '/followers', '/followers/*'];
const iso = <T extends { createdAt: Date }>(v: T): Omit<T, 'createdAt'> & { createdAt: string } => ({
  ...v,
  createdAt: v.createdAt.toISOString(),
});

/** Follow routes. Without `deps` (the OpenAPI dump) they're described but answer 401. */
export function followsApi(deps?: { db: Db; auth: Auth; notify?: NotifySettings }): OpenAPIHono<UserVars> {
  const app = newApi<UserVars>();
  for (const path of PATHS) app.use(path, requireUser(deps?.auth));

  const db = (): Db => {
    // requireUser answers 401 without deps, so handlers only run with a database.
    if (!deps) throw new Error('follow routes ran without a database');
    return deps.db;
  };
  const personId = (c: { req: { valid: (k: 'param') => { personId: string } } }): string =>
    c.req.valid('param').personId;

  return app
    .openapi(r.listFollows, async (c) => c.json((await follows.listFollows(db(), c.var.userId)).map(iso), 200))
    .openapi(r.follow, async (c) => c.json(iso(await follows.follow(db(), c.var.userId, personId(c))), 200))
    .openapi(r.unfollow, async (c) => {
      await follows.unfollow(db(), c.var.userId, personId(c));
      return c.body(null, 204);
    })
    .openapi(r.makeFeed, async (c) => {
      // HOMA_URL; the server always passes notify settings, only some tests leave them out.
      const appUrl = deps?.notify?.appUrl;
      if (!appUrl) throw new Error('feed links need HOMA_URL');
      return c.json({ url: await follows.makeFeed(db(), c.var.userId, personId(c), appUrl) }, 200);
    })
    .openapi(r.dropFeed, async (c) => {
      await follows.dropFeed(db(), c.var.userId, personId(c));
      return c.body(null, 204);
    })
    .openapi(r.listFollowers, async (c) => c.json((await follows.listFollowers(db(), c.var.userId)).map(iso), 200))
    .openapi(r.removeFollower, async (c) => {
      await follows.removeFollower(db(), c.var.userId, personId(c));
      return c.body(null, 204);
    });
}
