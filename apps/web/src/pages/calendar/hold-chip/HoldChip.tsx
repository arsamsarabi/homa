import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';
import { useTranslation } from 'react-i18next';
import type { DayHold } from '@/pages/calendar/model';
import classes from './HoldChip.module.css';

/** A tentative hold in the agenda or a month cell: dashed, "Tentative: …", opening its poll. */
export function HoldChip({ hold, time }: { hold: DayHold; time: Intl.DateTimeFormat }): JSX.Element {
  const { t } = useTranslation();
  const when = `${time.format(hold.start)} – ${time.format(hold.end)}`;
  return (
    <Link
      to="/polls/$pollId"
      params={{ pollId: hold.pollId }}
      className={classes.chip}
      aria-label={t('polls.holdLabel', { title: hold.title, time: when })}
    >
      <span className={classes.time}>{time.format(hold.start)}</span>
      <span className={classes.title}>{t('polls.hold', { title: hold.title })}</span>
    </Link>
  );
}
