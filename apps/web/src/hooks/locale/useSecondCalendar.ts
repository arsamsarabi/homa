import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { sessionQuery } from '@/hooks/session';
import { settingsQuery } from '@/hooks/settings';
import { type SecondCalendar, secondCalendar, secondDateOf } from '@/services/second-calendar';

/** The signed-in person's second calendar, written in their chosen script; null for none or no session. */
export function useSecondCalendar(): SecondCalendar | null {
  const { t, i18n } = useTranslation();
  const signedIn = Boolean(useQuery(sessionQuery).data);
  const settings = useQuery({ ...settingsQuery, enabled: signedIn }).data;
  const calendar = settings?.secondaryCalendar ?? 'none';
  const script = settings?.secondaryCalendarScript ?? 'interface';
  return useMemo(() => secondCalendar(calendar, script, i18n.language, t), [calendar, script, i18n.language, t]);
}

/**
 * A date field's value ("2026-12-05", or with a time) in the second calendar, for the field's
 * description: "25 Kislev". Undefined with no second calendar, a year-only one, or no date yet.
 */
export function useSecondDate(): (value: string) => string | undefined {
  const second = useSecondCalendar();
  return useMemo(
    () =>
      (value: string): string | undefined =>
        secondDateOf(second, value),
    [second],
  );
}
