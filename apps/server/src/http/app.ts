// The HTTP app: the /api routes, Better Auth's handler, the /feeds ICS links, the /mcp server, /dav and
// (in production) the built web app.

import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Db } from '@homa/db';
import type { OpenAPIHono } from '@hono/zod-openapi';
import { Scalar } from '@scalar/hono-api-reference';
import type { Context } from 'hono';
import { serveStatic } from 'hono/bun';
import { secureHeaders } from 'hono/secure-headers';
import { apiKeyAuth, apiKeysApi } from '@/api-keys';
import { type Auth, CLIENT_IP_HEADER } from '@/auth';
import { billingApi } from '@/billing/routes';
import type { BillingSettings } from '@/billing/settings';
import { bookingApi, bookingLinksApi, bookingMail, publicBookingApi } from '@/booking';
import { calendarApi } from '@/calendar';
import type { OidcSettings } from '@/config';
import { connectionsApi, type SyncSettings } from '@/connections';
import { davApi } from '@/dav';
import { demoGuard } from '@/demo';
import { feedsApi, feedsChanged, followsApi } from '@/follows';
import { importExportApi } from '@/import-export';
import { instanceApi } from '@/instance';
import type { Update } from '@/instance/update-check';
import { mcpApi } from '@/mcp';
import { peopleApi } from '@/people';
import { type MapSettings, placesApi } from '@/places';
import { planApi } from '@/plan';
import { guestPollsApi, pollsApi } from '@/polls';
import { channelsApi, type NotifySettings, type PushSettings, remindersApi } from '@/reminders';
import { routineLinksApi, routinesApi } from '@/routines';
import { searchApi } from '@/search';
import { settingsApi } from '@/settings';
import { tasksApi } from '@/tasks';
import { apiRateLimit } from './api-rate-limit';
import { clientIp } from './client-ip';
import { handleError, notFound } from './errors';
import { healthApi } from './health';
import { addSecuritySchemes, newApi, openApiConfig } from './openapi';
import { readyApi } from './ready';

/** Scalar's single-file browser bundle, served from this server so /api/docs needs no CDN. */
const SCALAR_JS = join(dirname(fileURLToPath(import.meta.resolve('@scalar/api-reference'))), 'browser/standalone.js');

/** The docs page's policy: Scalar's bundle from here and its nonced init script; no eval, no other origin. */
const docsCsp = (nonce: string): string =>
  [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}'`,
    // Scalar sets style attributes and injects style tags as it renders.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "worker-src 'self' blob:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
  ].join('; ');

/**
 * `sync` is the connected-calendar settings, `push` web push and `notify` the notification channels;
 * without them those routes answer 503. `demo` turns on demo mode's guard (HOMA_DEMO).
 * `oidc` is the single sign-on provider when configured from the environment.
 */
export type AppDeps = {
  db: Db;
  auth: Auth;
  sync?: SyncSettings;
  /** The payment providers that are set up. */
  billing?: BillingSettings;
  push?: PushSettings;
  notify?: NotifySettings;
  demo?: boolean;
  oidc?: OidcSettings | null;
  /** BETTER_AUTH_SECRET, which also signs poll guest links, nudge links and booking answer links. */
  secret?: string;
  /** HOMA_TRUSTED_PROXY: take the client address from X-Forwarded-For (see clientIp). */
  trustedProxy?: boolean;
  /** HOMA_API_RATE_LIMIT: requests a minute per address on /api, /mcp and /dav; unset or 0 is off. */
  apiRateLimit?: number;
  /** The cached GitHub release check behind GET /api/admin/update; none means no check. */
  updateCheck?: () => Promise<Update | null>;
  /** Geocoder and tile hosts. Unset uses the public Photon and OpenFreeMap defaults. */
  maps?: MapSettings;
};

/** The /api routes. Without `deps` (tests, the OpenAPI dump) routes that need a user answer 401. */
export function createApi(deps?: AppDeps): OpenAPIHono {
  const api = newApi();
  api.route('/', healthApi());
  api.route('/', readyApi(deps?.db));
  api.route('/', calendarApi(deps));
  api.route('/', settingsApi(deps));
  api.route('/', instanceApi(deps));
  api.route('/', importExportApi(deps));
  api.route('/', connectionsApi(deps));
  api.route('/', remindersApi(deps));
  api.route('/', channelsApi(deps));
  api.route('/', tasksApi(deps));
  api.route('/', peopleApi(deps));
  api.route('/', followsApi(deps));
  api.route('/', pollsApi(deps));
  api.route('/', routinesApi(deps));
  api.route('/', planApi(deps));
  api.route('/', searchApi(deps));
  api.route('/', apiKeysApi(deps));
  api.route('/', billingApi(deps));
  api.route('/', guestPollsApi(deps));
  api.route('/', bookingApi(deps));
  api.route('/', publicBookingApi(deps));
  api.route(
    '/',
    placesApi(
      deps
        ? {
            auth: deps.auth,
            maps: deps.maps ?? {
              geocoderUrl: 'https://photon.komoot.io',
              tileUrl: 'https://tiles.openfreemap.org',
              demo: deps.demo,
            },
            trustedProxy: deps.trustedProxy,
          }
        : undefined,
    ),
  );
  addSecuritySchemes(api);
  // Public: they describe the API, not anyone's data (9b).
  api.doc31('/openapi.json', openApiConfig);
  api.get(
    '/docs/scalar.js',
    () =>
      new Response(Bun.file(SCALAR_JS), {
        headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'public, max-age=86400' },
      }),
  );
  api.get('/docs', (c, next) => {
    const nonce = crypto.randomUUID().replaceAll('-', '');
    c.header('Content-Security-Policy', docsCsp(nonce));
    return Scalar({
      url: '/api/openapi.json',
      pageTitle: 'Homa API',
      cdn: '/api/docs/scalar.js',
      nonce,
      // The default fonts come from fonts.scalar.com.
      withDefaultFonts: false,
    })(c, next);
  });
  api.onError(handleError);
  return api;
}

/**
 * The HTTP app. Without `deps` (tests, the OpenAPI dump) the /api/auth routes are left out.
 * With `webDir` (the built SPA, relative to the working directory) it also serves the web app,
 * falling back to index.html so client-side routes load on refresh.
 */
export function createApp(deps?: AppDeps, webDir?: string): OpenAPIHono {
  const app = newApi();
  const auth = deps?.auth;
  // No framing (clickjacking), no MIME sniffing, no referrer. HSTS is the reverse proxy's call, and
  // other origins may load resources such as the logo in emails, so CORP stays off.
  app.use(
    '*',
    secureHeaders({ xFrameOptions: 'DENY', strictTransportSecurity: false, crossOriginResourcePolicy: false }),
  );
  if (deps?.apiRateLimit) {
    const limit = apiRateLimit(deps.apiRateLimit, deps.trustedProxy);
    for (const path of ['/api/*', '/mcp', '/mcp/*', '/dav', '/dav/*', '/.well-known/caldav']) {
      app.use(path, async (c, next) => {
        // Map tiles are many small GETs; they have their own per-address limit.
        if (c.req.path.startsWith('/api/maps')) return next();
        return limit(c, next);
      });
    }
  }
  if (deps?.demo) app.use('/api/*', demoGuard());
  // Any write may change what a follow feed shows (grants, levels, follows, events): drop cached feeds.
  app.use('/api/*', async (c, next) => {
    await next();
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD') feedsChanged();
  });
  // API keys (9b): before the auth handler, so no key reaches /api/auth.
  if (deps) app.use('/api/*', apiKeyAuth(deps));
  if (auth)
    app.on(['GET', 'POST'], '/api/auth/*', (c) => {
      // Whatever the client sent in this header is replaced by the address Homa trusts.
      const req = new Request(c.req.raw);
      req.headers.set(CLIENT_IP_HEADER, clientIp(c, deps?.trustedProxy));
      return auth.handler(req);
    });
  app.route('/api', createApi(deps));
  app.all('/api/*', notFound);
  // Private follow feeds (7g): outside /api and its session middleware, the token is the credential.
  if (deps) app.route('/', feedsApi(deps));
  // MCP (9b): outside /api; the API key is the credential, and tools call /api with it.
  if (deps) app.route('/', mcpApi({ db: deps.db, auth: deps.auth, fetch: (req: Request) => app.fetch(req) }));
  // CalDAV (9d): outside /api; Basic auth with an app password (a `dav` key).
  if (deps) app.route('/', davApi({ db: deps.db, auth: deps.auth, trustedProxy: deps.trustedProxy }));
  // A nudge's one-tap Done and Skip links (8a), likewise.
  if (deps?.secret) app.route('/', routineLinksApi({ db: deps.db, secret: deps.secret }));
  // A booking's cancel link and the owner's Approve and Decline links (9c), likewise.
  if (deps?.secret)
    app.route('/', bookingLinksApi({ db: deps.db, secret: deps.secret, mail: () => bookingMail(deps) }));
  app.onError(handleError);
  if (webDir) {
    app.use(
      '/*',
      serveStatic({
        root: webDir,
        onFound: (path: string, c: Context): void => {
          // Vite fingerprints everything under assets/, so those can be cached for good.
          c.header('Cache-Control', path.includes('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
        },
      }),
    );
    app.get(
      '/*',
      serveStatic({
        path: `${webDir}/index.html`,
        onFound: (_p: string, c: Context): void => c.header('Cache-Control', 'no-cache'),
      }),
    );
  }
  return app;
}
