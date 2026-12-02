import { describe, expect, mock, test } from 'bun:test';
import type { Level, PaintDef } from '@homa/core/polls';
import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import '@/lib/i18n';
import { theme } from '@/styles';
import { PaintGrid, type PaintLevel } from './PaintGrid';

const trip: PaintDef = {
  mode: 'trip',
  from: '2031-08-01',
  to: '2031-08-10',
  tz: 'Europe/London',
  minNights: 2,
  maxNights: 4,
  startDays: null,
  weekend: false,
};
const window = (to: string): PaintDef => ({
  mode: 'window',
  from: '2031-08-01',
  to,
  tz: 'Europe/London',
  dayFrom: 18 * 60,
  dayTo: 21 * 60,
  durationMinutes: 60,
});
// Midnight 1 Aug 2031 in London (BST), and one day.
const AUG1 = Date.UTC(2031, 6, 31, 23);
const DAY = 86_400_000;

type Shown = { onChange: ReturnType<typeof mock>; onLevel: ReturnType<typeof mock> };
const show = (
  def: PaintDef,
  { level = 'free', busy }: { level?: PaintLevel; busy?: ReadonlySet<number> } = {},
): Shown => {
  const onChange = mock((_: Map<number, Level>) => {});
  const onLevel = mock((_: PaintLevel) => {});
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } });
  render(
    <MantineProvider theme={theme}>
      <QueryClientProvider client={client}>
        <PaintGrid def={def} value={new Map()} level={level} onChange={onChange} onLevel={onLevel} busy={busy} />
      </QueryClientProvider>
    </MantineProvider>,
  );
  return { onChange, onLevel };
};
const cell = (name: string): HTMLElement => screen.getByRole('gridcell', { name });

describe('PaintGrid', () => {
  test('a trip shows one cell per day, labelled with the date and level', () => {
    show(trip);
    expect(screen.getAllByRole('grid')).toHaveLength(1);
    expect(screen.getAllByRole('gridcell')).toHaveLength(10);
    expect(cell('Fri 1 Aug: not set')).toBeTruthy();
    expect(cell('Sun 10 Aug: not set')).toBeTruthy();
  });

  test('a click paints the chosen level', () => {
    const { onChange } = show(trip, { level: 'cannot' });
    fireEvent.click(cell('Sat 2 Aug: not set'));
    expect(onChange).toHaveBeenCalledWith(new Map([[AUG1 + DAY, 'cannot']]));
  });

  test('a drag paints the run in one change', () => {
    const { onChange } = show(trip);
    const end = cell('Sun 3 Aug: not set');
    fireEvent.pointerDown(cell('Fri 1 Aug: not set'));
    fireEvent.pointerEnter(end);
    expect(cell('Sat 2 Aug: free')).toBeTruthy();
    fireEvent.pointerUp(end);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(
      new Map<number, Level>([
        [AUG1, 'free'],
        [AUG1 + DAY, 'free'],
        [AUG1 + 2 * DAY, 'free'],
      ]),
    );
  });

  test('arrows move, Space paints, and the number keys pick the level', () => {
    const { onChange, onLevel } = show(trip, { level: 'maybe' });
    const first = cell('Fri 1 Aug: not set');
    expect(first.tabIndex).toBe(0);
    expect(cell('Sat 2 Aug: not set').tabIndex).toBe(-1);
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(cell('Sat 2 Aug: not set'));
    fireEvent.keyDown(document.activeElement as Element, { key: ' ' });
    expect(onChange).toHaveBeenCalledWith(new Map([[AUG1 + DAY, 'maybe']]));
    for (const key of ['2', '3', '0', '1']) fireEvent.keyDown(document.activeElement as Element, { key });
    expect(onLevel.mock.calls.map((c) => c[0])).toEqual(['maybe', 'cannot', 'clear', 'free']);
  });

  test('a window shows half hours by day, and pages by week when it is longer', () => {
    show(window('2031-08-02'));
    expect(screen.getAllByRole('gridcell')).toHaveLength(12);
    expect(screen.getAllByRole('row')).toHaveLength(7);
    expect(cell('Sat 2 Aug 20:30: not set')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Next week' })).toBeNull();
  });

  test('a long window moves a week at a time', () => {
    show(window('2031-08-10'));
    expect(screen.getAllByRole('gridcell')).toHaveLength(42);
    fireEvent.click(screen.getByRole('button', { name: 'Next week' }));
    expect(screen.getAllByRole('gridcell')).toHaveLength(18);
    expect(cell('Fri 8 Aug 18:00: not set')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Previous week' }));
    expect(cell('Fri 1 Aug 18:00: not set')).toBeTruthy();
  });

  test('a cell busy in your calendar says so', () => {
    show(trip, { busy: new Set([AUG1 + DAY]) });
    expect(
      screen.getByRole('gridcell', { name: 'Sat 2 Aug: not set', description: 'Busy in your calendar' }),
    ).toBeTruthy();
    expect(screen.getByRole('gridcell', { name: 'Fri 1 Aug: not set', description: '' })).toBeTruthy();
  });

  test('busy cells are explained by a visible legend', () => {
    show(trip, { busy: new Set([AUG1 + DAY]) });
    expect(screen.getByText('Dotted: busy in your calendar')).toBeTruthy();
  });

  test('no legend when nothing is busy', () => {
    show(trip);
    expect(screen.queryByText('Dotted: busy in your calendar')).toBeNull();
  });

  test('arrow down steps over the hours a spring-forward day skips', () => {
    // London clocks jump 01:00 to 02:00 on Sun 30 Mar 2031, so that day has no 01:00 or 01:30.
    show({
      mode: 'window',
      from: '2031-03-29',
      to: '2031-03-31',
      tz: 'Europe/London',
      dayFrom: 0,
      dayTo: 3 * 60,
      durationMinutes: 60,
    });
    const half = cell('Sun 30 Mar 00:30: not set');
    half.focus();
    fireEvent.keyDown(half, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(cell('Sun 30 Mar 02:00: not set'));
    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(half);
  });
});
