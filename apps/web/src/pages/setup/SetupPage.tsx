import type { JSX } from 'react';
import { useTranslation } from 'react-i18next';
import { useSession } from '@/hooks/session';
import { WelcomeFlow } from '@/pages/welcome';
import { AdminAccountStep } from './AdminAccountStep';
import { InstanceStep } from './InstanceStep';

/**
 * The first visit to a new instance: create the admin account and review the instance's settings,
 * then the welcome every account gets. An admin who reloads midway resumes after step one.
 */
export function SetupPage(): JSX.Element {
  const { t } = useTranslation();
  const { data: session } = useSession();
  return (
    <WelcomeFlow
      title={t('setup.title')}
      intro={t('setup.intro')}
      lead={[
        {
          label: t('setup.steps.account'),
          render: (next: () => void): JSX.Element => <AdminAccountStep onDone={next} />,
        },
        { label: t('setup.steps.instance'), render: (next: () => void): JSX.Element => <InstanceStep onDone={next} /> },
      ]}
      initial={session ? 1 : 0}
      // The admin account exists after step one, so going back stops at the instance step.
      floor={1}
    />
  );
}
