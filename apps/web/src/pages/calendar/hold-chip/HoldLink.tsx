import { Link } from '@tanstack/react-router';
import type { CSSProperties, JSX, PointerEvent, ReactNode } from 'react';
import type { DayHold } from '@/pages/calendar/model';

type Props = {
  hold: DayHold;
  className?: string;
  style?: CSSProperties;
  'aria-label': string;
  onPointerDown?: (e: PointerEvent<HTMLAnchorElement>) => void;
  children: ReactNode;
};

/** A tentative hold's link: its poll, or Booking for a booking waiting for approval (9c). */
export function HoldLink({ hold, ...rest }: Props): JSX.Element {
  return hold.pollId ? (
    <Link to="/polls/$pollId" params={{ pollId: hold.pollId }} {...rest} />
  ) : (
    <Link to="/booking" {...rest} />
  );
}

/** A stable key for a hold in a list. */
export const holdKey = (h: DayHold): string => `${h.pollId ?? h.bookingId}${h.start.toISOString()}`;
