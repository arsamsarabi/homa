import { expect, test } from 'bun:test';
import { MantineProvider } from '@mantine/core';
import { fireEvent, render, screen } from '@testing-library/react';
import { OpenInMaps } from './OpenInMaps';
import '@/lib/i18n';
import { theme } from '@/styles';

test('Open in maps lists Apple Maps, Google Maps and OpenStreetMap', () => {
  render(
    <MantineProvider theme={theme} env="test">
      <OpenInMaps lat={51.5} lng={-0.12} name="The library" />
    </MantineProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Open in maps' }));
  expect(screen.getByRole('menuitem', { name: 'Apple Maps' }).getAttribute('href')).toContain('maps.apple.com');
  expect(screen.getByRole('menuitem', { name: 'Google Maps' }).getAttribute('href')).toContain('google.com/maps');
  expect(screen.getByRole('menuitem', { name: 'OpenStreetMap' }).getAttribute('href')).toContain('openstreetmap.org');
});
