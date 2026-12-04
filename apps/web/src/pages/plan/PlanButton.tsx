import { Button, type ButtonProps } from '@mantine/core';
import { IconCalendarPlus } from '@tabler/icons-react';
import type { JSX } from 'react';
import { useTranslation } from 'react-i18next';
import { usePlanWizard } from '@/stores';

/** Opens the planning wizard (Tasks page header, calendar toolbar). */
export function PlanButton({ size }: { size?: ButtonProps['size'] }): JSX.Element {
  const { t } = useTranslation();
  const open = usePlanWizard((s) => s.open);
  return (
    <Button size={size} variant="default" leftSection={<IconCalendarPlus size={14} aria-hidden />} onClick={open}>
      {t('plan.open')}
    </Button>
  );
}
