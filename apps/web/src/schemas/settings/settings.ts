// The signed-in user's settings, as the API returns them.
import { z } from 'zod';

export const SECONDARY_CALENDARS = [
  'none',
  'jalali',
  'hebrew',
  'dangi',
  'indian',
  'japanese',
  'roc',
  'buddhist',
] as const;
export type SecondaryCalendar = (typeof SECONDARY_CALENDARS)[number];

/** How second-calendar dates are written: the interface language, or the calendar's own script. */
export const SECONDARY_CALENDAR_SCRIPTS = ['interface', 'native'] as const;
export type SecondaryCalendarScript = (typeof SECONDARY_CALENDAR_SCRIPTS)[number];

/** Monday–Friday when the user has not chosen work-week days. */
export const DEFAULT_WORK_WEEK_DAYS = [1, 2, 3, 4, 5] as const;

/** 09:00 to 18:00, Monday to Friday. */
export const DEFAULT_PLANNING_HOURS = { from: 540, to: 1080, days: 62 } as const;

export const SHARING_PRESETS = ['private', 'freebusy', 'read'] as const;
export type SharingPreset = (typeof SHARING_PRESETS)[number];

export const PALETTE_PREFERENCES = [
  'system',
  'homa-light',
  'homa-dark',
  'citron-light',
  'citron-dark',
  'ember-light',
  'ember-dark',
  'catppuccin-light',
  'catppuccin-dark',
  'frappe-light',
  'frappe-dark',
  'gruvbox-light',
  'gruvbox-dark',
] as const;
export type PalettePreference = (typeof PALETTE_PREFERENCES)[number];

export const SettingsSchema = z.object({
  /** null: use the browser's zone. */
  homeTz: z.string().nullable(),
  secondaryCalendar: z.enum(SECONDARY_CALENDARS),
  /** Absent parses as the interface language. */
  secondaryCalendarScript: z.enum(SECONDARY_CALENDAR_SCRIPTS).default('interface'),
  /** First day of the week, 0 = Sunday … 6 = Saturday; null (or absent) follows the UI language. */
  weekStart: z.number().int().min(0).max(6).nullable().optional(),
  /**
   * Days in the work-week view, 0 = Sunday … 6 = Saturday; null (or absent) is Monday–Friday.
   * One to seven unique days.
   */
  workWeekDays: z.array(z.number().int().min(0).max(6)).min(1).max(7).nullable().optional(),
  /** The reminder new timed events start with, in minutes before; null for none; absent is 10. */
  defaultReminderMinutes: z.number().int().min(0).nullable().optional(),
  /** Default for calendars with no per-calendar default; absent parses as private. */
  sharingPreset: z.enum(SHARING_PRESETS).default('private'),
  /** Key caps beside buttons; absent shows them. */
  showShortcutHints: z.boolean().default(true),
  /** The hours the planner may use: minutes from midnight (from < to, up to 1440) and a Sunday-first weekday bitmask. */
  planningHours: z
    .object({
      from: z.number().int().min(0).max(1425),
      to: z.number().int().min(15).max(1440),
      days: z.number().int().min(1).max(127),
    })
    .default(DEFAULT_PLANNING_HOURS),
  /** Offer tasks without a due date when planning. */
  planSuggestUndated: z.boolean().default(true),
  /** The booking links' name, /b/{username}/… (9c); null for accounts made outside sign-up. */
  username: z.string().nullable().default(null),
  /** CalDAV also serves a Tasks list (9d); absent is off. */
  davTasks: z.boolean().default(false),
  /** Appearance; absent or system is migrated to Homa light or dark from the device. */
  palette: z.enum(PALETTE_PREFERENCES).default('system'),
});
export type Settings = z.infer<typeof SettingsSchema>;
