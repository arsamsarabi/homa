import { afterEach, describe, expect, test } from 'bun:test';
import { MantineProvider, TextInput } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { type JSX, useState } from 'react';
import { i18n } from '@/lib/i18n';
import { secondCalendar } from '@/services/second-calendar';
import { SecondCalendarPicker } from './SecondCalendarPicker';

const jalali = secondCalendar('jalali', 'interface', 'en', i18n.getFixedT('en'));

function Field({ type, start }: { type: string; start: string }): JSX.Element {
  const [value, setValue] = useState(start);
  if (!jalali?.month || !jalali.day) throw new Error('no Jalali month');
  return (
    <TextInput
      type={type}
      label="When"
      value={value}
      onChange={(e): void => setValue(e.currentTarget.value)}
      leftSection={<SecondCalendarPicker month={jalali.month} day={jalali.day} />}
      leftSectionPointerEvents="all"
    />
  );
}

const show = (type: string, start: string): HTMLInputElement => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } });
  render(
    <MantineProvider>
      <QueryClientProvider client={client}>
        <Field type={type} start={start} />
      </QueryClientProvider>
    </MantineProvider>,
  );
  return screen.getByLabelText('When') as HTMLInputElement;
};

describe('SecondCalendarPicker', () => {
  afterEach(cleanup);

  test('opens on the field’s Jalali month and writes the picked day back', async () => {
    const input = show('date', '2026-12-05');
    fireEvent.click(screen.getByRole('button', { name: 'Pick the date in your second calendar' }));
    expect(await screen.findByText(/Azar 1405/)).toBeTruthy();
    const picked = await screen.findByRole('button', { name: /^14 Azar,/ });
    expect(picked.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: /^20 Azar,/ }));
    await waitFor(() => expect(input.value).toBe('2026-12-11'));
  });

  test('keeps the time of a date-time field, and moves between months', async () => {
    const input = show('datetime-local', '2026-12-05T14:30');
    fireEvent.click(screen.getByRole('button', { name: 'Pick the date in your second calendar' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Next month' }));
    expect(await screen.findByText(/Dey 1405/)).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: /^1 Dey,/ }));
    await waitFor(() => expect(input.value).toBe('2026-12-22T14:30'));
  });
});
