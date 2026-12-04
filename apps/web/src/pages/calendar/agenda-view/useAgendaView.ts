import { useMemo } from 'react';
import { type DayHold, useCalendarPageModel, useDayHolds } from '@/pages/calendar/model';
import type { Occurrence } from '@/schemas';
import { type AgendaGroup, agendaGroups } from '@/services/calendar-layout';
import { type Span, sameDay, wallSpan } from '@/services/dates';
import { type Occasion, occasionsOn } from '@/services/jalali';

export type AgendaViewModel = {
  /** Days with events or tentative holds. */
  groups: (AgendaGroup & { holds: DayHold[] })[];
  open: (o: Occurrence) => void;
  /** An occurrence's times as wall times in the viewed zone. */
  span: (o: Occurrence) => Span;
  /** Persian occasions on a day, when the Jalali calendar is on. */
  occasions: (day: Date) => Occasion[];
};

export function useAgendaView(): AgendaViewModel {
  const { range, tz, secondary, occurrences, editor } = useCalendarPageModel();
  const occ = occurrences.data;
  const holds = useDayHolds();
  const groups = useMemo((): AgendaViewModel['groups'] => {
    const events = agendaGroups(range.days, occ ?? [], tz);
    return range.days
      .map((day, i) => ({
        day,
        items: events.find((g) => sameDay(g.day, day))?.items ?? [],
        holds: holds[i] ?? [],
      }))
      .filter((g) => g.items.length || g.holds.length);
  }, [range.days, occ, tz, holds]);
  return {
    groups,
    open: editor.openEdit,
    span: (o: Occurrence): Span => wallSpan(o, tz),
    occasions: (day: Date): Occasion[] => (secondary === 'jalali' ? occasionsOn(day) : []),
  };
}
