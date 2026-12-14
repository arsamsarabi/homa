// Booking pages (phase 9c): booking types people book through a public link, and the bookings made.
// See docs/design/phase-9-platform.md ("9c: Booking pages" and "9c addition: approval").
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './auth';
import { calendars, events } from './calendar';

export const BOOKING_STATUSES = ['pending', 'confirmed', 'declined', 'cancelled', 'expired'] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

/** Something people can book, such as "30-min call", at /b/{username}/{slug}. */
export const bookingTypes = pgTable(
  'booking_types',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    slug: text('slug').notNull(),
    title: text('title').notNull(),
    description: text('description'),
    /** Optional meeting place, shown on the public booking page. */
    location: text('location'),
    locationLat: doublePrecision('location_lat'),
    locationLng: doublePrecision('location_lng'),
    durationMinutes: integer('duration_minutes').notNull(),
    /** Bookable hours, as planning hours: minutes from local midnight in `tz`, days bit 0 = Sunday. */
    hours: jsonb('hours').$type<{ from: number; to: number; days: number }>().notNull(),
    bufferBefore: integer('buffer_before').notNull().default(0),
    bufferAfter: integer('buffer_after').notNull().default(0),
    minNoticeMinutes: integer('min_notice_minutes').notNull().default(240),
    maxDaysAhead: integer('max_days_ahead').notNull().default(30),
    /** The owner's native calendar bookings go to. */
    calendarId: uuid('calendar_id')
      .notNull()
      .references(() => calendars.id, { onDelete: 'cascade' }),
    /** The IANA zone the hours are in. */
    tz: text('tz').notNull(),
    requiresApproval: boolean('requires_approval').notNull().default(false),
    enabled: boolean('enabled').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    unique('booking_types_user_slug_key').on(t.userId, t.slug),
    index('booking_types_calendar_idx').on(t.calendarId),
    check('booking_types_slug', sql`${t.slug} ~ '^[a-z0-9-]{1,60}$'`),
    check('booking_types_duration', sql`${t.durationMinutes} between 15 and 240`),
    check('booking_types_buffers', sql`${t.bufferBefore} between 0 and 240 and ${t.bufferAfter} between 0 and 240`),
    check('booking_types_notice', sql`${t.minNoticeMinutes} between 0 and 43200`),
    check('booking_types_days_ahead', sql`${t.maxDaysAhead} between 1 and 365`),
    check(
      'booking_types_location_coords',
      sql`(${t.locationLat} is null and ${t.locationLng} is null) or (${t.locationLat} is not null and ${t.locationLng} is not null and ${t.locationLat} between -90 and 90 and ${t.locationLng} between -180 and 180)`,
    ),
  ],
);

/** One booking of a booking type by a guest. */
export const bookings = pgTable(
  'bookings',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    bookingTypeId: uuid('booking_type_id')
      .notNull()
      .references(() => bookingTypes.id, { onDelete: 'cascade' }),
    /** The confirmed booking's event; null while pending, and once the event is deleted. */
    eventId: uuid('event_id').references(() => events.id, { onDelete: 'set null' }),
    guestName: text('guest_name').notNull(),
    guestEmail: text('guest_email').notNull(),
    guestTz: text('guest_tz').notNull(),
    /** The guest's browser language when booking, for the emails they get later (en or fa). */
    guestLanguage: text('guest_language', { enum: ['en', 'fa'] })
      .notNull()
      .default('en'),
    note: text('note'),
    startAt: timestamp('start_at', { withTimezone: true }).notNull(),
    endAt: timestamp('end_at', { withTimezone: true }).notNull(),
    status: text('status', { enum: BOOKING_STATUSES }).notNull(),
    /** sha256 of the guest's cancel link token; the link works while the booking is pending or confirmed. */
    cancelTokenHash: text('cancel_token_hash').notNull().unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    /** When the owner approved or declined, the guest or owner cancelled, or the job expired it. */
    decidedAt: timestamp('decided_at', { withTimezone: true }),
  },
  (t) => [
    index('bookings_type_start_idx').on(t.bookingTypeId, t.startAt),
    index('bookings_pending_idx').on(t.createdAt).where(sql`${t.status} = 'pending'`),
    check('bookings_status', sql`${t.status} in ('pending', 'confirmed', 'declined', 'cancelled', 'expired')`),
    check('bookings_times', sql`${t.startAt} < ${t.endAt}`),
  ],
);
