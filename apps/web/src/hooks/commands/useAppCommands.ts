// The command palette's actions: calendar navigation, task lists, settings, appearance, language and sign out.
import type { SpotlightActionGroupData } from '@mantine/spotlight';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { type Language, languages } from '@/lib/i18n';
import { openCalendarDateJump, openCalendarNewEvent } from '@/pages/calendar/toolbar';
import { SETTINGS_TABS, VIEWS } from '@/schemas';
import { PALETTES, type PaletteId } from '@/services/palettes';

export type AppCommandHandlers = {
  onAppearance: () => void;
  onPalette: (palette: PaletteId) => void;
  onLanguage: (lng: Language) => void;
  onShowShortcuts: () => void;
  /** Opens the planning wizard. */
  onPlan: () => void;
  onSignOut: () => void;
};

export function useAppCommands(h: AppCommandHandlers): SpotlightActionGroupData[] {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const go = (search: { view?: (typeof VIEWS)[number] }): void => {
    void navigate({ to: '/', search });
  };
  return [
    {
      group: t('palette.calendar'),
      actions: [
        { id: 'today', label: t('calendar.today'), onClick: (): void => go({}) },
        {
          id: 'go-to-date',
          label: t('palette.goToDate'),
          onClick: (): void => {
            void navigate({ to: '/' });
            openCalendarDateJump();
          },
        },
        {
          id: 'new-event',
          label: t('calendar.newEvent'),
          onClick: (): void => {
            void navigate({ to: '/' });
            openCalendarNewEvent();
          },
        },
        ...VIEWS.map((v) => ({
          id: `view.${v}`,
          label: t('palette.showView', { view: t(`calendar.views.${v}`) }),
          onClick: (): void => go({ view: v }),
        })),
      ],
    },
    {
      group: t('palette.tasks'),
      actions: [
        ...(['inbox', 'today', 'upcoming'] as const).map((list) => ({
          id: `tasks.${list}`,
          label: `${t('nav.tasks')}: ${t(`tasks.${list}`)}`,
          onClick: (): void => void navigate({ to: '/tasks', search: { list } }),
        })),
        { id: 'plan', label: t('plan.title'), onClick: h.onPlan },
      ],
    },
    {
      group: t('palette.app'),
      actions: [
        { id: 'polls', label: t('nav.polls'), onClick: (): void => void navigate({ to: '/polls' }) },
        { id: 'routines', label: t('nav.routines'), onClick: (): void => void navigate({ to: '/routines' }) },
        { id: 'booking', label: t('nav.booking'), onClick: (): void => void navigate({ to: '/booking' }) },
        { id: 'reminders', label: t('nav.reminders'), onClick: (): void => void navigate({ to: '/reminders' }) },
        { id: 'settings', label: t('nav.settings'), onClick: (): void => void navigate({ to: '/settings' }) },
        ...SETTINGS_TABS.map((tab) => ({
          id: `settings.${tab}`,
          label: `${t('nav.settings')}: ${t(`settings.tabs.${tab}`)}`,
          onClick: (): void => void navigate({ to: '/settings', search: { tab } }),
        })),
        { id: 'shortcuts', label: t('nav.shortcuts'), onClick: h.onShowShortcuts },
        { id: 'appearance', label: t('palette.appearance'), onClick: h.onAppearance },
        ...PALETTES.map((p) => ({
          id: `palette.${p.id}`,
          label: t('palette.paletteChoice', {
            name: `${t(`settings.appearance.families.${p.family}`)} ${t(`settings.appearance.${p.scheme}`)}`,
          }),
          onClick: (): void => h.onPalette(p.id),
        })),
        ...(Object.keys(languages) as Language[]).map((lng) => ({
          id: `language.${lng}`,
          label: `${t('nav.language')}: ${languages[lng].label}`,
          onClick: (): void => h.onLanguage(lng),
        })),
        { id: 'sign-out', label: t('nav.signOut'), onClick: h.onSignOut },
      ],
    },
  ];
}
