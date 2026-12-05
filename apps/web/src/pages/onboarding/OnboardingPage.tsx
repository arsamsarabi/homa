import type { JSX } from 'react';
import { useTranslation } from 'react-i18next';
import { useSession } from '@/hooks/session';
import { WelcomeFlow } from '@/pages/welcome';

/** A new account's first visit: the welcome steps (the admin gets them at the end of setup). */
export function OnboardingPage(): JSX.Element {
  const { t } = useTranslation();
  const { data: session } = useSession();
  return <WelcomeFlow title={t('onboarding.title', { name: session?.user.name })} intro={t('onboarding.intro')} />;
}
