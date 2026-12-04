import { Button, Modal, Stack, Text } from '@mantine/core';
import type { JSX } from 'react';
import { useTranslation } from 'react-i18next';
import { useCalendarPageModel } from '@/pages/calendar/model';

/** "Find another time this week?" when a routine session is deleted from the calendar. */
export function RunDeleteModal(): JSX.Element {
  const { t } = useTranslation();
  const { runQuestion, answerRun } = useCalendarPageModel().scope;
  return (
    <Modal
      opened={runQuestion}
      onClose={() => answerRun(null)}
      title={t('routines.sessions.askTitle')}
      size="sm"
      centered
      radius="lg"
    >
      <Stack>
        <Text size="sm">{t('routines.sessions.askBody')}</Text>
        <Button onClick={() => answerRun('refill')} data-autofocus>
          {t('routines.sessions.refill')}
        </Button>
        <Button variant="default" onClick={() => answerRun('skip')}>
          {t('routines.sessions.justSkip')}
        </Button>
        <Button variant="subtle" onClick={() => answerRun(null)}>
          {t('common.cancel')}
        </Button>
      </Stack>
    </Modal>
  );
}
