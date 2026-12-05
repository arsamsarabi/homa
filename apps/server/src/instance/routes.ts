// REST routes for the instance: its public face, and the settings only the admin can change.
import type { Db } from '@homa/db';
import { createRoute, type OpenAPIHono, type z } from '@hono/zod-openapi';
import { type Auth, requireAdmin, type UserVars } from '@/auth';
import type { OidcSettings } from '@/config';
import type { SyncSettings } from '@/connections';
import { errorResponses as errors, jsonBody, jsonContent, newApi, version } from '@/http/openapi';
import type { NotifySettings } from '@/reminders';
import * as instance from './instance-service';
import { InstanceSettings, InstanceSettingsPatch, PublicInstance, UpdateStatus } from './schemas';
import type { Update } from './update-check';

const tags = ['Instance'];
const r = {
  getInstance: createRoute({
    method: 'get',
    path: '/instance',
    operationId: 'getInstance',
    tags,
    summary: "The instance's name, whether sign-ups are open and whether it still needs its admin",
    responses: { 200: jsonContent(PublicInstance, 'The instance') },
  }),
  getInstanceSettings: createRoute({
    method: 'get',
    path: '/admin/instance',
    operationId: 'getInstanceSettings',
    tags,
    summary: "The instance's settings (admin only)",
    responses: { 200: jsonContent(InstanceSettings, 'Settings'), 401: errors[401], 403: errors[403] },
  }),
  updateInstanceSettings: createRoute({
    method: 'patch',
    path: '/admin/instance',
    operationId: 'updateInstanceSettings',
    tags,
    summary: "Change the instance's settings (admin only)",
    request: jsonBody(InstanceSettingsPatch),
    responses: {
      200: jsonContent(InstanceSettings, 'The settings after the change'),
      400: errors[400],
      401: errors[401],
      403: errors[403],
    },
  }),
  getUpdateStatus: createRoute({
    method: 'get',
    path: '/admin/update',
    operationId: 'getUpdateStatus',
    tags,
    summary: 'The running version, and whether a newer Homa release is out (admin only)',
    description: 'The server asks GitHub at most every 6 hours. HOMA_UPDATE_CHECK=false turns the check off.',
    responses: { 200: jsonContent(UpdateStatus, 'Version and update'), 401: errors[401], 403: errors[403] },
  }),
};

const out = (s: instance.InstanceSettings): z.infer<typeof InstanceSettings> => InstanceSettings.parse(s);

/** Instance routes. Without `deps` (the OpenAPI dump) they're described but don't run. */
export function instanceApi(deps?: {
  db: Db;
  auth: Auth;
  sync?: SyncSettings;
  notify?: NotifySettings;
  demo?: boolean;
  oidc?: OidcSettings | null;
  /** Ask GitHub for newer releases; off by default, so tests and the demo never do. */
  updateCheck?: () => Promise<Update | null>;
}): OpenAPIHono<UserVars> {
  const app = newApi<UserVars>();
  app.use('/admin/instance', requireAdmin(deps?.auth));
  app.use('/admin/update', requireAdmin(deps?.auth));

  const db = (): Db => {
    // requireAdmin answers 401 without deps; the public route is never called without them.
    if (!deps) throw new Error('instance routes ran without a database');
    return deps.db;
  };

  return app
    .openapi(r.getInstance, async (c) =>
      c.json(
        PublicInstance.parse(
          // Each provider needs both its OAuth client and the key its tokens are stored with.
          await instance.getPublicInstance(db(), {
            googleCalendar: Boolean(deps?.sync?.google && deps.sync.key),
            microsoftCalendar: Boolean(deps?.sync?.microsoft && deps.sync.key),
            passwordReset: Boolean(deps?.notify?.sendMail),
            demo: Boolean(deps?.demo),
            oidc: deps?.oidc ? { name: deps.oidc.name, redirectUri: deps.oidc.redirectUri } : null,
          }),
        ),
        200,
      ),
    )
    .openapi(r.getInstanceSettings, async (c) => c.json(out(await instance.getInstanceSettings(db())), 200))
    .openapi(r.updateInstanceSettings, async (c) =>
      c.json(out(await instance.updateInstanceSettings(db(), c.req.valid('json'))), 200),
    )
    .openapi(r.getUpdateStatus, async (c) =>
      c.json({ current: version, update: deps?.updateCheck ? await deps.updateCheck() : null }, 200),
    );
}
