import { describe, expect, test } from 'bun:test';
import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { LocationField } from './LocationField';
import '@/lib/i18n';
import { theme } from '@/styles';
import { json } from '@/testing/renderApp';

const wrap = (ui: React.ReactElement): ReturnType<typeof render> => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MantineProvider theme={theme} env="test">
      <QueryClientProvider client={client}>{ui}</QueryClientProvider>
    </MantineProvider>,
  );
};

describe('location field', () => {
  test('picking a suggestion stores the name and coordinates', async () => {
    const seen: { location: string; lat: number | null; lng: number | null }[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const href = input instanceof Request ? input.url : String(input);
      const url = new URL(href, 'http://localhost:3000');
      if (url.pathname === '/api/places/search')
        return json({
          results: [{ id: '1', name: 'The library', label: 'The library, London', lat: 51.5, lng: -0.12 }],
        });
      if (url.pathname === '/api/places/geocode') return json({ error: 'Not found' }, 404);
      if (url.pathname === '/api/maps/style') return json({ version: 8, sources: {}, layers: [] });
      return json({ error: 'unexpected' }, 404);
    }) as typeof fetch;
    wrap(
      <LocationField
        value={{ location: 'libr', lat: null, lng: null }}
        onChange={(v): void => {
          seen.push(v);
        }}
      />,
    );
    fireEvent.click(screen.getByRole('combobox', { name: 'Location' }));
    fireEvent.click(await screen.findByRole('option', { name: 'The library, London', hidden: true }));
    await waitFor(() => expect(seen.at(-1)).toEqual({ location: 'The library', lat: 51.5, lng: -0.12 }));
  });

  test('a failed search shows retry', async () => {
    let n = 0;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const href = input instanceof Request ? input.url : String(input);
      const url = new URL(href, 'http://localhost:3000');
      if (url.pathname === '/api/places/search') {
        n += 1;
        if (n === 1) return json({ error: 'down' }, 503);
        return json({ results: [] });
      }
      if (url.pathname === '/api/places/geocode') return json({ error: 'Not found' }, 404);
      return json({ error: 'unexpected' }, 404);
    }) as typeof fetch;
    wrap(<LocationField value={{ location: 'libr', lat: null, lng: null }} onChange={(): void => undefined} />);
    expect(await screen.findByText("Couldn't search for places.")).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByText("Couldn't search for places.")).toBeNull());
  });
});
