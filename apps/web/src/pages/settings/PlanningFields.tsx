import { Button, Group, NativeSelect, Stack, Switch, Text, Title } from '@mantine/core';
import { type ChangeEvent, type JSX, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { DayChips } from '@/pages/routines/DayChips';
import { DEFAULT_PLANNING_HOURS, type Settings } from '@/schemas';

const pad = (n: number): string => String(n).padStart(2, '0');
/** Minutes from midnight as HH:MM; 1440 is 24:00. */
const clock = (m: number): string => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
const STEPS = Array.from({ length: 97 }, (_, i) => i * 15);

/** Settings → General → Planning: the hours the planner may use, and whether it suggests undated tasks. */
export function PlanningFields({
  value,
  onChange,
}: {
  value: Settings;
  onChange: (patch: Partial<Settings>) => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { from, to, days } = value.planningHours;
  const set = (patch: Partial<Settings['planningHours']>): void =>
    onChange({ planningHours: { from, to, days, ...patch } });
  const times = (keep: (m: number) => boolean): { value: string; label: string }[] =>
    STEPS.filter(keep).map((m) => ({ value: String(m), label: clock(m) }));
  const fromOptions = useMemo(() => times((m) => m < 1440), []);
  const toOptions = useMemo(() => times((m) => m > 0), []);
  const isDefault =
    from === DEFAULT_PLANNING_HOURS.from && to === DEFAULT_PLANNING_HOURS.to && days === DEFAULT_PLANNING_HOURS.days;
  return (
    <Stack gap="sm" component="section" aria-labelledby="planning-title">
      <Title order={2} size="h4" id="planning-title">
        {t('settings.planning.title')}
      </Title>
      <Text size="sm" c="dimmed">
        {t('settings.planning.hoursHint')}
      </Text>
      <Group align="flex-start" grow>
        <NativeSelect
          label={t('settings.planning.from')}
          data={fromOptions}
          value={String(from)}
          onChange={(e: ChangeEvent<HTMLSelectElement>): void => set({ from: Number(e.currentTarget.value) })}
          error={from >= to ? t('settings.planning.order') : undefined}
        />
        <NativeSelect
          label={t('settings.planning.to')}
          data={toOptions}
          value={String(to)}
          onChange={(e: ChangeEvent<HTMLSelectElement>): void => set({ to: Number(e.currentTarget.value) })}
        />
      </Group>
      <DayChips
        value={days}
        // The chips can't reach zero days: the last one stays on.
        onChange={(d: number): void => (d === 0 ? undefined : set({ days: d }))}
      />
      <Group>
        <Button
          variant="default"
          size="xs"
          disabled={isDefault}
          onClick={(): void => set({ ...DEFAULT_PLANNING_HOURS })}
        >
          {t('settings.planning.reset')}
        </Button>
      </Group>
      <Switch
        label={t('settings.planning.suggestUndated')}
        description={t('settings.planning.suggestUndatedHint')}
        checked={value.planSuggestUndated}
        onChange={(e: ChangeEvent<HTMLInputElement>): void => onChange({ planSuggestUndated: e.currentTarget.checked })}
      />
    </Stack>
  );
}
