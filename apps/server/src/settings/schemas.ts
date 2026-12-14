// Request and response shapes for a user's settings.
import { DEFAULT_PLANNING_HOURS, isTimeZone, REMINDER_LIMITS, USERNAME_PATTERN } from '@homa/core';
import { z } from '@hono/zod-openapi';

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
export const SECONDARY_CALENDAR_SCRIPTS = ['interface', 'native'] as const;

const HomeTz = z
  .string()
  .refine(isTimeZone, 'an IANA time zone like Europe/London')
  .nullable()
  .openapi({ example: 'Asia/Tehran', description: "The zone the calendar is shown in; null uses the browser's" });

const SecondaryCalendar = z
  .enum(SECONDARY_CALENDARS)
  .openapi({ description: 'A second calendar shown beside the Gregorian one' });

const SecondaryCalendarScript = z.enum(SECONDARY_CALENDAR_SCRIPTS).openapi({
  description: "How second-calendar dates are written: in the interface language, or the calendar's own script",
});

export const WeekStart = z.number().int().min(0).max(6).nullable().openapi({
  example: 1,
  description:
    'First day of the week: 0 = Sunday … 6 = Saturday; null follows the language (Monday, or Saturday in Farsi)',
});

export const DefaultReminderMinutes = z.number().int().min(0).max(REMINDER_LIMITS.maxMinutes).nullable().openapi({
  example: 10,
  description: 'The reminder the event form adds to new timed events, in minutes before; null for none',
});

const Weekday = z.number().int().min(0).max(6);

/** Which weekdays the work-week view shows; null means Monday–Friday. */
export const WorkWeekDays = z
  .array(Weekday)
  .min(1)
  .max(7)
  .refine((days) => new Set(days).size === days.length, 'each day at most once')
  .nullable()
  .openapi({
    example: [1, 2, 3, 4, 5],
    description: 'Days in the work-week view: 0 = Sunday … 6 = Saturday; 1–7 unique days; null is Monday–Friday',
  });

export const SharingPreset = z.enum(['private', 'freebusy', 'read']).openapi({
  description: 'Default for calendars with no per-calendar default: private shares nothing',
});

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

export const PalettePreference = z.enum(PALETTE_PREFERENCES).openapi({
  example: 'system',
  description:
    'Appearance: system follows the device with Homa light or dark; a named palette locks that family and its light or dark scheme',
});

export const PlanningHours = z
  .object({
    from: z.number().int().min(0).max(1439),
    to: z.number().int().min(1).max(1440),
    days: z.number().int().min(1).max(127),
  })
  .refine((h) => h.from < h.to, { message: 'from must be before to', path: ['to'] })
  .openapi('PlanningHours', {
    example: DEFAULT_PLANNING_HOURS,
    description: 'When tasks may be planned: minutes from midnight, and days as a bitmask (bit 0 = Sunday)',
  });

export const Settings = z
  .object({
    homeTz: HomeTz,
    secondaryCalendar: SecondaryCalendar,
    secondaryCalendarScript: SecondaryCalendarScript,
    weekStart: WeekStart,
    workWeekDays: WorkWeekDays,
    defaultReminderMinutes: DefaultReminderMinutes,
    sharingPreset: SharingPreset,
    showShortcutHints: z.boolean().openapi({ description: 'Show keyboard shortcut hints beside buttons' }),
    planningHours: PlanningHours.openapi({ description: 'The default hours when you have not set your own' }),
    planSuggestUndated: z.boolean().openapi({ description: 'Offer tasks without a due date when planning' }),
    username: z.string().nullable().openapi({ description: 'Your booking links are /b/{username}/…' }),
    davTasks: z.boolean().openapi({ description: 'CalDAV also serves your tasks, as a Tasks list (VTODO)' }),
    palette: PalettePreference,
  })
  .openapi('Settings');

export const SettingsPatch = Settings.partial()
  .extend({
    planningHours: z.union([PlanningHours, z.null()]).openapi({ description: 'null resets to the default hours' }),
    username: z
      .string()
      .regex(USERNAME_PATTERN, '3 to 30 of a-z, 0-9 and dashes')
      .openapi({ example: 'ada', description: 'Unique; changing it changes your booking links' }),
  })
  .partial()
  .openapi('SettingsPatch');
