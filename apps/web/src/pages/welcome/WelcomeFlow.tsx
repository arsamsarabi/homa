import { Container, Image, Stack, Stepper, Text, Title } from '@mantine/core';
import { type JSX, type ReactNode, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSession } from '@/hooks/session';
import { CalendarsStep } from './CalendarsStep';
import { DoneStep } from './DoneStep';
import { SharingStep } from './SharingStep';
import { savedStep, saveStep } from './welcome-step';
import { YouStep } from './YouStep';

/** A step before the shared ones (setup's admin account and instance). */
export type LeadStep = { label: string; render: (next: () => void) => ReactNode };

export type WelcomeFlowProps = {
  title: string;
  intro: string;
  /** Steps before You, Sharing and Calendars. */
  lead?: readonly LeadStep[];
  /** The step to open on; a setup admin who reloads resumes after the account step. */
  initial?: number;
  /** Back never goes before this step (the admin account, once it exists). */
  floor?: number;
};

/**
 * The welcome every account goes through: You, Sharing, Calendars, then done. Setup puts the
 * admin account and the instance's settings in front; a new account starts at You.
 */
export function WelcomeFlow({ title, intro, lead = [], initial = 0, floor = 0 }: WelcomeFlowProps): JSX.Element {
  const { t } = useTranslation();
  const userId = useSession().data?.user.id;
  const last = lead.length + 3; // Stepper.Completed
  // The account step (setup) only resumes once the account exists, through `initial`.
  const [active, setActive] = useState(() => Math.min(Math.max(initial, savedStep(userId)), last));
  useEffect(() => saveStep(userId, active), [userId, active]);
  const next = (): void => setActive((a) => a + 1);
  const back = (): void => setActive((a) => Math.max(floor, a - 1));
  const shared = lead.length;

  return (
    <Container size="lg" py="xl">
      <Stack>
        <Image src="/homa-capital-320.webp" alt="" w={96} />
        <Title order={1}>{title}</Title>
        <Text c="dimmed">{intro}</Text>
        <Stepper
          active={active}
          size="sm"
          onStepClick={(step: number): void => {
            if (step >= floor && step < active) setActive(step);
          }}
        >
          {lead.map((s) => (
            <Stepper.Step key={s.label} label={s.label}>
              {s.render(next)}
            </Stepper.Step>
          ))}
          <Stepper.Step label={t('welcome.steps.you')}>
            <YouStep onDone={next} onBack={shared > floor ? back : undefined} />
          </Stepper.Step>
          <Stepper.Step label={t('welcome.steps.sharing')}>
            <SharingStep onDone={next} onBack={back} />
          </Stepper.Step>
          <Stepper.Step label={t('welcome.steps.calendars')}>
            <CalendarsStep onDone={next} onBack={back} />
          </Stepper.Step>
          <Stepper.Completed>
            <DoneStep onBack={back} />
          </Stepper.Completed>
        </Stepper>
      </Stack>
    </Container>
  );
}
