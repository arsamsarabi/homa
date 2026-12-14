import { describe, expect, test } from 'bun:test';
import { fireEvent, screen } from '@testing-library/react';
import { renderApp, signedInWith } from '@/testing/renderApp';

const user = signedInWith({ homeTz: null, secondaryCalendar: 'none' });

describe('app header', () => {
  test('the header has no page icons; the account menu goes to each page', async () => {
    renderApp('/settings', user);
    fireEvent.click(await screen.findByRole('button', { name: 'Account menu' }));
    for (const [name, href] of [
      ['Tasks', '/tasks'],
      ['Routines', '/routines'],
      ['Polls', '/polls'],
      ['Booking', '/booking'],
    ] as const)
      expect((await screen.findByRole('menuitem', { name })).getAttribute('href')).toBe(href);
    expect(screen.queryByRole('link', { name: 'Tasks' })).toBeNull();
  });

  test('language is a switch in the menu; the theme toggle is gone', async () => {
    renderApp('/settings', user);
    fireEvent.click(await screen.findByRole('button', { name: 'Account menu' }));
    expect(screen.queryByRole('radiogroup', { name: 'Switch light or dark theme' })).toBeNull();
    expect(await screen.findByRole('radiogroup', { name: 'Language' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'فارسی' })).toBeTruthy();
  });
});
