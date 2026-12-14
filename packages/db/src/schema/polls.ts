// Group date-finding: polls, their candidate slots, participants and ranked answers, and the
// events a finalized poll made. See docs/design/phase-7-polls.md.
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './auth';
import { calendars, events } from './calendar';

export const POLL_STATUSES = ['draft', 'open', 'closed', 'finalized', 'cancelled'] as const;
export const POLL_MODES = ['slots', 'trip', 'window'] as const;
export const MARK_LEVELS = ['free', 'maybe', 'cannot'] as const;
/** Poll notifications: opened, answers close tomorrow, answers are in, set, cancelled, renamed. */
export const POLL_NOTICES = ['opened', 'closing', 'closed', 'finalized', 'cancelled', 'renamed'] as const;

export const polls = pgTable(
  'polls',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizerUserId: text('organizer_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description'),
    location: text('location'),
    locationLat: doublePrecision('location_lat'),
    locationLng: doublePrecision('location_lng'),
    durationMinutes: integer('duration_minutes').notNull(),
    /** The organizer's zone when the poll was made, for emails. */
    tz: text('tz').notNull(),
    mode: text('mode', { enum: POLL_MODES }).notNull().default('slots'),
    status: text('status', { enum: POLL_STATUSES }).notNull().default('draft'),
    deadline: timestamp('deadline', { withTimezone: true }),
    /** People who must be able to come; null means everyone. */
    quorum: integer('quorum'),
    /** Hold every slot for the organizer while the poll is open. */
    holds: boolean('holds').notNull().default(false),
    /** Where the organizer's event goes when the poll is finalized. */
    calendarId: uuid('calendar_id').references(() => calendars.id, { onDelete: 'set null' }),
    finalSlotId: uuid('final_slot_id'),
    /** The deadline-tomorrow notice went out (so it goes once). */
    remindedAt: timestamp('reminded_at', { withTimezone: true }),
    openedAt: timestamp('opened_at', { withTimezone: true }),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    finalizedAt: timestamp('finalized_at', { withTimezone: true }),
    /** The share link's version; null (never on) or negative (the last version, turned off) means off. */
    joinVersion: integer('join_version'),
    /** Trip and window polls: the days people paint, inclusive, in the poll's zone. */
    windowFrom: date('window_from', { mode: 'string' }),
    windowTo: date('window_to', { mode: 'string' }),
    minNights: integer('min_nights'),
    maxNights: integer('max_nights'),
    /** Allowed trip start weekdays as bits (bit 0 = Sunday); null = any. */
    startDays: integer('start_days'),
    /** The trip must cover a Saturday night. */
    weekend: boolean('weekend').notNull().default(false),
    /** Window polls: daily hours, minutes after midnight. */
    dayFrom: integer('day_from'),
    dayTo: integer('day_to'),
    /** The chosen time, for every mode (UTC midnights for a trip, like all-day events). */
    finalStart: timestamp('final_start', { withTimezone: true }),
    finalEnd: timestamp('final_end', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index('polls_organizer_idx').on(t.organizerUserId),
    index('polls_open_deadline_idx').on(t.deadline).where(sql`${t.status} = 'open'`),
    check('polls_duration', sql`${t.durationMinutes} between 5 and 1440`),
    check('polls_quorum', sql`${t.quorum} is null or ${t.quorum} >= 1`),
    check(
      'polls_location_coords',
      sql`(${t.locationLat} is null and ${t.locationLng} is null) or (${t.locationLat} is not null and ${t.locationLng} is not null and ${t.locationLat} between -90 and 90 and ${t.locationLng} between -180 and 180)`,
    ),
    // coalesce: a null comparison would pass a check, so a missing field fails it instead.
    check(
      'polls_mode_fields',
      sql`coalesce(case ${t.mode}
        when 'slots' then ${t.windowFrom} is null and ${t.minNights} is null and ${t.dayFrom} is null
        when 'trip' then ${t.windowFrom} is not null and ${t.windowTo} >= ${t.windowFrom}
          and ${t.minNights} between 1 and 30 and ${t.maxNights} between ${t.minNights} and 30
        else ${t.windowFrom} is not null and ${t.windowTo} >= ${t.windowFrom}
          and ${t.dayFrom} between 0 and 1410 and ${t.dayTo} between ${t.dayFrom} + 30 and 1440 end, false)`,
    ),
  ],
);

export const pollSlots = pgTable(
  'poll_slots',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    pollId: uuid('poll_id')
      .notNull()
      .references(() => polls.id, { onDelete: 'cascade' }),
    startAt: timestamp('start_at', { withTimezone: true }).notNull(),
    endAt: timestamp('end_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    unique('poll_slots_poll_start_key').on(t.pollId, t.startAt),
    check('poll_slots_order', sql`${t.endAt} > ${t.startAt}`),
  ],
);

export const pollParticipants = pgTable(
  'poll_participants',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    pollId: uuid('poll_id')
      .notNull()
      .references(() => polls.id, { onDelete: 'cascade' }),
    /** Null for a guest. */
    userId: text('user_id').references(() => users.id, { onDelete: 'cascade' }),
    /** A guest's address, lower-cased; null for members and share-link guests who gave none. */
    guestEmail: text('guest_email'),
    /** The name a guest typed; null until they do. */
    guestName: text('guest_name'),
    /** Signed into a guest's link; bumping it kills the old link. Null for members. */
    linkVersion: integer('link_version'),
    required: boolean('required').notNull().default(false),
    /** Hold the slots this person ranked while the poll is open. */
    holds: boolean('holds').notNull().default(false),
    respondedAt: timestamp('responded_at', { withTimezone: true }),
  },
  (t) => [
    unique('poll_participants_poll_user_key').on(t.pollId, t.userId),
    unique('poll_participants_poll_email_key').on(t.pollId, t.guestEmail),
    index('poll_participants_user_idx').on(t.userId),
    check('poll_participants_member_or_guest', sql`(${t.userId} is not null) <> (${t.linkVersion} is not null)`),
  ],
);

export const pollAnswers = pgTable(
  'poll_answers',
  {
    participantId: uuid('participant_id')
      .notNull()
      .references(() => pollParticipants.id, { onDelete: 'cascade' }),
    slotId: uuid('slot_id')
      .notNull()
      .references(() => pollSlots.id, { onDelete: 'cascade' }),
    /** 1 is best; null means "can't make it". A missing row means unranked. */
    rank: integer('rank'),
  },
  (t) => [
    primaryKey({ columns: [t.participantId, t.slotId] }),
    check('poll_answers_rank', sql`${t.rank} is null or ${t.rank} >= 1`),
  ],
);

/** Painted answers: one row per participant and cell (a day's midnight, or a half-hour). A missing row is unknown. */
export const pollMarks = pgTable(
  'poll_marks',
  {
    participantId: uuid('participant_id')
      .notNull()
      .references(() => pollParticipants.id, { onDelete: 'cascade' }),
    at: timestamp('at', { withTimezone: true }).notNull(),
    level: text('level', { enum: MARK_LEVELS }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.participantId, t.at] })],
);

/** Events a finalized poll made: the organizer's and each participant's copy. Their time and place are the poll's. */
export const pollEvents = pgTable(
  'poll_events',
  {
    eventId: uuid('event_id')
      .primaryKey()
      .references(() => events.id, { onDelete: 'cascade' }),
    pollId: uuid('poll_id')
      .notNull()
      .references(() => polls.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** The organizer's event, whose title and description the copies follow. */
    organizer: boolean('organizer').notNull().default(false),
  },
  (t) => [index('poll_events_poll_idx').on(t.pollId)],
);
