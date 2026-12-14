import { DatePicker, type DayOfWeek } from '@mantine/dates';
import 'dayjs/locale/fa';
import { type JSX, useCallback, useMemo } from 'react';
import { isoDate, parseIsoDate } from '@/services/dates';
import type { MonthWriter } from '@/services/second-calendar';
import classes from './CalendarDateJump.module.css';

type CalendarDateJumpProps = {
  date: Date;
  locale: string;
  weekStart: number;
  month: MonthWriter | null;
  dayNumber: (d: Date) => string;
  onPick: (d: Date) => void;
};

/** Day cell: Gregorian number, and the second-calendar day under it when that calendar has days. */
function JumpDay({
  iso,
  month,
  dayNumber,
}: {
  iso: string;
  month: MonthWriter | null;
  dayNumber: (d: Date) => string;
}): JSX.Element {
  const d = parseIsoDate(iso, new Date(0));
  return (
    <span className={classes.day}>
      <span>{dayNumber(d)}</span>
      {month ? <span className={classes.second}>{month.dayNumber(d)}</span> : null}
    </span>
  );
}

/** Mantine month picker used inside the date-title popover. Remounts at month level each open. */
export function CalendarDateJump({
  date,
  locale,
  weekStart,
  month,
  dayNumber,
  onPick,
}: CalendarDateJumpProps): JSX.Element {
  const iso = isoDate(date);
  const datesLocale = locale.startsWith('fa') ? 'fa' : 'en';
  const firstDayOfWeek = weekStart as DayOfWeek;
  const renderDay = useCallback(
    (d: string): JSX.Element => <JumpDay iso={d} month={month} dayNumber={dayNumber} />,
    [month, dayNumber],
  );
  const pick = useMemo(
    () =>
      (value: string | null): void => {
        if (value) onPick(parseIsoDate(value, date));
      },
    [date, onPick],
  );
  return (
    <DatePicker
      key={iso}
      value={iso}
      defaultDate={iso}
      defaultLevel="month"
      locale={datesLocale}
      firstDayOfWeek={firstDayOfWeek}
      allowDeselect={false}
      renderDay={renderDay}
      onChange={pick}
    />
  );
}
