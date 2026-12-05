import { Avatar, Group, Image, Menu, SegmentedControl, Stack, Text, Title, UnstyledButton } from '@mantine/core';
import {
  IconCalendarPlus,
  IconCalendarQuestion,
  IconCalendarUser,
  IconChecklist,
  IconChevronDown,
  IconKeyboard,
  IconLogout,
  IconMoon,
  IconSearch,
  IconSettings,
  IconShieldCog,
  IconSun,
  IconTargetArrow,
} from '@tabler/icons-react';
import { Link } from '@tanstack/react-router';
import type { JSX, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { type Language, languages } from '@/lib/i18n';
import classes from './AppHeader.module.css';

export type AppHeaderProps = {
  userName: string;
  userEmail?: string;
  /** Admins also get a link to the instance's Admin page. */
  isAdmin?: boolean;
  dark: boolean;
  language: Language;
  onToggleColorScheme: () => void;
  onLanguage: (lng: Language) => void;
  onOpenPalette: () => void;
  onShowShortcuts: () => void;
  /** Opens the planning wizard. */
  onPlan: () => void;
  onSignOut: () => void;
  /** The notification bell, beside the account menu. */
  bell?: ReactNode;
};

const LANGUAGES = Object.keys(languages) as Language[];

/** Where the menu's "Go to" items lead. */
const PLACES = [
  { to: '/tasks', label: 'nav.tasks', icon: IconChecklist },
  { to: '/routines', label: 'nav.routines', icon: IconTargetArrow },
  { to: '/polls', label: 'nav.polls', icon: IconCalendarQuestion },
  { to: '/booking', label: 'nav.booking', icon: IconCalendarUser },
] as const;

const initials = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');

/** The app's top bar: the logo (home), the bell, and the account menu that holds everything else. */
export function AppHeader(props: AppHeaderProps): JSX.Element {
  const { t } = useTranslation();
  return (
    <Group h="100%" px="md" justify="space-between" wrap="nowrap">
      <UnstyledButton component={Link} to="/" className={classes.home} aria-label={t('nav.home')}>
        <Image src="/homa-capital-320.webp" alt="" h={32} w="auto" />
        <Title order={3} component="span">
          {t('app.name')}
        </Title>
      </UnstyledButton>
      <Group gap="xs" wrap="nowrap">
        {props.bell}
        <Menu position="bottom-end" width={288} radius="lg" shadow="lg" classNames={{ dropdown: classes.dropdown }}>
          <Menu.Target>
            <UnstyledButton className={classes.account} aria-label={t('nav.account')}>
              <Avatar size="sm" color="primary" name={props.userName}>
                {initials(props.userName)}
              </Avatar>
              <Text size="sm" fw={500} visibleFrom="xs">
                {props.userName}
              </Text>
              <IconChevronDown size={14} aria-hidden className={classes.chevron} />
            </UnstyledButton>
          </Menu.Target>
          <Menu.Dropdown>
            <Group gap="sm" wrap="nowrap" className={classes.who}>
              <Avatar size="md" color="primary" name={props.userName}>
                {initials(props.userName)}
              </Avatar>
              <Stack gap={0} miw={0}>
                <Text size="sm" fw={600} truncate>
                  {props.userName}
                </Text>
                {props.userEmail && (
                  <Text size="xs" c="dimmed" truncate dir="ltr" ta="start">
                    {props.userEmail}
                  </Text>
                )}
              </Stack>
            </Group>
            <Menu.Divider />
            <Menu.Label>{t('nav.goTo')}</Menu.Label>
            {PLACES.map(({ to, label, icon: Icon }) => (
              <Menu.Item
                key={to}
                component={Link}
                to={to}
                className={classes.place}
                leftSection={<Icon size={18} aria-hidden />}
              >
                {t(label)}
              </Menu.Item>
            ))}
            <Menu.Divider />
            <Menu.Item leftSection={<IconCalendarPlus size={18} aria-hidden />} onClick={props.onPlan}>
              {t('plan.title')}
            </Menu.Item>
            <Menu.Item
              leftSection={<IconSearch size={18} aria-hidden />}
              onClick={props.onOpenPalette}
              rightSection={
                <kbd className={classes.kbd} dir="ltr">
                  ⌘K
                </kbd>
              }
            >
              {t('nav.palette')}
            </Menu.Item>
            <Menu.Item leftSection={<IconSettings size={18} aria-hidden />} component={Link} to="/settings">
              {t('nav.settings')}
            </Menu.Item>
            {props.isAdmin && (
              <Menu.Item leftSection={<IconShieldCog size={18} aria-hidden />} component={Link} to="/admin">
                {t('nav.admin')}
              </Menu.Item>
            )}
            <Menu.Item
              leftSection={<IconKeyboard size={18} aria-hidden />}
              onClick={props.onShowShortcuts}
              rightSection={
                <kbd className={classes.kbd} dir="ltr">
                  ?
                </kbd>
              }
            >
              {t('nav.shortcuts')}
            </Menu.Item>
            <Menu.Divider />
            <Group gap="xs" wrap="nowrap" className={classes.prefs}>
              <SegmentedControl
                size="xs"
                radius="md"
                aria-label={t('nav.theme')}
                value={props.dark ? 'dark' : 'light'}
                onChange={(v: string): void => {
                  if ((v === 'dark') !== props.dark) props.onToggleColorScheme();
                }}
                data={[
                  { value: 'light', label: <IconSun size={16} aria-label={t('nav.lightTheme')} /> },
                  { value: 'dark', label: <IconMoon size={16} aria-label={t('nav.darkTheme')} /> },
                ]}
              />
              <SegmentedControl
                size="xs"
                radius="md"
                className={classes.language}
                aria-label={t('nav.language')}
                value={props.language}
                onChange={(v: string): void => props.onLanguage(v as Language)}
                data={LANGUAGES.map((lng) => ({ value: lng, label: <span lang={lng}>{languages[lng].label}</span> }))}
              />
            </Group>
            <Menu.Divider />
            <Menu.Item leftSection={<IconLogout size={18} aria-hidden />} onClick={props.onSignOut}>
              {t('nav.signOut')}
            </Menu.Item>
          </Menu.Dropdown>
        </Menu>
      </Group>
    </Group>
  );
}
