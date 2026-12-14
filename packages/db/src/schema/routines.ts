// Routines and their runs (phase 8a). See docs/design/phase-8a-routines.md ("The routine", "Data").
import { sql } from 'drizzle-orm';
import { boolean, check, date, index, integer, pgTable, smallint, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { users } from './auth';
import { calendars, events } from './calendar';

/** A habit-like activity Homa places in free time, such as "Gym, 3 times a week, 1 hour, mornings". */
export const routines = pgTable(
  'routines',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    color: text('color').notNull().default('#7d7fa3'),
    notes: text('notes'),
    durationMinutes: integer('duration_minutes').notNull(),
    perWeek: smallint('per_week').notNull(),
    /** Allowed weekdays as bits, bit 0 = Sunday (as for 7c polls). */
    days: smallint('days').notNull().default(127),
    timeOfDay: text('time_of_day', { enum: ['any', 'morning', 'afternoon', 'evening', 'custom'] })
      .notNull()
      .default('any'),
    /** For `custom`: minutes after local midnight, `window_from < window_to <= 1440`. */
    windowFrom: smallint('window_from'),
    windowTo: smallint('window_to'),
    /** Where runs go; null once that calendar is deleted (nothing is placed until another is picked). */
    calendarId: uuid('calendar_id').references(() => calendars.id, { onDelete: 'set null' }),
    /** A reminder before each run, in minutes; null for none. */
    reminderMinutes: integer('reminder_minutes'),
    /** People from the directory, as notes only (8a). */
    participants: text('participants').array().notNull().default(sql`'{}'`),
    /** Ask "Did you do it?" after each run. */
    nudge: boolean('nudge').notNull().default(true),
    /** The IANA zone its weeks, time of day and daily placing are in. */
    tz: text('tz').notNull(),
    /** The local date (in `tz`) the daily job last placed it. */
    lastPlacedOn: date('last_placed_on'),
    pausedAt: timestamp('paused_at', { withTimezone: true }),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index('routines_user_idx').on(t.userId),
    check('routines_duration', sql`${t.durationMinutes} between 5 and 720`),
    check('routines_per_week', sql`${t.perWeek} between 1 and 14`),
    check('routines_days', sql`${t.days} between 1 and 127`),
    check('routines_time_of_day', sql`${t.timeOfDay} in ('any', 'morning', 'afternoon', 'evening', 'custom')`),
    check(
      'routines_window',
      sql`${t.timeOfDay} <> 'custom' or (${t.windowFrom} is not null and ${t.windowTo} is not null and ${t.windowFrom} >= 0 and ${t.windowTo} <= 1440 and ${t.windowFrom} < ${t.windowTo})`,
    ),
    check('routines_reminder', sql`${t.reminderMinutes} is null or ${t.reminderMinutes} between 0 and 40320`),
  ],
);

/** One time you do a routine (a "session" in the UI), linked to the event that holds it. */
export const routineRuns = pgTable(
  'routine_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    routineId: uuid('routine_id')
      .notNull()
      .references(() => routines.id, { onDelete: 'cascade' }),
    /** Null once the event is deleted; an open run then counts as skipped. */
    eventId: uuid('event_id')
      .unique()
      .references(() => events.id, { onDelete: 'set null' }),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    status: text('status', { enum: ['open', 'done', 'skipped'] })
      .notNull()
      .default('open'),
    checkedAt: timestamp('checked_at', { withTimezone: true }),
    /** Optional short note after the session is done: how it went. Separate from the routine's notes. */
    completionNote: text('completion_note'),
    /** When the "Did you do it?" nudge went out; null until then. */
    nudgedAt: timestamp('nudged_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('routine_runs_routine_idx').on(t.routineId, t.startsAt),
    // The nudge job's sweep: open runs not nudged yet, by end.
    index('routine_runs_nudge_idx').on(t.endsAt).where(sql`${t.status} = 'open' and ${t.nudgedAt} is null`),
    check('routine_runs_status', sql`${t.status} in ('open', 'done', 'skipped')`),
    check('routine_runs_completion_note', sql`${t.completionNote} is null or char_length(${t.completionNote}) <= 500`),
  ],
);
