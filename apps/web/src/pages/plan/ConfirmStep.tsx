import { Alert, Button, NativeSelect, Stack, Text } from '@mantine/core';
import { IconAlertTriangle } from '@tabler/icons-react';
import { type ChangeEvent, type JSX, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCalendars } from '@/hooks/calendar';
import { useCalendarLocale, useDateFormats } from '@/hooks/locale';
import { writableCalendarPickerGroups } from '@/services/calendar-sharing';
import { travelDuration } from '@/services/event-form';
import { wallParts } from '@/services/plan';
import { defaultCalendarId, useLastCalendar } from '@/stores';
import { usePlan } from './model';
import classes from './Plan.module.css';

/** Step 4: the summary, the calendar, and Add to calendar. */
export function ConfirmStep(): JSX.Element {
  const { t, i18n } = useTranslation();
  const m = usePlan();
  const formats = useDateFormats(useCalendarLocale());
  const calendars = useCalendars();
  const lastId = useLastCalendar((s) => s.id);
  const [picked, setPicked] = useState<string>();
  // Blocks are your own time: only your own calendars, never one shared with you.
  const groups = useMemo(
    () =>
      writableCalendarPickerGroups(
        (calendars.data ?? []).filter((c) => c.access === 'owner'),
        t('calendars.mine'),
        (name: string) => t('calendars.sharedBy', { name }),
      ),
    [calendars.data, t],
  );
  // Until one is picked: the last one used, else the first of yours (calendars load late).
  const calendarId =
    picked ??
    defaultCalendarId(
      groups.flatMap((g) => g.items.map((i) => i.value)),
      lastId,
    ) ??
    '';
  const blocks = m.proposal.blocks;
  const minutes = blocks.reduce((s, b) => s + (Date.parse(b.end) - Date.parse(b.start)) / 60_000, 0);
  const days = blocks.map((b) => wallParts(b.start, m.tz).day).sort();
  const label = (d: string | undefined): string => formats.weekdayLong.format(new Date(`${d}T00:00:00Z`));
  const time = travelDuration(minutes, i18n.language);
  const first = days[0];
  const last = days.at(-1);

  if (blocks.length === 0) return <Text>{t('plan.nothingToAdd')}</Text>;
  return (
    <Stack gap="md" maw={480}>
      <Text fw={500}>
        {first === last
          ? t('plan.summaryDay', { count: blocks.length, time, day: label(first) })
          : t('plan.summary', { count: blocks.length, time, from: label(first), to: label(last) })}
      </Text>
      {calendars.isSuccess && groups.length === 0 ? (
        <Text>{t('tasks.noCalendars')}</Text>
      ) : (
        <NativeSelect
          label={t('plan.calendar')}
          description={t('plan.calendarHint')}
          value={calendarId}
          onChange={(e: ChangeEvent<HTMLSelectElement>): void => setPicked(e.currentTarget.value)}
          data={groups}
        />
      )}
      {m.confirmError && (
        <Alert color="red" role="alert" icon={<IconAlertTriangle size={18} aria-hidden />}>
          {t('plan.confirmFailed', { message: m.confirmError.message })}
        </Alert>
      )}
      <div>
        <Button
          className={classes.target}
          loading={m.confirming}
          disabled={!calendarId}
          onClick={(): void => m.confirm(calendarId)}
        >
          {t('plan.addToCalendar')}
        </Button>
      </div>
    </Stack>
  );
}
