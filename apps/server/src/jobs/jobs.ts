// Scheduled jobs on pg-boss. Each handler calls a service and logs counts.
import type { Db } from '@homa/db';
import { PgBoss } from 'pg-boss';
import { purgeExpiredAuth } from '@/auth';
import { bookingMail, expirePendingBookings } from '@/booking';
import { extendHorizon } from '@/calendar';
import { pushDueOutboxes, type SyncSettings, syncDueConnections } from '@/connections';
import { errorFields, log } from '@/log';
import { purgePlanConfirmations } from '@/plan';
import { closeDuePolls } from '@/polls';
import { deliverReminders, type NotifySettings, type PushSettings, reminderSenders } from '@/reminders';
import { nudgeEndedRuns, placeDueRoutines } from '@/routines';

export const PURGE_AUTH = 'maintenance.purge-auth';
export const EXTEND_HORIZON = 'calendar.extend-horizon';
export const SYNC_CONNECTIONS = 'sync.connections';
export const SYNC_OUTBOX = 'sync.outbox';
export const DELIVER_REMINDERS = 'reminders.deliver';
export const CLOSE_POLLS = 'polls.close-due';
export const PLACE_ROUTINES = 'routines.place-daily';
export const NUDGE_ROUTINES = 'routines.nudge';
export const PURGE_PLAN_CONFIRMATIONS = 'plan.purge-confirmations';
export const EXPIRE_BOOKINGS = 'bookings.expire';

type Schedule = { name: string; cron: string; run: (db: Db) => Promise<unknown> };

const schedules = (sync: SyncSettings, push: PushSettings, notify: NotifySettings): Schedule[] => [
  { name: PURGE_AUTH, cron: '17 3 * * *', run: purgeExpiredAuth }, // daily, 03:17 UTC
  { name: PURGE_PLAN_CONFIRMATIONS, cron: '29 3 * * *', run: (db: Db): Promise<unknown> => purgePlanConfirmations(db) }, // daily, 03:29 UTC
  {
    name: EXTEND_HORIZON,
    cron: '41 2 * * *',
    run: async (db: Db): Promise<{ events: number }> => ({ events: await extendHorizon(db) }),
  }, // daily, 02:41 UTC
  // Every 5 minutes, syncs the connections last tried more than HOMA_SYNC_INTERVAL_MINUTES ago.
  { name: SYNC_CONNECTIONS, cron: '*/5 * * * *', run: (db: Db): Promise<unknown> => syncDueConnections(db, sync) },
  // Every minute, pushes local changes waiting in the outbox of two-way (CalDAV, Google, Microsoft) calendars.
  { name: SYNC_OUTBOX, cron: '* * * * *', run: (db: Db): Promise<unknown> => pushDueOutboxes(db, sync) },
  // Every minute, notifies due reminders and sends their deliveries (web push, email, ntfy, Gotify, webhooks).
  {
    name: DELIVER_REMINDERS,
    cron: '* * * * *',
    run: (db: Db): Promise<unknown> => deliverReminders(db, reminderSenders(push, notify)),
  },
  // Every minute, closes polls past their deadline and tells people answers close within a day.
  { name: CLOSE_POLLS, cron: '* * * * *', run: (db: Db): Promise<unknown> => closeDuePolls(db) },
  // Hourly; places each active routine once a day, from 03:00 in its own zone (see placeDueRoutines).
  { name: PLACE_ROUTINES, cron: '23 * * * *', run: (db: Db): Promise<unknown> => placeDueRoutines(db) },
  // Every minute, asks "Did you do it?" after routine sessions that just ended; reminders.deliver sends it.
  {
    name: NUDGE_ROUTINES,
    cron: '* * * * *',
    run: async (db: Db): Promise<{ nudged: number }> => ({ nudged: await nudgeEndedRuns(db) }),
  },
  // Every 5 minutes, lets pending bookings lapse 48 hours after they were made, emailing the guest.
  {
    name: EXPIRE_BOOKINGS,
    cron: '*/5 * * * *',
    run: (db: Db): Promise<unknown> => expirePendingBookings(db, bookingMail({ notify, secret: notify.linkSecret })),
  },
];

export async function startWorker(
  databaseUrl: string,
  db: Db,
  sync: SyncSettings,
  push: PushSettings,
  notify: NotifySettings,
): Promise<PgBoss> {
  const boss = new PgBoss(databaseUrl);
  boss.on('error', (err) => log.error('pg-boss error', errorFields(err)));
  await boss.start();
  for (const job of schedules(sync, push, notify)) {
    await boss.createQueue(job.name);
    await boss.schedule(job.name, job.cron);
    await boss.work(job.name, async () => {
      log.info('job done', { job: job.name, result: await job.run(db) });
    });
  }
  return boss;
}
