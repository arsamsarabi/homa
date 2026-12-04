import { describe, expect, test } from 'bun:test';
import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { json, signedInWith } from '@/testing/renderApp';
import { CalendarSharingSection } from './CalendarSharingSection';

const base = signedInWith({ homeTz: 'UTC', secondaryCalendar: 'none' });

describe('calendar sharing note', () => {
  test('says a calendar grant overrides the person level', async () => {
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const req = new Request(input instanceof URL ? input.href : input, init);
      const url = new URL(req.url, 'http://localhost:3000');
      if (url.pathname === '/api/people') return json([{ id: 'u2', name: 'Bob', email: 'bob@example.com' }]);
      if (url.pathname === '/api/person-grants')
        return json([{ person: { id: 'u2', name: 'Bob' }, level: 'freebusy' }]);
      if (url.pathname === '/api/calendars/c1/grants')
        return json({ defaultAccess: null, grants: [{ userId: 'u2', level: 'read' }] });
      return base(url, req);
    }) as typeof fetch;
    render(
      <MantineProvider>
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <CalendarSharingSection calendarId="c1" />
        </QueryClientProvider>
      </MantineProvider>,
    );
    expect(await screen.findByText("Overrides Bob's level for all your calendars (Free/busy)")).toBeTruthy();
  });
});
