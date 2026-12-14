import { Stack } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import type { JSX } from 'react';
import { CalendarContent } from '@/pages/calendar/content';
import { EventEditor } from '@/pages/calendar/event-editor';
import { CalendarPageProvider, useCalendarPageModel } from '@/pages/calendar/model';
import { QuickAdd } from '@/pages/calendar/quick-add';
import { RunDeleteModal, ScopeModal } from '@/pages/calendar/scope-modal';
import { CalendarToolbar } from '@/pages/calendar/toolbar';
import classes from './CalendarPage.module.css';

/** The calendar: toolbar, quick add, the current view, the event editor and the scope question. */
export function CalendarPage(): JSX.Element {
  return (
    <CalendarPageProvider>
      <CalendarPageBody />
      <EventEditor />
      <ScopeModal />
      <RunDeleteModal />
    </CalendarPageProvider>
  );
}

function CalendarPageBody(): JSX.Element {
  const { view } = useCalendarPageModel();
  const phone = useMediaQuery('(max-width: 48em)', false);
  const fill = view === 'day' || view === 'week' || view === 'workWeek' || view === 'month';
  return (
    <Stack gap={phone ? 'xs' : 'md'} className={fill ? classes.fill : undefined}>
      <CalendarToolbar />
      {!phone && <QuickAdd />}
      <div className={fill ? classes.content : undefined}>
        <CalendarContent />
      </div>
    </Stack>
  );
}
