import { ActionIcon, Group, Popover, Text, type TextInputProps, UnstyledButton, useDirection } from '@mantine/core';
import { IconCalendarEvent, IconChevronLeft, IconChevronRight } from '@tabler/icons-react';
import { type JSX, type KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCalendarLocale, useSecondCalendar } from '@/hooks/locale';
import { addDays } from '@/services/dates';
import { weekdayName, weekOrder } from '@/services/repeat';
import { type MonthWriter, monthGrid } from '@/services/second-calendar';
import classes from './SecondCalendarPicker.module.css';

const isoDay = (d: Date): string => d.toISOString().slice(0, 10);
const dayOfIso = (v: string): Date | null => {
  if (!/^\d{4}-\d{2}-\d{2}/.test(v)) return null;
  const d = new Date(`${v.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d;
};
const todayUtc = (): Date => {
  const n = new Date();
  return new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()));
};

/** Sets a field's value the way typing does, so React's onChange and a form's dirty check both see it. */
function typeInto(input: HTMLInputElement, value: string): void {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

const ARROWS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

/**
 * A button inside a date field that opens a month of the second calendar (#180). The browser's own
 * picker stays Gregorian; this one writes the chosen day back into the field, keeping any time.
 */
export function SecondCalendarPicker({
  month,
  day,
  disabled,
}: {
  month: MonthWriter;
  /** The day in the second calendar, "14 Azar", for screen readers. */
  day: (d: Date) => string;
  disabled?: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  const { dir } = useDirection();
  const { locale, weekStart } = useCalendarLocale();
  const trigger = useRef<HTMLButtonElement>(null);
  const grid = useRef<HTMLFieldSetElement>(null);
  const [opened, setOpened] = useState(false);
  const [shown, setShown] = useState(todayUtc);
  const [selected, setSelected] = useState<string>('');
  const [focusDay, setFocusDay] = useState<string | null>(null);

  // The button sits in the field's section, beside the input it fills.
  const input = (): HTMLInputElement | null =>
    trigger.current?.parentElement?.parentElement?.querySelector('input') ?? null;

  const g = useMemo(() => monthGrid(month, shown, weekStart), [month, shown, weekStart]);
  const gregorian = useMemo(() => new Intl.DateTimeFormat(locale, { day: 'numeric', timeZone: 'UTC' }), [locale]);
  const full = useMemo(() => new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }), [locale]);
  const today = isoDay(todayUtc());

  useEffect(() => {
    if (!opened || !focusDay) return;
    grid.current?.querySelector<HTMLButtonElement>(`[data-day="${focusDay}"]`)?.focus();
  }, [opened, focusDay]);

  const open = (): void => {
    const v = input()?.value ?? '';
    const day = dayOfIso(v) ?? todayUtc();
    setSelected(dayOfIso(v) ? v.slice(0, 10) : '');
    setShown(day);
    setFocusDay(isoDay(day));
    setOpened(true);
  };

  const pick = (d: Date): void => {
    const el = input();
    setOpened(false);
    if (!el) return;
    const time = el.value.slice(10) || (el.type === 'datetime-local' ? 'T09:00' : '');
    typeInto(el, isoDay(d) + time);
    el.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLFieldSetElement>): void => {
    const step = ARROWS[e.key];
    const from = (e.target as HTMLElement).dataset.day;
    if (step === undefined || !from) return;
    e.preventDefault();
    const sideways = Math.abs(step) === 1 && dir === 'rtl' ? -step : step;
    const to = addDays(new Date(`${from}T00:00:00Z`), sideways);
    if (to < g.start || to >= g.next) setShown(to);
    setFocusDay(isoDay(to));
  };

  const [Back, Forward] = dir === 'rtl' ? [IconChevronRight, IconChevronLeft] : [IconChevronLeft, IconChevronRight];

  return (
    <Popover
      opened={opened}
      onChange={setOpened}
      position="bottom-start"
      shadow="md"
      trapFocus
      returnFocus
      // Stay open while a drawer scrolls the field out of view.
      hideDetached={false}
    >
      <Popover.Target>
        <ActionIcon
          ref={trigger}
          variant="subtle"
          color="gray"
          size="sm"
          disabled={disabled}
          aria-label={t('secondCalendar.pick')}
          aria-expanded={opened}
          aria-haspopup="dialog"
          onClick={(): void => (opened ? setOpened(false) : open())}
        >
          <IconCalendarEvent size={16} aria-hidden />
        </ActionIcon>
      </Popover.Target>
      <Popover.Dropdown aria-label={t('secondCalendar.pick')} role="dialog">
        <Group justify="space-between" mb="xs" wrap="nowrap">
          <ActionIcon
            variant="subtle"
            color="gray"
            aria-label={t('secondCalendar.prevMonth')}
            onClick={(): void => setShown(g.prev)}
          >
            <Back size={16} aria-hidden />
          </ActionIcon>
          <Text fw={600} size="sm" aria-live="polite">
            {month.title(g.start)}
          </Text>
          <ActionIcon
            variant="subtle"
            color="gray"
            aria-label={t('secondCalendar.nextMonth')}
            onClick={(): void => setShown(g.next)}
          >
            <Forward size={16} aria-hidden />
          </ActionIcon>
        </Group>
        <fieldset className={classes.grid} ref={grid} onKeyDown={onKeyDown} aria-label={month.title(g.start)}>
          {weekOrder(weekStart).map((code) => (
            <Text key={code} size="xs" c="dimmed" ta="center" aria-hidden>
              {weekdayName(code, locale, 'narrow')}
            </Text>
          ))}
          {g.cells.map((d, i) =>
            d ? (
              <UnstyledButton
                key={isoDay(d)}
                className={classes.day}
                data-day={isoDay(d)}
                data-selected={isoDay(d) === selected || undefined}
                data-today={isoDay(d) === today || undefined}
                tabIndex={isoDay(d) === focusDay ? 0 : -1}
                // The popover's focus trap starts here: the field's day, or today.
                data-autofocus={isoDay(d) === focusDay || undefined}
                aria-label={`${day(d)}, ${full.format(d)}`}
                aria-pressed={isoDay(d) === selected}
                onClick={(): void => pick(d)}
              >
                <span>{month.dayNumber(d)}</span>
                <span className={classes.gregorian}>{gregorian.format(d)}</span>
              </UnstyledButton>
            ) : (
              <span key={`blank${i}`} />
            ),
          )}
        </fieldset>
      </Popover.Dropdown>
    </Popover>
  );
}

/**
 * Props for a date or date-time TextInput that add the second-calendar picker; none when the second
 * calendar shares the Gregorian days or there is none.
 */
export function useSecondPicker(): (
  disabled?: boolean,
) => Pick<TextInputProps, 'leftSection' | 'leftSectionPointerEvents'> {
  const second = useSecondCalendar();
  const month = second?.month;
  const day = second?.day;
  return (disabled?: boolean) =>
    month && day
      ? {
          leftSection: <SecondCalendarPicker month={month} day={day} disabled={disabled} />,
          leftSectionPointerEvents: 'all',
        }
      : {};
}
