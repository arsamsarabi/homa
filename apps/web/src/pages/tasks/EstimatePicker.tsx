import { IconHourglass } from '@tabler/icons-react';
import type { JSX, ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { AmountPicker, type TriggerProps } from '@/components/amount-picker';
import { travelDuration } from '@/services/event-form';

export const MIN_ESTIMATE = 15;
export const MAX_ESTIMATE = 240;
const PRESETS = [15, 30, 45, 60, 90, 120, 180, 240];

type Unit = 'minutes' | 'hours';

/** How long a task takes: a preset, or your own minutes or hours (15 minutes to 4 hours), or none. */
export function EstimatePicker({
  value,
  onChange,
  trigger,
}: {
  value: number | null;
  onChange: (minutes: number | null) => void;
  /** A compact button in place of the field (the planning wizard's rows). */
  trigger?: (props: TriggerProps) => ReactElement;
}): JSX.Element {
  const { t, i18n } = useTranslation();
  const words = (minutes: number): string => travelDuration(minutes, i18n.language);
  const toMinutes = (n: number, unit: Unit): number => (unit === 'hours' ? n * 60 : n);
  const current = value ?? 60;
  return (
    <AmountPicker<Unit>
      label={t('tasks.estimate')}
      description={t('tasks.estimateHint')}
      icon={<IconHourglass size={14} aria-hidden />}
      valueText={value === null ? t('tasks.noEstimate') : words(value)}
      options={[
        { key: 'none', label: t('tasks.noEstimate'), selected: value === null, onSelect: (): void => onChange(null) },
        ...[...new Set(value === null ? PRESETS : [...PRESETS, value])]
          .sort((a, b) => a - b)
          .map((m) => ({ key: String(m), label: words(m), selected: m === value, onSelect: (): void => onChange(m) })),
      ]}
      units={(['minutes', 'hours'] as const).map((u) => ({
        value: u,
        label: (count: number) => t(`units.${u}`, { count }),
      }))}
      initial={current % 60 === 0 ? { amount: current / 60, unit: 'hours' } : { amount: current, unit: 'minutes' }}
      min={1}
      preview={(n: number, unit: Unit): string => words(toMinutes(n, unit))}
      onCustom={(n: number, unit: Unit): string | undefined => {
        const minutes = toMinutes(n, unit);
        if (minutes < MIN_ESTIMATE || minutes > MAX_ESTIMATE) return t('tasks.estimateRange');
        onChange(minutes);
        return undefined;
      }}
      submitLabel={t('tasks.estimateSet')}
      trigger={trigger}
    />
  );
}
