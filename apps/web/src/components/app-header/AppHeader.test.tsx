import { describe, expect, test } from 'bun:test';
import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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
      ['Reminders', '/reminders'],
    ] as const)
      expect((await screen.findByRole('menuitem', { name })).getAttribute('href')).toBe(href);
    expect(screen.getByRole('menuitem', { name: 'Plan your tasks' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Tasks' })).toBeNull();
  });

  test('language is a searchable list in the menu; the theme toggle is gone', async () => {
    renderApp('/settings', user);
    fireEvent.click(await screen.findByRole('button', { name: 'Account menu' }));
    expect(screen.queryByRole('radiogroup', { name: 'Switch light or dark theme' })).toBeNull();
    const language = (await screen.findByRole('combobox', { name: 'Language' })) as HTMLInputElement;
    const typer = userEvent.setup();
    await typer.click(language);
    expect(await screen.findByRole('option', { name: 'فارسی', hidden: true })).toBeTruthy();
    await typer.clear(language);
    await typer.type(language, 'zzz');
    expect(await screen.findByText('No languages match that name.')).toBeTruthy();
  });
});
