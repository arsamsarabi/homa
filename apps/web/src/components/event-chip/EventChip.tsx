import { UnstyledButton, VisuallyHidden } from '@mantine/core';
import type { CSSProperties, JSX, MouseEventHandler, PointerEventHandler } from 'react';
import { SessionTitle } from '@/components/session-title';
import type { RunStatus } from '@/schemas';
import classes from './EventChip.module.css';

export type EventChipProps = {
  title: string;
  color: string | undefined;
  /** 'chip' (filled, for all-day events) or 'line' (a dot, for timed events in a month cell). */
  variant: 'chip' | 'line';
  time?: string;
  /** A finished task's time block: struck through, with `done` read out. */
  done?: string;
  /** A routine session's status: shows the routine icon, ✓ or strike-through. */
  session?: RunStatus;
  /** Free/busy shared occurrence: striped fill in the calendar color. */
  freeBusy?: boolean;
  onClick?: MouseEventHandler<HTMLButtonElement>;
  onPointerDown?: PointerEventHandler<HTMLButtonElement>;
  /** Phone month cells: keep the color mark and read the title out, without painting the words. */
  compact?: boolean;
};

/** One event as a small button in a list or cell. */
export function EventChip({
  title,
  color,
  variant,
  time,
  done,
  session,
  freeBusy,
  onClick,
  onPointerDown,
  compact,
}: EventChipProps): JSX.Element {
  const words = session ? <SessionTitle title={title} status={session} /> : done ? <s>{title}</s> : title;
  return (
    <UnstyledButton
      className={variant === 'chip' ? classes.chip : classes.line}
      style={{ '--c': color } as CSSProperties}
      data-freebusy={freeBusy || undefined}
      data-compact={compact || undefined}
      onClick={onClick}
      onPointerDown={onPointerDown}
    >
      {!compact && time && <span className={classes.time}>{time}</span>}
      {compact ? <VisuallyHidden>{title}</VisuallyHidden> : words}
      {done && !session && <VisuallyHidden>{done}</VisuallyHidden>}
    </UnstyledButton>
  );
}
