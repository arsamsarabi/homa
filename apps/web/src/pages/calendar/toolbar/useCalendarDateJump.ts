import { useEffect, useMemo, useState } from 'react';
import { useCalendarPageModel } from '@/pages/calendar/model';
import type { MonthWriter } from '@/services/second-calendar';
import { bindCalendarDateJump } from './openCalendarDateJump';

export type CalendarDateJumpState = {
  opened: boolean;
  setOpened: (opened: boolean) => void;
  date: Date;
  locale: string;
  weekStart: number;
  month: MonthWriter | null;
  dayNumber: (d: Date) => string;
  pick: (d: Date) => void;
};

/** Opens the date popup on the date currently shown, and jumps without changing the view. */
export function useCalendarDateJump(): CalendarDateJumpState {
  const { date, go, locale, weekStart, second, formats } = useCalendarPageModel();
  const [opened, setOpened] = useState(false);
  const dayNumber = useMemo(
    (): ((d: Date) => string) =>
      (d: Date): string =>
        formats.dayNumber.format(d),
    [formats],
  );
  useEffect(
    () =>
      bindCalendarDateJump((): void => {
        setOpened(true);
      }),
    [],
  );
  return {
    opened,
    setOpened,
    date,
    locale,
    weekStart,
    month: second?.month ?? null,
    dayNumber,
    pick: (d: Date): void => {
      go({ date: d });
      setOpened(false);
    },
  };
}
