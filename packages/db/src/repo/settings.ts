// A user's own settings, stored on their users row.
import { eq } from 'drizzle-orm';
import type { Executor } from '../client';
import { users } from '../schema';

export type SettingsRow = {
  homeTz: string | null;
  secondaryCalendar: string;
  /** interface | native: how second-calendar dates are written. */
  secondaryCalendarScript: string;
  weekStart: number | null;
  /** null means Monday–Friday. */
  workWeekDays: number[] | null;
  defaultReminderMinutes: number | null;
  /** Sharing preset for calendars with null default_access: private | freebusy | read. */
  sharingPreset: 'private' | 'freebusy' | 'read';
  showShortcutHints: boolean;
  /** null means the default planning hours. */
  planningHours: { from: number; to: number; days: number } | null;
  planSuggestUndated: boolean;
  /** The public booking link's name (9c); null only for accounts made outside sign-up. */
  username: string | null;
  /** CalDAV also serves the Tasks collection (9d). */
  davTasks: boolean;
  /** system, or a named palette such as gruvbox-dark. */
  palette: string;
};

// biome-ignore lint/nursery/useExplicitType: Drizzle infers the selected row type from these columns.
const columns = {
  homeTz: users.homeTz,
  secondaryCalendar: users.secondaryCalendar,
  secondaryCalendarScript: users.secondaryCalendarScript,
  weekStart: users.weekStart,
  workWeekDays: users.workWeekDays,
  defaultReminderMinutes: users.defaultReminderMinutes,
  sharingPreset: users.sharingPreset,
  showShortcutHints: users.showShortcutHints,
  planningHours: users.planningHours,
  planSuggestUndated: users.planSuggestUndated,
  username: users.username,
  davTasks: users.davTasks,
  palette: users.palette,
};

/** The user's settings, or undefined if there is no such user. */
export async function findSettings(db: Executor, userId: string): Promise<SettingsRow | undefined> {
  const [row] = await db.select(columns).from(users).where(eq(users.id, userId));
  return row;
}

/** Returns the updated settings, or undefined if there is no such user. */
export async function updateSettings(
  db: Executor,
  userId: string,
  values: Partial<SettingsRow>,
): Promise<SettingsRow | undefined> {
  const [row] = await db.update(users).set(values).where(eq(users.id, userId)).returning(columns);
  return row;
}
