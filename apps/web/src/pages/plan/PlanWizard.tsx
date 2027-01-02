import { Alert, Button, Group, Progress, Stack, Text, Title } from '@mantine/core';
import { IconAlertTriangle, IconWand } from '@tabler/icons-react';
import { type JSX, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { FormDrawer, FormFooter } from '@/components';
import { useSettings } from '@/hooks/settings';
import { usePlanWizard } from '@/stores';
import { ConfirmStep } from './ConfirmStep';
import { PlanModelProvider, type Step, usePlan } from './model';
import classes from './Plan.module.css';
import { PreviewStep } from './PreviewStep';
import { RangeStep } from './RangeStep';
import { TasksStep } from './TasksStep';

const STEPS = ['range', 'tasks', 'preview', 'confirm'] as const;
const BODIES = [RangeStep, TasksStep, PreviewStep, ConfirmStep] as const;

function Wizard(): JSX.Element {
  const { t } = useTranslation();
  const m = usePlan();
  const heading = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  // Focus the step's heading when the step changes, so a screen reader starts at the new step.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    heading.current?.focus();
  }, [m.step]);
  const Body = BODIES[m.step];
  const blocked =
    m.step === 0
      ? Boolean(m.rangeProblem) || m.hoursProblem || m.beyondPlan
      : m.step === 1
        ? m.ticked.size === 0
        : false;
  return (
    <Stack gap="lg">
      <Stack gap={6}>
        <Group justify="space-between" gap="xs">
          <Text size="sm" fw={500}>
            {t(`plan.steps.${STEPS[m.step]}`)}
          </Text>
          <Text size="xs" c="dimmed">
            {t('plan.stepOf', { step: m.step + 1, total: STEPS.length })}
          </Text>
        </Group>
        <Group gap={4} grow aria-hidden>
          {STEPS.map((s, i) => (
            <Progress key={s} value={i <= m.step ? 100 : 0} size="sm" />
          ))}
        </Group>
      </Stack>
      <Title order={2} size="h4" ref={heading} tabIndex={-1} className={classes.heading} data-autofocus>
        {t(`plan.headings.${STEPS[m.step]}`)}
      </Title>
      {m.error && (
        <Alert color="red" role="alert" icon={<IconAlertTriangle size={18} aria-hidden />}>
          {t('plan.loadFailed', { message: m.error.message })}
        </Alert>
      )}
      <Body />
      <FormFooter
        submitLabel={m.step < 3 ? t('plan.next') : undefined}
        submitting={m.loading}
        submitDisabled={blocked}
        onSubmit={(): void => (m.step === 2 ? m.setStep(3) : m.next())}
        start={
          m.step > 0 && (
            <Button variant="default" onClick={(): void => m.setStep((m.step - 1) as Step)}>
              {t('plan.back')}
            </Button>
          )
        }
      />
    </Stack>
  );
}

/** The planning wizard: Range, Tasks, Preview and Confirm, in a wide side panel. Mounted once in the app layout. */
export function PlanWizard(): JSX.Element {
  const { t } = useTranslation();
  const opened = usePlanWizard((s) => s.opened);
  const close = usePlanWizard((s) => s.close);
  const settings = useSettings();
  return (
    <FormDrawer
      opened={opened}
      onClose={close}
      size="xl"
      title={t('plan.title')}
      icon={<IconWand size={20} />}
      loading={opened && !settings.data && !settings.error}
      loadError={
        settings.error
          ? { title: t('plan.settingsFailed'), error: settings.error, onRetry: (): void => void settings.refetch() }
          : undefined
      }
    >
      {opened && settings.data && (
        <PlanModelProvider settings={settings.data}>
          <Wizard />
        </PlanModelProvider>
      )}
    </FormDrawer>
  );
}
