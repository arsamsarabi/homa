import { Checkbox, Group, Radio, Stack, Switch, Text, TextInput, Title } from '@mantine/core';
import type { ChangeEvent, JSX } from 'react';
import { useTranslation } from 'react-i18next';
import { PlanLock, useSecondPicker } from '@/components';
import { useSecondDate } from '@/hooks/locale';
import { PlanningHoursFields } from '@/pages/settings/PlanningFields';
import type { RangeChoice } from '@/services/plan';
import { usePlan } from './model';

const CHOICES: readonly RangeChoice[] = ['today', 'week', 'month', 'custom'];

/** Step 1: the range, the planning hours and whether to re-plan blocked tasks. */
export function RangeStep(): JSX.Element {
  const { t } = useTranslation();
  const secondPicker = useSecondPicker();
  const secondDate = useSecondDate();
  const m = usePlan();
  return (
    <Stack gap="lg">
      <Radio.Group
        label={t('plan.range.label')}
        value={m.choice}
        onChange={(v: string): void => m.setChoice(v as RangeChoice)}
      >
        <Group gap="md" mt="xs">
          {CHOICES.map((c) => (
            <Radio key={c} value={c} label={t(`plan.range.${c}`)} />
          ))}
        </Group>
      </Radio.Group>
      {m.choice === 'custom' && (
        <Group align="flex-start" grow>
          <TextInput
            type="date"
            {...secondPicker()}
            label={t('plan.range.from')}
            min={m.today}
            value={m.custom.from}
            description={secondDate(m.custom.from)}
            onChange={(e: ChangeEvent<HTMLInputElement>): void =>
              m.setCustom({ ...m.custom, from: e.currentTarget.value })
            }
            error={m.rangeProblem ? t(`plan.rangeErrors.${m.rangeProblem}`) : undefined}
          />
          <TextInput
            type="date"
            {...secondPicker()}
            label={t('plan.range.to')}
            min={m.custom.from || m.today}
            value={m.custom.to}
            description={secondDate(m.custom.to)}
            onChange={(e: ChangeEvent<HTMLInputElement>): void =>
              m.setCustom({ ...m.custom, to: e.currentTarget.value })
            }
          />
        </Group>
      )}
      {m.beyondPlan && <PlanLock feature="planDays" />}
      <Stack gap="sm" component="section" aria-labelledby="plan-hours">
        <Title order={3} size="h5" id="plan-hours">
          {t('plan.hours')}
        </Title>
        <Text size="sm" c="dimmed">
          {t('settings.planning.hoursHint')}
        </Text>
        <PlanningHoursFields value={m.hours} onChange={m.setHours} />
        <Checkbox
          label={t('plan.remember')}
          checked={m.remember}
          onChange={(e: ChangeEvent<HTMLInputElement>): void => m.setRemember(e.currentTarget.checked)}
        />
      </Stack>
      <Switch
        label={t('plan.replan')}
        description={t('plan.replanHint')}
        checked={m.replanBlocked}
        onChange={(e: ChangeEvent<HTMLInputElement>): void => m.setReplanBlocked(e.currentTarget.checked)}
      />
    </Stack>
  );
}
