// The command palette's actions: calendar navigation, task lists, settings, appearance, language and sign out.
import type { SpotlightActionGroupData } from '@mantine/spotlight';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { type Language, languages } from '@/lib/i18n';
import { type PalettePreference, VIEWS } from '@/schemas';
import { PALETTES } from '@/services/palettes';

export type AppCommandHandlers = {
  onAppearance: () => void;
  onPalette: (palette: PalettePreference) => void;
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
        { id: 'settings', label: t('nav.settings'), onClick: (): void => void navigate({ to: '/settings' }) },
        { id: 'shortcuts', label: t('nav.shortcuts'), onClick: h.onShowShortcuts },
        { id: 'appearance', label: t('palette.appearance'), onClick: h.onAppearance },
        {
          id: 'palette.system',
          label: t('palette.paletteChoice', { name: t('settings.appearance.system') }),
          onClick: (): void => h.onPalette('system'),
        },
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
