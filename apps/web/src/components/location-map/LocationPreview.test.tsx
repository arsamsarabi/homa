import { describe, expect, test } from 'bun:test';
import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { LocationPreview } from './LocationPreview';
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

describe('location preview', () => {
  test('shows Open in maps only when coordinates are set', async () => {
    wrap(<LocationPreview location="The library" lat={51.5} lng={-0.12} />);
    expect(await screen.findByRole('button', { name: 'Open in maps' })).toBeTruthy();
  });

  test('geocodes text-only places and shows the map when a match is found', async () => {
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const href = input instanceof Request ? input.url : String(input);
      const url = new URL(href, 'http://localhost:3000');
      if (url.pathname === '/api/places/geocode')
        return json({ id: '1', name: 'The library', label: 'The library', lat: 51.5, lng: -0.12 });
      if (url.pathname === '/api/maps/style') return json({ version: 8, sources: {}, layers: [] });
      return json({ error: 'unexpected' }, 404);
    }) as typeof fetch;
    wrap(<LocationPreview location="The library" />);
    expect(await screen.findByRole('button', { name: 'Open in maps' })).toBeTruthy();
  });

  test('a failed geocode shows retry', async () => {
    let n = 0;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const href = input instanceof Request ? input.url : String(input);
      const url = new URL(href, 'http://localhost:3000');
      if (url.pathname === '/api/places/geocode') {
        n += 1;
        if (n === 1) return json({ error: 'down' }, 503);
        return json({ id: '1', name: 'The library', label: 'The library', lat: 51.5, lng: -0.12 });
      }
      if (url.pathname === '/api/maps/style') return json({ version: 8, sources: {}, layers: [] });
      return json({ error: 'unexpected' }, 404);
    }) as typeof fetch;
    wrap(<LocationPreview location="The library" />);
    expect(await screen.findByText("Couldn't look up this place.")).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Open in maps' })).toBeTruthy());
  });
});
