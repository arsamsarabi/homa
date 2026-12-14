import { Container, Group, Stack, Text, Title } from '@mantine/core';
import type { JSX, ReactNode } from 'react';
import { PageBreadcrumbs } from '@/components/page-breadcrumbs';

export type PageShellProps = {
  /** Breadcrumb label for this page. */
  crumb: string;
  title: ReactNode;
  action?: ReactNode;
  hint?: string;
  children: ReactNode;
};

/** Shared frame for Tasks, Routines, Polls, Booking and Reminders: trail, title, action, then the page. */
export function PageShell({ crumb, title, action, hint, children }: PageShellProps): JSX.Element {
  return (
    <Container size="lg" py="xl">
      <Stack>
        <PageBreadcrumbs trail={[{ label: crumb }]} />
        <Group justify="space-between" align="flex-start" wrap="wrap">
          <Title order={1}>{title}</Title>
          {action}
        </Group>
        {hint && (
          <Text size="sm" c="dimmed">
            {hint}
          </Text>
        )}
        {children}
      </Stack>
    </Container>
  );
}
