// Tentative holds from open polls and pending bookings for the viewed range, by day, as wall times in the viewed zone.
import { useMemo } from 'react';
import { useHolds } from '@/hooks/polls';
import { addDays } from '@/services/dates';
import { instantOf, wallOf } from '@/services/zones';
import { useCalendarPageModel } from './CalendarPageProvider';

/** A poll's tentative slot, or a booking waiting for approval (9c). */
export type DayHold = { pollId: string | null; bookingId: string | null; title: string; start: Date; end: Date };

/** One list of holds per day of the range, in the range's order. */
export function useDayHolds(): DayHold[][] {
  const { range, tz } = useCalendarPageModel();
  const list = useHolds(instantOf(range.from, tz), instantOf(range.to, tz)).data;
  return useMemo(
    (): DayHold[][] =>
      range.days.map((day) =>
        (list ?? [])
          .map((h) => ({ ...h, start: wallOf(new Date(h.start), tz), end: wallOf(new Date(h.end), tz) }))
          .filter((h) => h.start < addDays(day, 1) && h.end > day),
      ),
    [range.days, list, tz],
  );
}
