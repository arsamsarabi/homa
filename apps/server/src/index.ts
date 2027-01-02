// Entry point. HOMA_ROLE picks what this process runs: the API, the job worker, or both.

import { createDb, repo, runMigrations } from '@homa/db';
import type { PgBoss } from 'pg-boss';
import { createAuth } from './auth';
import { setBilling } from './billing';
import { billingSettingsFrom } from './billing/settings';
import { bookingMail } from './booking';
import { type Config, loadConfig, oidcFrom, passkeyFrom } from './config';
import { syncSettingsFrom } from './connections';
import { seedDemo } from './demo';
import { createApp } from './http';
import { version } from './http/openapi';
import { createSetupGate } from './instance';
import { getInstanceSettings } from './instance/instance-service';
import { createUpdateCheck } from './instance/update-check';
import { startWorker } from './jobs';
import { log } from './log';
import { setPrivateDirectory } from './people';
import { notifySettingsFrom, pushSettingsFrom } from './reminders';

const config = loadConfig();
setBilling(config.HOMA_BILLING);
const billing = billingSettingsFrom(config);
setPrivateDirectory(config.HOMA_PRIVATE_DIRECTORY);
const { db, pool } = createDb(config.DATABASE_URL);
const role: Config['HOMA_ROLE'] = config.HOMA_ROLE;
const sync = syncSettingsFrom(config);
const push = pushSettingsFrom(db, config);
const notify = notifySettingsFrom(config);
const oidc = oidcFrom(config);

// Only the API applies migrations, so a separate worker never races it.
if (role !== 'worker') {
  await runMigrations(db);
  log.info('migrations applied');
}

// Until the first account exists, signing up needs this code; print it now so it's in the log.
/** Every request body, before routes and their own limits. */
const MAX_BODY_BYTES = 8 * 1024 * 1024;

const setupGate = createSetupGate({
  fixed: config.HOMA_SETUP_CODE,
  announce: (code: string): void =>
    log.warn(`first-run setup code: ${code} (enter it on the setup page to create the admin)`, { setupCode: code }),
  onLock: (): void =>
    log.error('too many wrong setup codes: restart Homa to get a new code and set up the admin account'),
});
// A demo instance seeds its shared account instead of waiting for an admin.
if (role !== 'worker' && config.HOMA_DEMO && (await repo.countUsers(db)) === 0) {
  await seedDemo(db, { secret: config.BETTER_AUTH_SECRET, baseURL: config.HOMA_URL });
  log.info('demo data seeded');
}
if (role !== 'worker' && (await repo.countUsers(db)) === 0) setupGate.current();

// Connected calendars' credentials can't be read without the key they were encrypted with.
if (!sync.key && (await repo.countConnections(db)) > 0) {
  log.error(
    'HOMA_ENCRYPTION_KEY is not set, but this instance has connected calendars. Set it to the key they were added with.',
  );
  await pool.end();
  process.exit(1);
}

const server =
  role === 'worker'
    ? undefined
    : Bun.serve({
        port: config.PORT,
        // The largest bodies are imports (5 MB); Bun's default would read 128 MB before any check.
        maxRequestBodySize: MAX_BODY_BYTES,
        fetch: createApp(
          {
            db,
            auth: createAuth(db, {
              secret: config.BETTER_AUTH_SECRET,
              baseURL: config.HOMA_URL,
              setupGate,
              rateLimit: config.HOMA_AUTH_RATE_LIMIT,
              sendMail: notify.sendMail,
              requireEmailVerification: config.HOMA_REQUIRE_EMAIL_VERIFICATION,
              // rpName is the instance name at start; renaming needs a restart for the WebAuthn prompt.
              passkey: passkeyFrom(config, (await getInstanceSettings(db)).name),
              oidc,
              bookingMail: bookingMail({ notify, secret: config.BETTER_AUTH_SECRET }),
              billing,
            }),
            sync,
            billing,
            push,
            notify,
            demo: config.HOMA_DEMO,
            oidc,
            // The demo sends nothing out, this included.
            updateCheck: config.HOMA_UPDATE_CHECK && !config.HOMA_DEMO ? createUpdateCheck(version) : undefined,
            secret: config.BETTER_AUTH_SECRET,
            trustedProxy: config.HOMA_TRUSTED_PROXY,
            apiRateLimit: config.HOMA_API_RATE_LIMIT,
            maps: {
              geocoderUrl: config.HOMA_GEOCODER_URL,
              tileUrl: config.HOMA_MAP_TILE_URL,
              demo: config.HOMA_DEMO,
            },
          },
          config.HOMA_WEB_DIR,
        ).fetch,
      });

const boss: PgBoss | undefined =
  role === 'api' ? undefined : await startWorker(config.DATABASE_URL, db, sync, push, notify);

log.info('homa started', { role, ...(server && { url: `http://localhost:${server.port}` }) });

async function shutdown(): Promise<void> {
  await server?.stop();
  await boss?.stop({ graceful: true, timeout: 20_000 });
  await pool.end();
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
