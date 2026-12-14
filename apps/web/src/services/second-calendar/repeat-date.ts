// Date labels for a yearly event that follows a second calendar: Gregorian views plus that
// event's own calendar date, even when the person later changes their second calendar.
import { wallDate, wasClamped } from '@homa/core';
import type { TFunction } from 'i18next';
import type { RepeatCalendar, SecondaryCalendarScript } from '@/schemas';
import { secondCalendar } from './second-calendar';

/** The occurrence's date in the event's calendar, and a note when a missing day landed on the last valid one. */
export function yearlyDateLabel(
  calendar: RepeatCalendar,
  script: SecondaryCalendarScript,
  language: string,
  t: TFunction,
  occurrence: Date,
  seriesStart: Date,
  tz: string,
  allDay: boolean,
): string | undefined {
  const second = secondCalendar(calendar, script, language, t);
  if (!second?.day) return undefined;
  const shownDay = allDay ? occurrence : wallDate(occurrence, tz);
  const originDay = allDay ? seriesStart : wallDate(seriesStart, tz);
  const shown = second.day(shownDay);
  if (!wasClamped(calendar, originDay, shownDay)) return shown;
  return t('repeat.shownInstead', { original: second.day(originDay), shown });
}
