import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { cleanup, screen } from '@testing-library/react';
import { ownCalendar } from '@/testing/calendars';
import { type FakeApi, json, renderApp, signedIn } from '@/testing/renderApp';

const calendars = [ownCalendar({ id: 'c1', name: 'Personal' })];

const api: FakeApi = (url, req) => {
  if (url.pathname === '/api/calendars') return json(calendars);
  if (url.pathname === '/api/occurrences') return json([]);
  return signedIn(url, req);
};

const css = readFileSync(new URL('./TimeGrid.module.css', import.meta.url), 'utf8');

const nowRule = (selector: string): string => {
  const match = css.match(new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`));
  expect(match?.[1]).toBeDefined();
  return match?.[1] ?? '';
};

const linesIn = (root: ParentNode): HTMLElement[] => [...root.querySelectorAll<HTMLElement>('[data-now]')];

const dayColumns = (region: HTMLElement): HTMLElement[] => {
  const line = linesIn(region)[0];
  const cols = line?.parentElement?.parentElement;
  expect(cols).toBeTruthy();
  return [...(cols?.children ?? [])] as HTMLElement[];
};

const timeGutter = (region: HTMLElement): HTMLElement => {
  const gutter = dayColumns(region)[0]?.parentElement?.previousElementSibling;
  expect(gutter).toBeTruthy();
  expect(gutter?.getAttribute('aria-hidden')).toBe('true');
  return gutter as HTMLElement;
};

describe('time grid now line', () => {
  test('week view draws the now line in every day column and keeps the hour gutter clear', async () => {
    renderApp('/?view=week', api);
    const week = await screen.findByRole('region', { name: /^Week$/ });
    const cols = dayColumns(week);
    expect(cols.length).toBeGreaterThan(1);
    expect(linesIn(week)).toHaveLength(cols.length);
    for (const col of cols) expect(linesIn(col)).toHaveLength(1);
    expect(linesIn(timeGutter(week))).toHaveLength(0);

    const heads = [...week.querySelectorAll<HTMLElement>('button')];
    expect(heads).toHaveLength(cols.length);
    const todayIndex = heads.findIndex((head) => head.getAttribute('aria-current') === 'date');
    expect(todayIndex).toBeGreaterThanOrEqual(0);
    for (const [i, col] of cols.entries()) {
      const line = linesIn(col)[0];
      expect(line).toBeDefined();
      if (i === todayIndex) expect(line?.hasAttribute('data-today')).toBe(true);
      else expect(line?.hasAttribute('data-today')).toBe(false);
    }
  });

  test('today is 3px and other days are 1px, in the same almond color', () => {
    const other = nowRule('.now');
    const today = nowRule('.now[data-today]');
    expect(other).toMatch(/height:\s*1px/);
    expect(today).toMatch(/height:\s*3px/);
    expect(other).toMatch(/background:\s*var\(--mantine-color-almond-5\)/);
    expect(today).not.toMatch(/background:/);
    expect(other).toMatch(/pointer-events:\s*none/);
    expect(other).toMatch(/inset-inline:\s*0/);
    expect(other).toMatch(/transform:\s*translateY\(-50%\)/);
    expect(today).not.toMatch(/transform:/);
  });

  test('day view shows a 3px line on today and none on another day', async () => {
    renderApp('/?view=day', api);
    const today = await screen.findByRole('region', { name: /^Day$/ });
    const todayLines = linesIn(today);
    expect(todayLines).toHaveLength(1);
    expect(todayLines[0]?.hasAttribute('data-today')).toBe(true);
    expect(linesIn(timeGutter(today))).toHaveLength(0);

    cleanup();
    renderApp('/?view=day&date=2026-11-19', api);
    const other = await screen.findByRole('region', { name: /^Day$/ });
    expect(linesIn(other)).toHaveLength(0);
  });

  test('work week draws the line across its visible days when today is one of them', async () => {
    renderApp('/?view=workWeek', api);
    const workWeek = await screen.findByRole('region', { name: /^Work week$/ });
    const heads = [...workWeek.querySelectorAll<HTMLElement>('button')];
    expect(heads.length).toBeGreaterThan(1);
    const todayShown = heads.some((head) => head.getAttribute('aria-current') === 'date');
    if (todayShown) {
      const cols = dayColumns(workWeek);
      expect(cols).toHaveLength(heads.length);
      expect(linesIn(workWeek)).toHaveLength(cols.length);
      expect(linesIn(timeGutter(workWeek))).toHaveLength(0);
    } else {
      expect(linesIn(workWeek)).toHaveLength(0);
    }
  });

  test('month, year and agenda have no now line', async () => {
    renderApp('/?view=month', api);
    const month = await screen.findByRole('region', { name: /^Month$/ });
    expect(linesIn(month)).toHaveLength(0);

    cleanup();
    renderApp('/?view=year', api);
    const year = await screen.findByRole('region', { name: /^Year$/ });
    expect(linesIn(year)).toHaveLength(0);

    cleanup();
    renderApp('/?view=agenda', api);
    expect(await screen.findByText('Nothing in the next 30 days.')).toBeTruthy();
    expect(linesIn(document.body)).toHaveLength(0);
  });
});
