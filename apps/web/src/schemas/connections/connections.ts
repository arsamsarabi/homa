// Runtime schemas for connected calendars (ICS subscriptions, CalDAV, Google and Microsoft accounts) and the holiday catalog.
import { z } from 'zod';
import { CalendarSchema } from '@/schemas/calendar';

export const CONNECTION_STATUSES = ['pending', 'syncing', 'ok', 'error'] as const;

export const ConnectionSchema = z.object({
  id: z.string(),
  provider: z.enum(['ics', 'caldav', 'google', 'microsoft']),
  label: z.string().nullable(),
  /** Travel time syncs with the provider (iCloud); elsewhere it stays in Homa. */
  syncsTravel: z.boolean().default(false),
  /** Over the plan: not synced, and its calendars are read-only. */
  paused: z.boolean().optional(),
  status: z.enum(CONNECTION_STATUSES),
  lastError: z.string().nullable(),
  lastSyncedAt: z.iso.datetime({ offset: true }).nullable(),
  notice: z.string().nullable(),
  noticeAt: z.iso.datetime({ offset: true }).nullable(),
  createdAt: z.iso.datetime({ offset: true }),
  calendars: z.array(CalendarSchema),
});
export type Connection = z.infer<typeof ConnectionSchema>;
export const ConnectionListSchema = z.array(ConnectionSchema);

export const HolidayFeedSchema = z.object({
  id: z.string(),
  country: z.string(),
  names: z.object({ en: z.string(), fa: z.string() }),
  source: z.string(),
});
export type HolidayFeed = z.infer<typeof HolidayFeedSchema>;
export const HolidayFeedListSchema = z.array(HolidayFeedSchema);

/** A calendar on a CalDAV account, and whether it syncs. */
export const RemoteCalendarSchema = z.object({
  remoteId: z.string(),
  name: z.string().nullable(),
  color: z.string().nullable(),
  readOnly: z.boolean(),
  selected: z.boolean(),
  /** Synced here but gone at the source (deleted, or no longer shared). */
  missing: z.boolean().default(false),
});
export type RemoteCalendar = z.infer<typeof RemoteCalendarSchema>;
export const RemoteCalendarListSchema = z.array(RemoteCalendarSchema);

/** Why an OAuth connect (Google or Microsoft) failed, as the API's callback says. */
export const GOOGLE_ERRORS = ['denied', 'state', 'failed', 'limit'] as const;

/** The Settings page's tabs, in order. */
export const SETTINGS_TABS = [
  'general',
  'calendars',
  'notifications',
  'people',
  'sharing',
  'security',
  'developer',
  'data',
  'plan',
] as const;
export type SettingsTab = (typeof SETTINGS_TABS)[number];

/** The settings route's search params: the open tab, and where the API's Google and Microsoft callbacks send the user back. */
export const SettingsSearchSchema = z.object({
  tab: z.enum(SETTINGS_TABS).optional().catch(undefined),
  /** Back from Stripe's checkout. */
  billing: z.enum(['done']).optional().catch(undefined),
  /** A Google account just connected: open its calendar picker. */
  google: z.uuid().optional().catch(undefined),
  googleError: z.enum(GOOGLE_ERRORS).optional().catch(undefined),
  /** A Microsoft account just connected: open its calendar picker. */
  microsoft: z.uuid().optional().catch(undefined),
  microsoftError: z.enum(GOOGLE_ERRORS).optional().catch(undefined),
});
export type SettingsSearch = z.infer<typeof SettingsSearchSchema>;
