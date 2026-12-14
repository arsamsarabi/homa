import { Paper } from '@mantine/core';
import type { JSX, ReactNode } from 'react';

/** One titled Settings section: border and padding, same as the calendar cards. */
export function SettingsPaper({ children }: { children: ReactNode }): JSX.Element {
  return (
    <Paper withBorder p="md" radius="md">
      {children}
    </Paper>
  );
}
