import { Alert, Button, Container, Group, Stack, Tabs, Title } from '@mantine/core';
import { IconAlertTriangle } from '@tabler/icons-react';
import { useLocation, useNavigate, useSearch } from '@tanstack/react-router';
import { type JSX, useLayoutEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { PageBreadcrumbs, PageTabs, SettingsFields } from '@/components';
import { useBilling } from '@/hooks/billing';
import { useSettingsDraft } from '@/hooks/settings';
import { AppearanceSection } from '@/pages/settings/appearance';
import { CalendarsTab } from '@/pages/settings/calendars';
import { CalendarAppsSection, DeveloperSection } from '@/pages/settings/developer';
import { ImportExportSection, TodoistImportSection } from '@/pages/settings/import-export';
import { ChannelsSection, NotificationsSection } from '@/pages/settings/notifications';
import { PlanningFields } from '@/pages/settings/PlanningFields';
import { PeopleSection } from '@/pages/settings/people';
import { PlanSection } from '@/pages/settings/plan';
import { SettingsPaper } from '@/pages/settings/SettingsPaper';
import { DeleteAccountSection, SecuritySection } from '@/pages/settings/security';
import { SharingTab } from '@/pages/settings/sharing';
import { UsernameSection } from '@/pages/settings/username';
import { SETTINGS_TABS, type SettingsTab } from '@/schemas';
import { browserTimeZone } from '@/services/zones';
import { useAnnouncer } from '@/stores';

/** Your settings, in tabs kept in the URL (`?tab=`). Language stays in the header; appearance is on General. */
export function SettingsPage(): JSX.Element {
  const { t } = useTranslation();
  const draft = useSettingsDraft();
  const announce = useAnnouncer((s) => s.announce);
  const search = useSearch({ from: '/_app/settings' });
  const navigate = useNavigate();
  const { hash } = useLocation();
  // A Google or Microsoft callback lands on Calendars, where its picker opens.
  const fromCallback = Boolean(search.google || search.googleError || search.microsoft || search.microsoftError);
  const asked: SettingsTab = search.tab ?? (search.billing ? 'plan' : fromCallback ? 'calendars' : 'general');
  // No tab on an instance without paid plans.
  const paid = useBilling().data?.enabled;
  const tab: SettingsTab = asked === 'plan' && paid === false ? 'general' : asked;
  const tabs = SETTINGS_TABS.filter((x) => x !== 'plan' || paid);
  const pick = (next: SettingsTab): void => void navigate({ to: '/settings', search: { tab: next }, replace: true });
  useLayoutEffect(() => {
    if (tab !== 'general') return;
    const id = hash.replace(/^#/, '');
    if (id !== 'appearance') return;
    document.getElementById('appearance')?.scrollIntoView({ block: 'start' });
  }, [tab, hash]);
  const save = (): void => {
    draft
      .save()
      .then(() => announce(t('settings.saved')))
      .catch(() => undefined); // the error shows in the form through draft.error
  };
  return (
    <Container size="lg" py="xl">
      <Stack>
        <PageBreadcrumbs
          trail={[{ label: t('settings.title'), href: '/settings' }, { label: t(`settings.tabs.${tab}`) }]}
        />
        <Title order={1}>{t('settings.title')}</Title>
        <PageTabs tabs={tabs} value={tab} onChange={pick} label={(x: SettingsTab): string => t(`settings.tabs.${x}`)}>
          <Tabs.Panel value="general">
            <Stack>
              {draft.error && (
                <Alert color="red" role="alert" icon={<IconAlertTriangle size={18} aria-hidden />}>
                  {t('settings.saveFailed', { message: draft.error })}
                </Alert>
              )}
              <SettingsPaper>
                <AppearanceSection />
              </SettingsPaper>
              <SettingsPaper>
                <SettingsFields value={draft.value} browserTz={browserTimeZone()} onChange={draft.change} />
              </SettingsPaper>
              <SettingsPaper>
                <PlanningFields value={draft.value} onChange={draft.change} />
              </SettingsPaper>
              <Group>
                <Button
                  onClick={save}
                  loading={draft.busy}
                  disabled={draft.busy || draft.value.planningHours.from >= draft.value.planningHours.to}
                >
                  {t('settings.save')}
                </Button>
              </Group>
              <SettingsPaper>
                <UsernameSection />
              </SettingsPaper>
            </Stack>
          </Tabs.Panel>
          <Tabs.Panel value="calendars">
            <Stack gap="xl">
              <SettingsPaper>
                <CalendarsTab />
              </SettingsPaper>
            </Stack>
          </Tabs.Panel>
          <Tabs.Panel value="notifications">
            <Stack gap="xl">
              <SettingsPaper>
                <NotificationsSection />
              </SettingsPaper>
              <SettingsPaper>
                <ChannelsSection />
              </SettingsPaper>
            </Stack>
          </Tabs.Panel>
          <Tabs.Panel value="people">
            <Stack gap="xl">
              <SettingsPaper>
                <PeopleSection />
              </SettingsPaper>
            </Stack>
          </Tabs.Panel>
          <Tabs.Panel value="sharing">
            <Stack gap="xl">
              <SettingsPaper>
                <SharingTab />
              </SettingsPaper>
            </Stack>
          </Tabs.Panel>
          <Tabs.Panel value="security">
            <Stack gap="xl">
              <SettingsPaper>
                <SecuritySection />
              </SettingsPaper>
              <SettingsPaper>
                <DeleteAccountSection />
              </SettingsPaper>
            </Stack>
          </Tabs.Panel>
          <Tabs.Panel value="developer">
            <Stack gap="xl">
              <SettingsPaper>
                <DeveloperSection />
              </SettingsPaper>
              <SettingsPaper>
                <CalendarAppsSection />
              </SettingsPaper>
            </Stack>
          </Tabs.Panel>
          <Tabs.Panel value="plan">
            <Stack gap="xl">
              <SettingsPaper>
                <PlanSection justPaid={search.billing === 'done'} />
              </SettingsPaper>
            </Stack>
          </Tabs.Panel>
          <Tabs.Panel value="data">
            <Stack gap="xl">
              <SettingsPaper>
                <ImportExportSection />
              </SettingsPaper>
              <SettingsPaper>
                <TodoistImportSection />
              </SettingsPaper>
            </Stack>
          </Tabs.Panel>
        </PageTabs>
      </Stack>
    </Container>
  );
}
