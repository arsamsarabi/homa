import { AppShell } from '@mantine/core';
import { useDisclosure, useHotkeys } from '@mantine/hooks';
import { spotlight } from '@mantine/spotlight';
import { Outlet, useNavigate } from '@tanstack/react-router';
import { type JSX, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppHeader, CommandPalette, LiveRegion, ShortcutsHelp } from '@/components';
import { SEARCH_ACTION_PREFIX, useAppCommands, useSearchCommands } from '@/hooks/commands';
import { useSession, useSignOut } from '@/hooks/session';
import { useUpdateSettings } from '@/hooks/settings';
import { type Language, setLanguage } from '@/lib/i18n';
import { PlanWizard } from '@/pages/plan';
import type { PalettePreference } from '@/schemas';
import { useAnnouncer, usePlanWizard } from '@/stores';
import { HeaderBell } from './HeaderBell';

/** The signed-in shell: header, the page, the command palette, shortcut help and the live region. */
export function AppLayout(): JSX.Element {
  const { i18n } = useTranslation();
  const { data: session } = useSession();
  const signOut = useSignOut();
  const navigate = useNavigate();
  const update = useUpdateSettings();
  const message = useAnnouncer((s) => s.message);
  const id = useAnnouncer((s) => s.id);
  const toast = useAnnouncer((s) => s.toast);
  const kind = useAnnouncer((s) => s.kind);
  const openPlan = usePlanWizard((s) => s.open);
  const [helpOpen, help] = useDisclosure(false);
  useHotkeys([['shift+slash', help.open, { usePhysicalKeys: true }]]);

  const onSignOut = (): void => void signOut().catch((err: unknown) => console.error('sign out failed', err));
  const [query, setQuery] = useState('');
  const found = useSearchCommands(query);
  const commands = useAppCommands({
    onAppearance: (): void => {
      void navigate({ to: '/settings', search: { tab: 'general' }, hash: 'appearance' });
    },
    onPalette: (palette: PalettePreference): void => {
      update.mutate({ palette });
    },
    onLanguage: setLanguage,
    onShowShortcuts: help.open,
    onPlan: openPlan,
    onSignOut,
  });

  return (
    <AppShell header={{ height: 60 }} padding="md">
      <AppShell.Header>
        <AppHeader
          userName={session?.user.name ?? ''}
          userEmail={session?.user.email}
          isAdmin={session?.user.role === 'admin'}
          language={i18n.language as Language}
          onLanguage={setLanguage}
          onOpenPalette={spotlight.open}
          onShowShortcuts={help.open}
          onPlan={openPlan}
          onSignOut={onSignOut}
          bell={<HeaderBell />}
        />
      </AppShell.Header>
      <AppShell.Main>
        <Outlet />
      </AppShell.Main>
      <CommandPalette
        actions={[...commands, ...found]}
        query={query}
        onQueryChange={setQuery}
        keepPrefix={SEARCH_ACTION_PREFIX}
      />
      <ShortcutsHelp opened={helpOpen} onClose={help.close} />
      <PlanWizard />
      <LiveRegion message={message} id={id} toast={toast} kind={kind} />
    </AppShell>
  );
}
