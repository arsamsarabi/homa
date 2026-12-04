import {
  ActionIcon,
  Container,
  Group,
  Image,
  Menu,
  Stack,
  Title,
  useComputedColorScheme,
  useMantineColorScheme,
} from '@mantine/core';
import { IconLanguage, IconMoon, IconSun } from '@tabler/icons-react';
import type { JSX, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { LiveRegion } from '@/components';
import { type Language, languages, setLanguage } from '@/lib/i18n';
import { useAnnouncer } from '@/stores';

const LANGUAGES = Object.keys(languages) as Language[];

/** A guest's pages, outside the app: the Homa mark, the language and theme, and the live region. */
export function GuestLayout({ children }: { children: ReactNode }): JSX.Element {
  const { t, i18n } = useTranslation();
  const { toggleColorScheme } = useMantineColorScheme();
  const dark = useComputedColorScheme('light') === 'dark';
  const message = useAnnouncer((s) => s.message);
  const id = useAnnouncer((s) => s.id);
  const toast = useAnnouncer((s) => s.toast);
  const kind = useAnnouncer((s) => s.kind);
  return (
    <>
      <Group component="header" h={60} px="md" justify="space-between" wrap="nowrap">
        <Group gap="xs" wrap="nowrap">
          <Image src="/homa-capital-320.webp" alt="" h={32} w="auto" />
          <Title order={2} size="h3" component="span">
            {t('app.name')}
          </Title>
        </Group>
        <Group gap="xs" wrap="nowrap">
          <Menu position="bottom-end">
            <Menu.Target>
              <ActionIcon variant="subtle" size={44} aria-label={t('nav.language')}>
                <IconLanguage size={20} aria-hidden />
              </ActionIcon>
            </Menu.Target>
            <Menu.Dropdown>
              {LANGUAGES.map((lng) => (
                <Menu.Item
                  key={lng}
                  lang={lng}
                  onClick={(): void => setLanguage(lng)}
                  aria-current={lng === i18n.language || undefined}
                  fw={lng === i18n.language ? 700 : undefined}
                >
                  {languages[lng].label}
                </Menu.Item>
              ))}
            </Menu.Dropdown>
          </Menu>
          <ActionIcon
            variant="subtle"
            size={44}
            aria-label={t(dark ? 'nav.lightTheme' : 'nav.darkTheme')}
            onClick={toggleColorScheme}
          >
            {dark ? <IconSun size={20} aria-hidden /> : <IconMoon size={20} aria-hidden />}
          </ActionIcon>
        </Group>
      </Group>
      <Container component="main" size="sm" py="xl">
        <Stack>{children}</Stack>
      </Container>
      <LiveRegion message={message} id={id} toast={toast} kind={kind} />
    </>
  );
}
