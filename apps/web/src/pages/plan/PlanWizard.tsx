import { Alert, Button, Group, Loader, Modal, Stack, Stepper, Title } from '@mantine/core';
import { useReducedMotion } from '@mantine/hooks';
import { type JSX, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { QueryErrorAlert } from '@/components';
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
  const blocked = m.step === 0 ? Boolean(m.rangeProblem) || m.hoursProblem : m.step === 1 ? m.ticked.size === 0 : false;
  return (
    <Stack gap="lg">
      <Stepper active={m.step} size="sm" allowNextStepsSelect={false}>
        {STEPS.map((s) => (
          <Stepper.Step key={s} label={t(`plan.steps.${s}`)} />
        ))}
      </Stepper>
      <Title order={2} size="h3" ref={heading} tabIndex={-1} className={classes.heading} data-autofocus>
        {t(`plan.headings.${STEPS[m.step]}`)}
      </Title>
      {m.error && (
        <Alert color="red" role="alert">
          {t('plan.loadFailed', { message: m.error.message })}
        </Alert>
      )}
      <Body />
      <Group justify="space-between">
        {m.step > 0 ? (
          <Button variant="default" className={classes.target} onClick={(): void => m.setStep((m.step - 1) as Step)}>
            {t('plan.back')}
          </Button>
        ) : (
          <span />
        )}
        {m.step < 3 && (
          <Button
            className={classes.target}
            loading={m.loading}
            disabled={blocked}
            onClick={(): void => (m.step === 2 ? m.setStep(3) : m.next())}
          >
            {t('plan.next')}
          </Button>
        )}
      </Group>
    </Stack>
  );
}

/** The planning wizard: Range, Tasks, Preview and Confirm, full screen. Mounted once in the app layout. */
export function PlanWizard(): JSX.Element {
  const { t } = useTranslation();
  const opened = usePlanWizard((s) => s.opened);
  const close = usePlanWizard((s) => s.close);
  const reduceMotion = useReducedMotion();
  const settings = useSettings();
  return (
    <Modal
      opened={opened}
      onClose={close}
      fullScreen
      title={t('plan.title')}
      transitionProps={reduceMotion ? { duration: 0 } : undefined}
    >
      {opened &&
        (settings.data ? (
          <PlanModelProvider settings={settings.data}>
            <Wizard />
          </PlanModelProvider>
        ) : settings.error ? (
          <QueryErrorAlert
            title={t('plan.settingsFailed')}
            error={settings.error}
            onRetry={(): void => void settings.refetch()}
          />
        ) : (
          <Loader size="sm" aria-label={t('common.loading')} />
        ))}
    </Modal>
  );
}
