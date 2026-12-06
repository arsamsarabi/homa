import { Chip, Group, NumberInput, Select, Stack, Switch, Text, TextInput } from '@mantine/core';
import type { ChangeEvent, JSX } from 'react';
import { useTranslation } from 'react-i18next';
import { useSecondPicker } from '@/components';
import { useCalendarLocale, useSecondDate } from '@/hooks/locale';
import type { PollMode } from '@/schemas';

/** What the trip and window kinds ask for; times are "HH:MM", days "YYYY-MM-DD", `startDays` a Sunday-first bitmask. */
export type ModeValue = {
  from: string;
  to: string;
  minNights: number | string;
  maxNights: number | string;
  startDays: number;
  weekend: boolean;
  dayFrom: string;
  dayTo: string;
};

/** "00:00" to "24:00" in half hours. */
const HALF_HOURS = Array.from(
  { length: 49 },
  (_, i): string => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`,
);

export const ALL_DAYS = 127;
export const TRIP_DAYS = 92;
export const WINDOW_DAYS = 31;

export type ModeFieldsProps = {
  mode: Exclude<PollMode, 'slots'>;
  value: ModeValue;
  onChange: (patch: Partial<ModeValue>) => void;
  disabled: boolean;
  /** Where each date or hours problem shows, by field. */
  errors: Partial<Record<'window' | 'nights' | 'startDays' | 'hours', string>>;
};

/** The days, and for a trip the nights and start days, for a window the daily hours. */
export function ModeFields({ mode, value, onChange, disabled, errors }: ModeFieldsProps): JSX.Element {
  const { t } = useTranslation();
  const secondPicker = useSecondPicker();
  const secondDate = useSecondDate();
  const { locale, weekStart } = useCalendarLocale();
  // 2030-01-06 is a Sunday, so day i of the week starting at `weekStart` is bit (weekStart + i) % 7.
  const weekdays = Array.from({ length: 7 }, (_, i) => {
    const bit = (weekStart + i) % 7;
    const at = new Date(Date.UTC(2030, 0, 6 + bit));
    const name = (weekday: 'narrow' | 'long'): string =>
      new Intl.DateTimeFormat(locale, { weekday, timeZone: 'UTC' }).format(at);
    return { bit, short: name('narrow'), long: name('long') };
  });
  const chosen = weekdays.filter((d) => value.startDays & (1 << d.bit)).map((d) => String(d.bit));
  const hours = (key: 'dayFrom' | 'dayTo', label: string): JSX.Element => (
    <Select
      label={label}
      data={key === 'dayFrom' ? HALF_HOURS.slice(0, -1) : HALF_HOURS.slice(1)}
      value={value[key]}
      disabled={disabled}
      required
      allowDeselect={false}
      comboboxProps={{ withinPortal: false }}
      onChange={(v: string | null): void => {
        if (v) onChange({ [key]: v });
      }}
      style={{ flex: 1 }}
    />
  );
  return (
    <Stack>
      <Group align="flex-start" wrap="nowrap">
        <TextInput
          type="date"
          {...secondPicker(disabled)}
          label={t('polls.mode.from')}
          value={value.from}
          description={secondDate(value.from)}
          disabled={disabled}
          required
          error={errors.window}
          onChange={(e: ChangeEvent<HTMLInputElement>): void => onChange({ from: e.currentTarget.value })}
          style={{ flex: 1 }}
        />
        <TextInput
          type="date"
          {...secondPicker(disabled)}
          label={t('polls.mode.to')}
          value={value.to}
          description={secondDate(value.to)}
          disabled={disabled}
          required
          onChange={(e: ChangeEvent<HTMLInputElement>): void => onChange({ to: e.currentTarget.value })}
          style={{ flex: 1 }}
        />
      </Group>
      {mode === 'trip' ? (
        <>
          <Group align="flex-start" wrap="nowrap">
            <NumberInput
              label={t('polls.mode.nightsFrom')}
              min={1}
              max={30}
              allowDecimal={false}
              value={value.minNights}
              disabled={disabled}
              error={errors.nights}
              onChange={(v: number | string): void => onChange({ minNights: v })}
              style={{ flex: 1 }}
            />
            <NumberInput
              label={t('polls.mode.nightsTo')}
              min={1}
              max={30}
              allowDecimal={false}
              value={value.maxNights}
              disabled={disabled}
              onChange={(v: number | string): void => onChange({ maxNights: v })}
              style={{ flex: 1 }}
            />
          </Group>
          <Stack gap={4}>
            <Text size="sm" fw={500} id="poll-start-days">
              {t('polls.mode.startDays')}
            </Text>
            <Chip.Group
              multiple
              value={chosen}
              onChange={(v: string[]): void => onChange({ startDays: v.reduce((m, b) => m | (1 << Number(b)), 0) })}
            >
              <Group gap="xs" role="group" aria-labelledby="poll-start-days">
                {weekdays.map((d) => (
                  <Chip key={d.bit} value={String(d.bit)} disabled={disabled} size="xs" aria-label={d.long}>
                    {d.short}
                  </Chip>
                ))}
              </Group>
            </Chip.Group>
            {errors.startDays && (
              <Text size="xs" c="red" role="alert">
                {errors.startDays}
              </Text>
            )}
          </Stack>
          <Switch
            label={t('polls.mode.weekend')}
            checked={value.weekend}
            disabled={disabled}
            onChange={(e: ChangeEvent<HTMLInputElement>): void => onChange({ weekend: e.currentTarget.checked })}
          />
        </>
      ) : (
        <Group align="flex-start" wrap="nowrap">
          {hours('dayFrom', t('polls.mode.hoursFrom'))}
          {hours('dayTo', t('polls.mode.hoursTo'))}
        </Group>
      )}
      {mode === 'window' && errors.hours && (
        <Text size="xs" c="red" role="alert">
          {errors.hours}
        </Text>
      )}
    </Stack>
  );
}
