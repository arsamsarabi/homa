import { UnstyledButton } from '@mantine/core';
import type { JSX } from 'react';
import { useTranslation } from 'react-i18next';
import type { Poll } from '@/schemas';
import type { PersonColor } from '@/services/polls';
import classes from './views.module.css';

export type PersonLegendProps = {
  poll: Poll;
  colors: Map<string, PersonColor>;
  /** The pinned person (clicked). */
  pinned: string | null;
  onPin: (participantId: string | null) => void;
  /** Hover or focus: a passing highlight. */
  onHover: (participantId: string | null) => void;
};

/** One chip per person, in their colour. Hover or focus previews the highlight; a click pins it. */
export function PersonLegend({ poll, colors, pinned, onPin, onHover }: PersonLegendProps): JSX.Element {
  const { t } = useTranslation();
  return (
    <ul className={classes.legend} aria-label={t('polls.views.legend')}>
      {poll.participants.map((p) => {
        const c = colors.get(p.id);
        return (
          <li key={p.id}>
            <UnstyledButton
              className={`${classes.chip} ${classes[`swatch-${c?.color ?? 'blue'}`]}`}
              aria-pressed={pinned === p.id}
              onClick={(): void => onPin(pinned === p.id ? null : p.id)}
              onMouseEnter={(): void => onHover(p.id)}
              onMouseLeave={(): void => onHover(null)}
              onFocus={(): void => onHover(p.id)}
              onBlur={(): void => onHover(null)}
            >
              <span className={classes.swatch} aria-hidden />
              <span className={classes.initials} aria-hidden>
                {c?.initials}
              </span>
              <span>{p.name || p.email}</span>
            </UnstyledButton>
          </li>
        );
      })}
    </ul>
  );
}
