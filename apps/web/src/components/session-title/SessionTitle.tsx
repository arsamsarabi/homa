import { VisuallyHidden } from '@mantine/core';
import { IconTargetArrow } from '@tabler/icons-react';
import type { JSX } from 'react';
import { useTranslation } from 'react-i18next';
import type { RunStatus } from '@/schemas';

/** A routine session's title in a calendar block: routine icon, ✓ when done, struck through when skipped. */
export function SessionTitle({ title, status }: { title: string; status: RunStatus }): JSX.Element {
  const { t } = useTranslation();
  return (
    <>
      <IconTargetArrow size={12} aria-hidden style={{ verticalAlign: '-1px', marginInlineEnd: 2 }} />
      {status === 'done' && <span aria-hidden="true">✓ </span>}
      {status === 'skipped' ? <s>{title}</s> : title}
      {status !== 'open' && <VisuallyHidden> {t(`routines.calendar.${status}`)}</VisuallyHidden>}
    </>
  );
}
