import {
  ActionIcon,
  Button,
  type ComboboxItem,
  type ComboboxLikeRenderOptionInput,
  Group,
  Select,
} from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { IconPlus } from '@tabler/icons-react';
import type { JSX } from 'react';
import { useTranslation } from 'react-i18next';
import { ShortcutHint, useShortcutHints } from '@/components';
import { type Language, languages } from '@/lib/i18n';
import { QuickAdd } from '@/pages/calendar/quick-add';
import type { View } from '@/schemas';
import { CALENDAR_SHORTCUTS, directed } from '@/services/shortcuts';
import { CalendarDateJump } from './CalendarDateJump';
import { CalendarFilter } from './CalendarFilter';
import classes from './CalendarToolbar.module.css';
import { DateNav } from './DateNav';
import { useCalendarDateJump } from './useCalendarDateJump';
import { useCalendarShortcuts } from './useCalendarShortcuts';
import { useCalendarToolbar } from './useCalendarToolbar';

/** Today, previous and next, the title, the calendar filter, the view switcher and "New event". */
export function CalendarToolbar(): JSX.Element {
  const { t, i18n } = useTranslation();
  const bar = useCalendarToolbar();
  const jump = useCalendarDateJump();
  const hints = useShortcutHints();
  const phone = useMediaQuery('(max-width: 48em)', false);
  const rtl = languages[i18n.language as Language]?.dir === 'rtl';
  // The key that runs a command; in right-to-left layouts the arrows swap (see directed).
  const keyFor = (c: 'previous' | 'next'): string | undefined =>
    hints ? CALENDAR_SHORTCUTS.find((s) => directed(s.command, rtl) === c)?.label : undefined;
  useCalendarShortcuts(bar);
  const dateNav = (
    <DateNav
      title={bar.title}
      secondaryTitle={bar.secondTitle}
      previousLabel={t('calendar.previous')}
      nextLabel={t('calendar.next')}
      onPrevious={bar.previous}
      onNext={bar.next}
      previousKey={keyFor('previous')}
      nextKey={keyFor('next')}
      titleOpened={jump.opened}
      onTitleOpenChange={jump.setOpened}
      picker={
        <CalendarDateJump
          date={jump.date}
          locale={jump.locale}
          weekStart={jump.weekStart}
          month={jump.month}
          dayNumber={jump.dayNumber}
          onPick={jump.pick}
        />
      }
    />
  );
  const view = (
    <Select
      aria-label={t('calendar.viewLabel')}
      data={bar.views}
      value={bar.view}
      onChange={(v: string | null): void => {
        if (v) bar.pickView(v);
      }}
      allowDeselect={false}
      w={phone ? undefined : 160}
      className={phone ? classes.view : undefined}
      renderOption={({ option }: ComboboxLikeRenderOptionInput<ComboboxItem>): JSX.Element => (
        <Group justify="space-between" wrap="nowrap" flex={1}>
          {option.label}
          <ShortcutHint command={`view.${option.value as View}`} />
        </Group>
      )}
    />
  );
  if (phone)
    return (
      <div className={classes.phone}>
        <Group gap="xs" wrap="nowrap" justify="space-between">
          <Button variant="default" onClick={bar.today} className={classes.keep}>
            {t('calendar.today')}
          </Button>
          <ActionIcon
            size="lg"
            variant="filled"
            aria-label={t('calendar.newEvent')}
            onClick={bar.newEvent}
            className={classes.keep}
          >
            <IconPlus size={18} aria-hidden />
          </ActionIcon>
        </Group>
        <div className={classes.phoneDate}>{dateNav}</div>
        <Group gap="xs" wrap="nowrap">
          <CalendarFilter compact />
          {view}
          <QuickAdd />
        </Group>
      </div>
    );
  return (
    <Group justify="space-between" wrap="wrap" gap="sm">
      <Group gap="xs">
        <Button variant="default" onClick={bar.today} rightSection={<ShortcutHint command="today" />}>
          {t('calendar.today')}
        </Button>
        {dateNav}
      </Group>
      <Group gap="xs">
        <CalendarFilter />
        {view}
        <Button
          leftSection={<IconPlus size={16} aria-hidden />}
          rightSection={<ShortcutHint command="newEvent" />}
          onClick={bar.newEvent}
        >
          {t('calendar.newEvent')}
        </Button>
      </Group>
    </Group>
  );
}
