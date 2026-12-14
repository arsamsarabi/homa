import { ActionIcon, Badge, Button, Drawer, Group, Stack, Text, TextInput } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { IconBolt } from '@tabler/icons-react';
import { type ChangeEvent, type JSX, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ShortcutHint } from '@/components';
import classes from './QuickAdd.module.css';
import { QUICK_ADD_INPUT_ID, useQuickAdd } from './useQuickAdd';

export const QUICK_ADD_OPEN_ID = 'quick-add-open';

/** One line that becomes an event: "Dentist tue 3pm 45m". Shows what it will create as you type. */
export function QuickAdd(): JSX.Element {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 48em)', false);
  const [open, setOpen] = useState(false);
  const q = useQuickAdd();
  const p = q.preview;
  const preview = p && (
    <Group gap={6} className={classes.preview} data-testid="quick-add-preview">
      {q.calendarColor && <span className={classes.dot} style={{ background: q.calendarColor }} aria-hidden />}
      <Text size="sm" fw={600}>
        {p.title || t('calendar.untitled')}
      </Text>
      <Badge variant="light" tt="none">
        {p.when}
      </Badge>
      {p.second && (
        <Badge variant="outline" tt="none">
          {p.second}
        </Badge>
      )}
      {p.length && (
        <Badge variant="light" color="gray" tt="none">
          {p.length}
        </Badge>
      )}
      {p.repeatText && (
        <Badge variant="light" color="gray" tt="none">
          {p.repeatText}
        </Badge>
      )}
      <Text size="sm" c="dimmed">
        {q.calendarName ?? t('quickAdd.noCalendar')}
      </Text>
      {p.defaulted && (
        <Text size="xs" c="dimmed">
          {t('quickAdd.noDate')}
        </Text>
      )}
      <Text size="xs" c="dimmed">
        {t(q.noCalendar ? 'quickAdd.hintNoCalendar' : 'quickAdd.hint')}
      </Text>
    </Group>
  );
  const form = (
    <Group gap="xs" wrap="nowrap" align="flex-start">
      <TextInput
        id={QUICK_ADD_INPUT_ID}
        flex={1}
        aria-label={t('quickAdd.label')}
        placeholder={t('quickAdd.placeholder')}
        leftSection={<IconBolt size={16} aria-hidden />}
        rightSection={q.text ? undefined : <ShortcutHint command="quickAdd" />}
        value={q.text}
        onChange={(e: ChangeEvent<HTMLInputElement>): void => q.setText(e.currentTarget.value)}
        onKeyDown={q.onKeyDown}
        readOnly={q.busy}
        maxLength={500}
        autoComplete="off"
        error={q.error}
        // The preview is the input's description, so screen readers read it with the field.
        description={preview}
        descriptionProps={{ component: 'div' }}
        inputWrapperOrder={['label', 'input', 'description', 'error']}
      />
      <Button variant="default" onClick={q.more} disabled={!q.text.trim()}>
        {t('quickAdd.more')}
      </Button>
    </Group>
  );
  useEffect(() => {
    if (!phone || !open) return;
    document.getElementById(QUICK_ADD_INPUT_ID)?.focus();
  }, [phone, open]);
  if (!phone) return form;
  return (
    <>
      <ActionIcon
        id={QUICK_ADD_OPEN_ID}
        size="lg"
        variant="default"
        aria-label={t('quickAdd.label')}
        onClick={(): void => setOpen(true)}
      >
        <IconBolt size={18} aria-hidden />
      </ActionIcon>
      <Drawer
        opened={open}
        onClose={(): void => setOpen(false)}
        position="bottom"
        title={t('quickAdd.label')}
        padding="md"
      >
        <Stack gap="sm">{form}</Stack>
      </Drawer>
    </>
  );
}
