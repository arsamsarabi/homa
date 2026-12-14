import {
  ActionIcon,
  Alert,
  Button,
  Chip,
  CloseButton,
  ColorSwatch,
  Group,
  Menu,
  Select,
  Stack,
  Switch,
  Text,
  Textarea,
  TextInput,
} from '@mantine/core';
import { IconAlertTriangle, IconDots, IconTrash } from '@tabler/icons-react';
import type { ChangeEvent, JSX } from 'react';
import { useTranslation } from 'react-i18next';
import { LocationText, ReminderChips, RepeatPicker, useSecondPicker } from '@/components';
import { useSecondDate } from '@/hooks/locale';
import { useSettings } from '@/hooks/settings';
import { useAddedBy } from '@/pages/calendar/model';
import type { RepeatCalendar } from '@/schemas';
import type { Draft } from '@/services/event-form';
import { parseRepeat } from '@/services/repeat';
import { yearlyDateLabel } from '@/services/second-calendar';
import classes from './EventEditor.module.css';
import { FreeBusyDetails } from './FreeBusyDetails';
import { ReadOnlyDetails } from './ReadOnlyDetails';
import { SessionCard } from './SessionCard';
import { TravelPicker } from './TravelPicker';
import { useEventForm } from './useEventForm';

/** Header (calendar, type, more, close), an inline title, then times, repeat, location and notes. */
export function EventForm({ draft }: { draft: Draft }): JSX.Element {
  const { t, i18n } = useTranslation();
  const secondPicker = useSecondPicker();
  const f = useEventForm(draft);
  const input = f.allDay ? 'date' : 'datetime-local';
  const addedBy = useAddedBy(f.occurrence);
  const secondDate = useSecondDate();
  const settings = useSettings().data;
  const yearly = parseRepeat(f.repeat);
  const yearlyOn = Boolean(yearly && yearly !== 'custom' && yearly.unit === 'years');
  const eventDate = (value: string): string | undefined => {
    if (!f.repeatCalendar) return secondDate(value);
    const day = new Date(`${value.slice(0, 10)}T00:00:00Z`);
    if (Number.isNaN(day.getTime())) return secondDate(value);
    const seriesStart = f.occurrence?.seriesStart ? new Date(f.occurrence.seriesStart) : day;
    return yearlyDateLabel(
      f.repeatCalendar,
      settings?.secondaryCalendarScript ?? 'interface',
      i18n.language,
      t,
      day,
      seriesStart,
      f.tz,
      f.allDay,
    );
  };
  // A poll decided the time and place; inputs stay in the form (read-only) so they're sent unchanged.
  const locked = Boolean(f.occurrence?.pollId);
  if (f.freeBusy && f.occurrence) return <FreeBusyDetails occurrence={f.occurrence} onClose={f.close} />;
  if (f.readOnly && f.occurrence) return <ReadOnlyDetails occurrence={f.occurrence} onClose={f.close} />;

  return (
    <form onSubmit={f.submit} onInput={f.markDirty}>
      <Stack gap="sm">
        <Group gap="xs" wrap="nowrap">
          <ColorSwatch color={f.color ?? 'var(--mantine-primary-color-filled)'} size={12} aria-hidden />
          <Select
            aria-label={t('editor.calendar')}
            data={f.calendarOptions}
            value={f.calendarId}
            onChange={(v: string | null): void => {
              if (v) f.setCalendarId(v);
            }}
            allowDeselect={false}
            variant="unstyled"
            size="xs"
            className={classes.calendar}
            comboboxProps={{ withinPortal: false }}
          />
          <Text size="xs" c="dimmed" className={classes.kind}>
            {t('editor.event')}
          </Text>
          {f.occurrence && (
            <Menu position="bottom-end" withinPortal={false}>
              <Menu.Target>
                <ActionIcon variant="subtle" color="gray" size="sm" aria-label={t('editor.more')}>
                  <IconDots size={16} aria-hidden />
                </ActionIcon>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Item
                  color="red"
                  leftSection={<IconTrash size={14} aria-hidden />}
                  onClick={f.remove}
                  disabled={f.busy}
                >
                  {t('editor.delete')}
                </Menu.Item>
              </Menu.Dropdown>
            </Menu>
          )}
          <CloseButton size="sm" onClick={f.close} aria-label={t('common.close')} />
        </Group>
        {addedBy && (
          <Text size="xs" c="dimmed">
            {t('editor.addedBy', { name: addedBy })}
          </Text>
        )}
        {f.occurrence?.routineRun && (
          <SessionCard
            run={f.occurrence.routineRun}
            summary={f.occurrence.summary}
            completionNote={f.occurrence.completionNote}
          />
        )}
        <TextInput
          name="summary"
          aria-label={t('editor.title')}
          placeholder={t('editor.titlePlaceholder')}
          defaultValue={f.summary}
          onChange={(e: ChangeEvent<HTMLInputElement>): void => f.setSummary(e.currentTarget.value)}
          variant="unstyled"
          size="lg"
          classNames={{ input: classes.title }}
          data-autofocus
        />
        {f.occurrence?.pollId && (
          <Text size="xs" c="dimmed">
            {t('editor.pollLocked')}
          </Text>
        )}
        <Group grow>
          <TextInput
            key={`s${f.allDay}`}
            name="start"
            type={input}
            {...secondPicker(locked)}
            label={t('editor.start')}
            value={f.times.start}
            description={eventDate(f.times.start)}
            onChange={(e: ChangeEvent<HTMLInputElement>): void => f.setStart(e.currentTarget.value)}
            size="xs"
            readOnly={locked}
            required
          />
          <TextInput
            key={`e${f.allDay}`}
            name="end"
            type={input}
            {...secondPicker(locked)}
            label={t('editor.end')}
            value={f.times.end}
            description={eventDate(f.times.end)}
            onChange={(e: ChangeEvent<HTMLInputElement>): void => f.setEnd(e.currentTarget.value)}
            size="xs"
            readOnly={locked}
            required
          />
        </Group>
        <Switch
          label={t('editor.allDay')}
          size="xs"
          checked={f.allDay}
          disabled={locked}
          onChange={(e: ChangeEvent<HTMLInputElement>): void => f.setAllDay(e.currentTarget.checked)}
        />
        {!f.allDay && (
          <Select
            label={t('editor.timeZone')}
            data={f.zones}
            value={f.tz}
            onChange={(v: string | null): void => {
              if (v) f.setTz(v);
            }}
            size="xs"
            disabled={locked}
            searchable
            allowDeselect={false}
            limit={50}
            comboboxProps={{ withinPortal: false }}
          />
        )}
        {!f.allDay && (
          <TravelPicker
            value={f.travelMinutes}
            onChange={f.setTravelMinutes}
            description={f.travelLocal ? t('editor.travelLocal') : undefined}
          />
        )}
        {/* A routine session is one time slot: it can't repeat. */}
        {!f.occurrence?.routineRun && (
          <RepeatPicker
            value={f.repeat}
            onChange={f.setRepeat}
            startDay={f.startDay}
            disabled={f.repeatLoading || locked}
            description={f.repeatLocal ? t('editor.repeatLocal') : undefined}
            calendars
            repeatCalendar={f.repeatCalendar}
            onRepeatCalendar={f.setRepeatCalendar}
            preferredCalendar={f.preferredCalendar}
          />
        )}
        {yearlyOn && !f.occurrence?.routineRun && (
          <div>
            <Text size="xs" c="dimmed" mb={4} id="repeat-calendar">
              {t('repeat.calendarLabel')}
            </Text>
            <Chip.Group
              multiple={false}
              value={f.repeatCalendar ?? 'gregorian'}
              onChange={(v: string): void => f.setRepeatCalendar(v === 'gregorian' ? null : (v as RepeatCalendar))}
            >
              <Group gap={4} role="group" aria-labelledby="repeat-calendar">
                {(['gregorian', 'jalali', 'hebrew', 'dangi', 'indian'] as const).map((c) => (
                  <Chip key={c} value={c} size="xs" radius="sm" disabled={f.repeatLoading || locked}>
                    {t(`repeat.calendar.${c}`)}
                  </Chip>
                ))}
              </Group>
            </Chip.Group>
          </div>
        )}
        <ReminderChips value={f.reminders} onChange={f.setReminders} disabled={f.remindersLoading} />
        <LocationText
          defaultValue={f.occurrence?.location ?? ''}
          defaultLat={f.occurrence?.locationLat ?? null}
          defaultLng={f.occurrence?.locationLng ?? null}
          readOnly={locked}
          onDirty={f.markDirty}
        />
        <Textarea
          name="description"
          label={t('editor.description')}
          size="xs"
          defaultValue={f.occurrence?.description ?? ''}
          autosize
          minRows={2}
          maxRows={6}
        />
        {f.error && (
          <Alert color="red" role="alert" variant="light" icon={<IconAlertTriangle size={16} aria-hidden />}>
            {f.error}
          </Alert>
        )}
        <Group justify="flex-end" gap="xs">
          <Button variant="default" size="xs" onClick={f.close}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" size="xs" loading={f.busy}>
            {t('editor.save')}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
