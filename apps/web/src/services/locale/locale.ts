// Calendar formatting per UI language.

/** `locale` formats Gregorian dates; weeks start on `weekStart` (0 = Sunday). */
export type CalendarLocale = { locale: string; weekStart: number };

/** The Intl locales and first day of the week for a UI language. */
export const calendarLocale = (language: string): CalendarLocale =>
  language === 'fa' ? { locale: 'fa-IR-u-ca-gregory', weekStart: 6 } : { locale: 'en-GB', weekStart: 1 };
