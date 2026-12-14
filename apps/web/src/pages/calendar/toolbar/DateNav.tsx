import { ActionIcon, Group, Popover, Stack, Text, Tooltip, UnstyledButton } from '@mantine/core';
import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react';
import type { JSX, ReactNode } from 'react';
import classes from './DateNav.module.css';

export type DateNavProps = {
  title: string;
  secondaryTitle?: string;
  previousLabel: string;
  nextLabel: string;
  onPrevious: () => void;
  onNext: () => void;
  /** Key caps for previous and next, shown as tooltips when shortcut hints are on. */
  previousKey?: string;
  nextKey?: string;
  /** Whether the date-jump popover is open. */
  titleOpened?: boolean;
  onTitleOpenChange?: (opened: boolean) => void;
  picker?: ReactNode;
};

/** Toolbar date control: previous, title (+ optional secondary calendar), next. */
export function DateNav({
  title,
  secondaryTitle,
  previousLabel,
  nextLabel,
  onPrevious,
  onNext,
  previousKey,
  nextKey,
  titleOpened = false,
  onTitleOpenChange,
  picker,
}: DateNavProps): JSX.Element {
  const titles = (
    <Stack gap={0} className={classes.titles} align="center">
      <Text fw={600} size="sm" lh={1.2} aria-live="polite" className={classes.title}>
        {title}
      </Text>
      {secondaryTitle ? (
        <Text size="xs" c="dimmed" lh={1.2} className={classes.secondary}>
          {secondaryTitle}
        </Text>
      ) : null}
    </Stack>
  );

  const titleControl = picker ? (
    <Popover
      opened={titleOpened}
      onChange={onTitleOpenChange}
      position="bottom"
      shadow="md"
      trapFocus
      returnFocus
      closeOnEscape
    >
      <Popover.Target>
        <UnstyledButton
          className={classes.titleBtn}
          aria-expanded={titleOpened}
          aria-haspopup="dialog"
          onClick={(): void => onTitleOpenChange?.(!titleOpened)}
        >
          {titles}
        </UnstyledButton>
      </Popover.Target>
      <Popover.Dropdown aria-label={title} role="dialog">
        {picker}
      </Popover.Dropdown>
    </Popover>
  ) : (
    <UnstyledButton className={classes.titleBtn}>{titles}</UnstyledButton>
  );

  return (
    <Group gap={0} className={classes.root} wrap="nowrap">
      <Tooltip label={`${previousLabel} (${previousKey})`} disabled={!previousKey}>
        <ActionIcon
          variant="subtle"
          size="lg"
          className={classes.chevronBtn}
          onClick={onPrevious}
          aria-label={previousLabel}
        >
          <IconChevronLeft size={18} className={classes.chevron} aria-hidden />
        </ActionIcon>
      </Tooltip>
      {titleControl}
      <Tooltip label={`${nextLabel} (${nextKey})`} disabled={!nextKey}>
        <ActionIcon variant="subtle" size="lg" className={classes.chevronBtn} onClick={onNext} aria-label={nextLabel}>
          <IconChevronRight size={18} className={classes.chevron} aria-hidden />
        </ActionIcon>
      </Tooltip>
    </Group>
  );
}
