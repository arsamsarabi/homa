import { IconClock } from '@tabler/icons-react';
import type { JSX } from 'react';
import { useTranslation } from 'react-i18next';
import { AmountPicker } from '@/components/amount-picker';
import { travelDuration } from '@/services/event-form';
import { DURATION_PRESETS, MAX_DURATION, MIN_DURATION } from '@/services/routines';

type DurationUnit = 'minutes' | 'hours';

/** The length of one session: the presets, or your own minutes or hours (5 minutes to 12 hours). */
export function DurationPicker({
  value,
  onChange,
}: {
  value: number;
  onChange: (minutes: number) => void;
}): JSX.Element {
  const { t, i18n } = useTranslation();
  const words = (minutes: number): string => travelDuration(minutes, i18n.language);
  const toMinutes = (n: number, unit: DurationUnit): number => (unit === 'hours' ? n * 60 : n);
  return (
    <AmountPicker<DurationUnit>
      label={t('routines.fields.duration')}
      icon={<IconClock size={14} aria-hidden />}
      valueText={words(value)}
      options={[...new Set([...DURATION_PRESETS, value])]
        .sort((a, b) => a - b)
        .map((m) => ({ key: String(m), label: words(m), selected: m === value, onSelect: (): void => onChange(m) }))}
      units={(['minutes', 'hours'] as const).map((u) => ({
        value: u,
        label: (count: number) => t(`units.${u}`, { count }),
      }))}
      initial={value % 60 === 0 ? { amount: value / 60, unit: 'hours' } : { amount: value, unit: 'minutes' }}
      min={1}
      preview={(n: number, unit: DurationUnit): string => words(toMinutes(n, unit))}
      onCustom={(n: number, unit: DurationUnit): string | undefined => {
        const minutes = toMinutes(n, unit);
        if (minutes < MIN_DURATION || minutes > MAX_DURATION) return t('routines.fields.durationMax');
        onChange(minutes);
        return undefined;
      }}
      submitLabel={t('routines.fields.durationSet')}
    />
  );
}
