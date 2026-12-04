import { Alert, Stack } from '@mantine/core';
import { IconAlertTriangle } from '@tabler/icons-react';
import type { JSX } from 'react';
import { useTranslation } from 'react-i18next';
import { usePlan } from './model';
import classes from './Plan.module.css';
import { PreviewGrid } from './PreviewGrid';
import { NeedsTimeList, ProposedList } from './ProposalList';
import { SuggestionCards } from './SuggestionCards';

/** Step 3: the proposal on a calendar, with the lists to move, place or drop tasks, and suggestions. */
export function PreviewStep(): JSX.Element {
  const { t } = useTranslation();
  const m = usePlan();
  return (
    <Stack gap="md">
      {m.clashNotice && (
        <Alert color="red" role="alert" icon={<IconAlertTriangle size={18} aria-hidden />}>
          {t('plan.clashNotice')}
        </Alert>
      )}
      <div className={classes.preview}>
        <PreviewGrid />
        <Stack gap="lg">
          <NeedsTimeList />
          <SuggestionCards />
          <ProposedList />
        </Stack>
      </div>
    </Stack>
  );
}
