import type { UseQueryResult } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';
import type { CalendarSearch, Occurrence } from '@/schemas';

/**
 * Opens the editor for the occurrence the URL names (?event=…&at=…, from search) once the view's
 * occurrences load, then drops those params so a reload or Back doesn't open it again.
 */
export function useOpenEventFromUrl(
  occurrences: UseQueryResult<Occurrence[]>,
  openEdit: (o: Occurrence) => void,
): void {
  const { event, at } = useSearch({ from: '/_app/' });
  const navigate = useNavigate({ from: '/' });
  // The latest openEdit, so the effect runs on the data, not on every render's new function.
  const open = useRef(openEdit);
  open.current = openEdit;
  const { data, isSuccess, isPlaceholderData } = occurrences;

  useEffect(() => {
    if (!event || !isSuccess || isPlaceholderData) return;
    const start = at ? new Date(at).getTime() : undefined;
    const hit = data.find((o) => o.eventId === event && (start === undefined || new Date(o.start).getTime() === start));
    if (hit) open.current(hit);
    void navigate({
      search: ({ event: _event, at: _at, ...rest }: CalendarSearch): CalendarSearch => rest,
      replace: true,
    });
  }, [event, at, data, isSuccess, isPlaceholderData, navigate]);
}
