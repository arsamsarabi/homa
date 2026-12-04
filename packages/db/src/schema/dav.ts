// The CalDAV change log (9d): one row per object a client can see, bumped to a new `seq` on every
// create, change and delete (a delete keeps the row as a tombstone). A collection's ctag and
// sync-token are its highest seq; an object's ETag is its row's seq. Written by triggers on
// events, overrides, event reminders, tasks and task tags (migration 0034), so every path that
// writes those rows (services, sync, imports, routines, bookings) logs inside its own transaction.
import { bigserial, boolean, index, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { users } from './auth';
import { calendars } from './calendar';

/** Changes to the events of native calendars (synced calendars aren't served). */
export const davChanges = pgTable(
  'dav_changes',
  {
    calendarId: uuid('calendar_id')
      .notNull()
      .references(() => calendars.id, { onDelete: 'cascade' }),
    uid: text('uid').notNull(),
    /** The object's name in its URL (`<name>.ics`) when a client chose one that isn't the UID; null for the UID. */
    name: text('name'),
    seq: bigserial('seq', { mode: 'number' }).notNull(),
    deleted: boolean('deleted').notNull().default(false),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.calendarId, t.uid] }),
    index('dav_changes_calendar_seq_idx').on(t.calendarId, t.seq),
  ],
);

/** Changes to a person's tasks: the `tasks` collection. */
export const davTaskChanges = pgTable(
  'dav_task_changes',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    uid: text('uid').notNull(),
    /** The object's name in its URL (`<name>.ics`) when a client chose one that isn't the UID; null for the UID. */
    name: text('name'),
    seq: bigserial('seq', { mode: 'number' }).notNull(),
    deleted: boolean('deleted').notNull().default(false),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.uid] }), index('dav_task_changes_user_seq_idx').on(t.userId, t.seq)],
);
