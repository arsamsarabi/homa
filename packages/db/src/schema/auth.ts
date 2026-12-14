// Tables Better Auth needs (core + admin plugin), named for Postgres. The adapter maps
// its models to these by key (`usePlural: true` in apps/server/src/auth.ts).
import { sql } from 'drizzle-orm';
import { boolean, check, index, integer, jsonb, pgTable, smallint, text, timestamp } from 'drizzle-orm/pg-core';

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

export const users = pgTable(
  'users',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    email: text('email').notNull().unique(),
    emailVerified: boolean('email_verified').notNull().default(false),
    image: text('image'),
    role: text('role').notNull().default('user'),
    banned: boolean('banned').notNull().default(false),
    banReason: text('ban_reason'),
    banExpires: timestamp('ban_expires', { withTimezone: true }),
    // Homa settings. home_tz null means "use the browser's zone"; secondary_calendar is 'none' or a calendar
    // (see SECONDARY_CALENDARS in the server's settings schemas).
    homeTz: text('home_tz'),
    secondaryCalendar: text('secondary_calendar').notNull().default('none'),
    /** How second-calendar dates are written: 'interface' (the UI language) or 'native' (its own script). */
    secondaryCalendarScript: text('secondary_calendar_script').notNull().default('interface'),
    /** First day of the week, 0 = Sunday … 6 = Saturday; null follows the UI language. */
    weekStart: smallint('week_start'),
    /**
     * Days shown in the work-week view, 0 = Sunday … 6 = Saturday; null means Monday–Friday.
     * Length 1–7, unique values.
     */
    workWeekDays: smallint('work_week_days').array(),
    /** Show keyboard shortcut hints (key caps beside buttons) in the web app. */
    showShortcutHints: boolean('show_shortcut_hints').notNull().default(true),
    /** Hours the planner may place tasks in: minutes from midnight, days bit0 = Sunday; null is the default. */
    planningHours: jsonb('planning_hours').$type<{ from: number; to: number; days: number }>(),
    /** Offer undated tasks as suggestions in the plan wizard. */
    planSuggestUndated: boolean('plan_suggest_undated').notNull().default(true),
    /** The reminder the event form adds to new timed events, in minutes before; null for none. */
    defaultReminderMinutes: integer('default_reminder_minutes').default(10),
    /**
     * Sharing preset for calendars whose `default_access` is null: `private` (none), `freebusy`
     * or `read`. Existing accounts start private so upgrading shares nothing (decision 11).
     */
    sharingPreset: text('sharing_preset', { enum: ['private', 'freebusy', 'read'] })
      .notNull()
      .default('private'),
    /** The public booking link's name, /b/{username}/{slug} (9c). Set at sign-up; null only for rows made outside it. */
    username: text('username').unique(),
    /** CalDAV also serves a Tasks collection of VTODOs (9d, Settings → Developer). */
    davTasks: boolean('dav_tasks').notNull().default(false),
    /**
     * Appearance: `system` follows the device with Homa light or dark; a named palette locks
     * that family's colours and its light or dark scheme.
     */
    palette: text('palette').notNull().default('system'),
    ...timestamps,
  },
  (t) => [
    check('users_username', sql`${t.username} ~ '^[a-z0-9-]{3,30}$'`),
    check(
      'users_palette',
      sql`${t.palette} in ('system', 'homa-light', 'homa-dark', 'citron-light', 'citron-dark', 'ember-light', 'ember-dark', 'catppuccin-light', 'catppuccin-dark', 'frappe-light', 'frappe-dark', 'gruvbox-light', 'gruvbox-dark')`,
    ),
  ],
);

export const sessions = pgTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    token: text('token').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    impersonatedBy: text('impersonated_by'),
    ...timestamps,
  },
  (t) => [index('sessions_user_id_idx').on(t.userId), index('sessions_expires_at_idx').on(t.expiresAt)],
);

export const accounts = pgTable(
  'accounts',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: timestamp('access_token_expires_at', { withTimezone: true }),
    refreshTokenExpiresAt: timestamp('refresh_token_expires_at', { withTimezone: true }),
    scope: text('scope'),
    password: text('password'),
    ...timestamps,
  },
  (t) => [index('accounts_user_id_idx').on(t.userId)],
);

export const verifications = pgTable(
  'verifications',
  {
    id: text('id').primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    ...timestamps,
  },
  (t) => [index('verifications_identifier_idx').on(t.identifier)],
);

/** Passkeys (@better-auth/passkey). Schema key is plural for `usePlural: true`. */
export const passkeys = pgTable(
  'passkeys',
  {
    id: text('id').primaryKey(),
    name: text('name'),
    publicKey: text('public_key').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    // Better Auth's field is credentialID (capital ID); keep the JS key matching.
    credentialID: text('credential_id').notNull(),
    counter: integer('counter').notNull(),
    deviceType: text('device_type').notNull(),
    backedUp: boolean('backed_up').notNull(),
    transports: text('transports'),
    createdAt: timestamp('created_at', { withTimezone: true }),
    aaguid: text('aaguid'),
  },
  (t) => [index('passkeys_user_id_idx').on(t.userId), index('passkeys_credential_id_idx').on(t.credentialID)],
);

/**
 * API keys (@better-auth/api-key, 9b). `key` is the SHA-256 of the secret; `start` its first
 * characters for the list. Homa keeps the scopes in `permissions` as `{"homa":["read",…]}`.
 */
export const apikeys = pgTable(
  'apikeys',
  {
    id: text('id').primaryKey(),
    configId: text('config_id').notNull().default('default'),
    name: text('name'),
    start: text('start'),
    prefix: text('prefix'),
    key: text('key').notNull().unique(),
    referenceId: text('reference_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    refillInterval: integer('refill_interval'),
    refillAmount: integer('refill_amount'),
    lastRefillAt: timestamp('last_refill_at', { withTimezone: true }),
    enabled: boolean('enabled').notNull().default(true),
    rateLimitEnabled: boolean('rate_limit_enabled').notNull().default(true),
    rateLimitTimeWindow: integer('rate_limit_time_window'),
    rateLimitMax: integer('rate_limit_max'),
    requestCount: integer('request_count').notNull().default(0),
    remaining: integer('remaining'),
    lastRequest: timestamp('last_request', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    permissions: text('permissions'),
    metadata: text('metadata'),
    ...timestamps,
  },
  (t) => [index('apikeys_reference_id_idx').on(t.referenceId), index('apikeys_config_id_idx').on(t.configId)],
);
