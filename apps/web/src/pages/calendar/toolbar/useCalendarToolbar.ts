import { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useCalendarPageModel } from '@/pages/calendar/model';
import { VIEWS, type View } from '@/schemas';
import { viewTitle } from '@/services/calendar-layout';
import { step } from '@/services/dates';
import { newEventSlot } from '@/services/event-form';
import { instantOf, wallOf } from '@/services/zones';
import { bindCalendarNewEvent } from './openCalendarNewEvent';

export type CalendarToolbar = {
  title: string;
  /** The second calendar's line under the title, when one is on. */
  secondTitle: string | undefined;
  view: View;
  views: { value: View; label: string }[];
  today: () => void;
  previous: () => void;
  next: () => void;
  pickView: (v: string) => void;
  newEvent: () => void;
};

export function useCalendarToolbar(): CalendarToolbar {
  const { t } = useTranslation();
  const { view, date, range, formats, second, today, tz, go, editor } = useCalendarPageModel();
  const views = useMemo(() => VIEWS.map((v) => ({ value: v, label: t(`calendar.views.${v}`) })), [t]);
  const newEvent = (): void => {
    const { start, end } = newEventSlot(date, wallOf(new Date(), tz));
    editor.openCreate(instantOf(start, tz), instantOf(end, tz), false);
  };
  useEffect(() => bindCalendarNewEvent(newEvent), [date, tz, editor]);
  return {
    title: viewTitle(view, date, range, formats),
    secondTitle: second?.title(view, date, range),
    view,
    views,
    today: (): void => go({ date: today }),
    previous: (): void => go({ date: step(view, date, -1) }),
    next: (): void => go({ date: step(view, date, 1) }),
    pickView: (v: string): void => go({ view: v as View }),
    newEvent,
  };
}
