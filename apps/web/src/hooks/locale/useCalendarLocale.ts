import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { sessionQuery } from '@/hooks/session';
import { settingsQuery } from '@/hooks/settings';
import { type CalendarLocale, calendarLocale } from '@/services/locale';

/** The Intl locale for the current UI language, and the week start (the user's choice, else the language's). */
export function useCalendarLocale(): CalendarLocale {
  const { i18n } = useTranslation();
  // A poll guest has no session, so no settings to fetch.
  const signedIn = Boolean(useQuery(sessionQuery).data);
  const chosen = useQuery({ ...settingsQuery, enabled: signedIn }).data?.weekStart;
  const base = calendarLocale(i18n.language);
  return chosen == null ? base : { ...base, weekStart: chosen };
}
