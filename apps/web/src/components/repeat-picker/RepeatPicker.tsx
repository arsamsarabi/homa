import { Chip, Group, Text } from '@mantine/core';
import { IconRepeat } from '@tabler/icons-react';
import { type JSX, type ReactNode, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AmountPicker } from '@/components/amount-picker';
import { useCalendarLocale } from '@/hooks/locale';
import type { RepeatCalendar } from '@/schemas';
import {
  MAX_REPEAT_EVERY,
  parseRepeat,
  REPEAT_PRESETS,
  REPEAT_UNITS,
  type RepeatUnit,
  repeatLabel,
  repeatRule,
  type SimpleRepeat,
  sameRepeat,
  simpleRepeatLabel,
  type WeekdayCode,
  weekdayName,
  weekOrder,
} from '@/services/repeat';

const YEARLY_CALENDARS: readonly (RepeatCalendar | 'gregorian')[] = [
  'gregorian',
  'jalali',
  'hebrew',
  'dangi',
  'indian',
];

export type RepeatPickerProps = {
  /** The RRULE, or null for none. */
  value: string | null;
  onChange: (rrule: string | null) => void;
  /** The start's weekday: weekly rules default to it, and a rule on just it leaves BYDAY out. */
  startDay?: WeekdayCode;
  /** The units the custom row offers; all of REPEAT_UNITS by default. */
  units?: readonly RepeatUnit[];
  label?: string;
  description?: ReactNode;
  disabled?: boolean;
  /** Event editor: yearly rules can follow a second calendar. */
  calendars?: boolean;
  repeatCalendar?: RepeatCalendar | null;
  onRepeatCalendar?: (calendar: RepeatCalendar | null) => void;
  /** Default second calendar when picking a yearly rule, if it can hold a yearly date. */
  preferredCalendar?: RepeatCalendar | null;
};

/** "Does not repeat", presets, and "Every [N] [unit]" (on weekdays, for weeks). Keeps rules it can't build. */
export function RepeatPicker({
  value,
  onChange,
  startDay,
  units = REPEAT_UNITS,
  label,
  description,
  disabled,
  calendars,
  repeatCalendar = null,
  onRepeatCalendar,
  preferredCalendar = null,
}: RepeatPickerProps): JSX.Element {
  const { t } = useTranslation();
  const { locale, weekStart } = useCalendarLocale();
  const current = parseRepeat(value);
  const [days, setDays] = useState<WeekdayCode[]>([]);
  const [pickedCal, setPickedCal] = useState<RepeatCalendar | null>(repeatCalendar);
  const daysId = useId();
  const calId = useId();
  const yearly = current && current !== 'custom' && current.unit === 'years';
  const sentence = (r: SimpleRepeat | null): string =>
    r ? simpleRepeatLabel(r, t, locale, weekStart) : t('repeat.none');
  const calendarName = (c: RepeatCalendar | null): string =>
    c ? t(`repeat.calendar.${c}`) : t('repeat.calendar.gregorian');
  const fieldText = (rrule: string | null, cal: RepeatCalendar | null): string => {
    const base = repeatLabel(rrule, t, locale, weekStart);
    const parsed = parseRepeat(rrule);
    if (!calendars || !parsed || parsed === 'custom' || parsed.unit !== 'years') return base;
    return t('repeat.onCalendar', { rule: base, calendar: calendarName(cal) });
  };
  const apply = (rrule: string | null, cal: RepeatCalendar | null): void => {
    onChange(rrule);
    onRepeatCalendar?.(
      rrule && parseRepeat(rrule) !== 'custom' && (parseRepeat(rrule) as SimpleRepeat).unit === 'years' ? cal : null,
    );
  };

  const presets = REPEAT_PRESETS.map((r) => ({ rule: r ? repeatRule(r, startDay) : null, label: sentence(r) }));
  const offList = value && !presets.some((p) => sameRepeat(p.rule, value));
  const options = [
    ...presets.map((p) => ({
      key: p.rule ?? 'none',
      label: p.label,
      selected: sameRepeat(p.rule, value),
      onSelect: (): void => {
        const yearlyPick =
          p.rule && parseRepeat(p.rule) !== 'custom' && (parseRepeat(p.rule) as SimpleRepeat).unit === 'years';
        apply(p.rule, yearlyPick ? (repeatCalendar ?? preferredCalendar) : null);
      },
    })),
    // The current rule when it isn't a preset; one the picker can't build only shows.
    ...(offList
      ? [
          {
            key: `current:${value}`,
            label: repeatLabel(value, t, locale, weekStart),
            selected: true,
            ...(current !== 'custom' && { onSelect: (): void => apply(value, yearly ? repeatCalendar : null) }),
          },
        ]
      : []),
  ];
  const simple = current && current !== 'custom' ? current : undefined;
  const ownDays = (r: SimpleRepeat | undefined): WeekdayCode[] =>
    r?.days.length ? r.days : startDay ? [startDay] : [];

  return (
    <AmountPicker<RepeatUnit>
      label={label ?? t('editor.repeat')}
      description={description}
      icon={<IconRepeat size={14} aria-hidden />}
      valueText={fieldText(value, repeatCalendar)}
      disabled={disabled}
      options={options}
      units={units.map((u) => ({ value: u, label: (count: number) => t(`units.${u}`, { count }) }))}
      initial={{ amount: simple?.every ?? 1, unit: simple?.unit ?? 'weeks' }}
      onOpen={(): void => {
        setDays(ownDays(simple));
        setPickedCal(repeatCalendar);
      }}
      prefix={t('repeat.every')}
      preview={(every: number, unit: RepeatUnit): string => sentence({ every, unit, days })}
      onCustom={(every: number, unit: RepeatUnit): string | undefined => {
        if (every > MAX_REPEAT_EVERY) return t('repeat.tooMany', { max: MAX_REPEAT_EVERY });
        apply(repeatRule({ every, unit, days }, startDay), unit === 'years' ? pickedCal : null);
        return undefined;
      }}
      submitLabel={t('repeat.set')}
      extra={(unit: RepeatUnit): ReactNode => (
        <>
          {unit === 'weeks' && (
            <div>
              <Text size="xs" c="dimmed" mb={4} id={daysId}>
                {t('repeat.on')}
              </Text>
              <Chip.Group
                multiple
                value={days}
                onChange={(v: string[]): void => setDays(v.length ? (v as WeekdayCode[]) : days)}
              >
                <Group gap={4} role="group" aria-labelledby={daysId}>
                  {weekOrder(weekStart).map((d) => (
                    <Chip key={d} value={d} size="xs" radius="sm" aria-label={weekdayName(d, locale, 'long')}>
                      {weekdayName(d, locale, 'narrow')}
                    </Chip>
                  ))}
                </Group>
              </Chip.Group>
            </div>
          )}
          {calendars && unit === 'years' && (
            <div>
              <Text size="xs" c="dimmed" mb={4} id={calId}>
                {t('repeat.calendarLabel')}
              </Text>
              <Chip.Group
                multiple={false}
                value={pickedCal ?? 'gregorian'}
                onChange={(v: string): void => setPickedCal(v === 'gregorian' ? null : (v as RepeatCalendar))}
              >
                <Group gap={4} role="group" aria-labelledby={calId}>
                  {YEARLY_CALENDARS.map((c) => (
                    <Chip key={c} value={c} size="xs" radius="sm">
                      {c === 'gregorian' ? t('repeat.calendar.gregorian') : t(`repeat.calendar.${c}`)}
                    </Chip>
                  ))}
                </Group>
              </Chip.Group>
            </div>
          )}
        </>
      )}
    />
  );
}
