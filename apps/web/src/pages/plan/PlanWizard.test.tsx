import { describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { PlanCandidate, PlanPreview } from '@/schemas';
import { addDays, isoDate, today } from '@/services/dates';
import { json, renderApp, signedInWith } from '@/testing/renderApp';

const TZ = 'UTC';
const TOMORROW = isoDate(addDays(today(TZ), 1));
const at = (hhmm: string): string => `${TOMORROW}T${hhmm}:00.000Z`;
const ALL_DAY = { from: 0, to: 1440, days: 127 };
const FROM_ONE = { ...ALL_DAY, from: 60 };

const candidate = (id: string, title: string, extra: Partial<PlanCandidate> = {}): PlanCandidate => ({
  id,
  title,
  due: null,
  estimateMinutes: null,
  priority: 0,
  projectId: null,
  blocked: null,
  overdue: false,
  ticked: false,
  ...extra,
});

const report = candidate('a', 'Write report', { due: at('23:59'), estimateMinutes: 60, ticked: true });
const bank = candidate('b', 'Call the bank', { due: '2026-01-01T17:00:00.000Z', overdue: true, ticked: true });
const book = candidate('c', 'Read a book');
const tasks = [bank, report, book];

const preview = (extra: Partial<PlanPreview> = {}): PlanPreview => ({
  tasks,
  busy: [{ start: at('09:00'), end: at('10:00') }],
  proposal: [
    { taskId: 'b', start: at('10:00'), end: at('10:30'), late: true },
    { taskId: 'a', start: at('10:40'), end: at('11:40'), late: false },
  ],
  unplaced: [],
  freeMinutes: 1380,
  suggestions: [],
  ...extra,
});

type Sent = { path: string; body: Record<string, unknown> };

/** The app signed in with all-day planning hours, a calendar, and the plan API answering `answers`. */
function fakePlan(
  answers: { preview?: (body: Record<string, unknown>) => Response; confirm?: (n: number) => Response } = {},
) {
  let confirms = 0;
  const sent: Sent[] = [];
  const user = signedInWith({ homeTz: TZ, secondaryCalendar: 'none' });
  const api = async (url: URL, req: Request): Promise<Response> => {
    const p = url.pathname;
    if (p === '/api/settings')
      return json({ homeTz: TZ, secondaryCalendar: 'none', planningHours: ALL_DAY, planSuggestUndated: true });
    if (['/api/tasks', '/api/projects', '/api/tags', '/api/occurrences'].includes(p)) return json([]);
    if (p === '/api/calendars')
      return json([
        {
          id: 'c1',
          name: 'Personal',
          color: '#7d7fa3',
          connectionId: null,
          readOnly: false,
          hidden: false,
          remoteMissing: false,
          access: 'owner',
          owner: { id: 'u1', name: 'Ada' },
          createdAt: '2026-11-01T00:00:00Z',
          updatedAt: '2026-11-01T00:00:00Z',
        },
        {
          id: 'c2',
          name: 'Family',
          color: '#7d7fa3',
          connectionId: null,
          readOnly: false,
          hidden: false,
          remoteMissing: false,
          access: 'edit',
          owner: { id: 'u2', name: 'Bob' },
          createdAt: '2026-11-01T00:00:00Z',
          updatedAt: '2026-11-01T00:00:00Z',
        },
      ]);
    if (p.startsWith('/api/plan/')) {
      const body = (await req.json()) as Record<string, unknown>;
      sent.push({ path: p, body });
      if (p === '/api/plan/preview') return answers.preview?.(body) ?? json(preview());
      return answers.confirm?.(++confirms) ?? json({ blocks: [] });
    }
    return user(url, req);
  };
  return { api, sent };
}

const dialog = (): HTMLElement => screen.getByRole('dialog', { name: 'Plan your tasks' });
const next = (): void => {
  fireEvent.click(within(dialog()).getByRole('button', { name: 'Next' }));
};

/** Opens the wizard from the Tasks page, picks tomorrow as a custom range and goes to the task list. */
async function toTasks(): Promise<void> {
  fireEvent.click(await screen.findByRole('button', { name: 'Plan' }));
  await screen.findByRole('heading', { name: 'When do you want to plan?' });
  fireEvent.click(within(dialog()).getByRole('radio', { name: 'Custom dates' }));
  fireEvent.change(within(dialog()).getByLabelText('From'), { target: { value: TOMORROW } });
  fireEvent.change(within(dialog()).getByLabelText('To'), { target: { value: TOMORROW } });
  next();
  await screen.findByRole('heading', { name: 'Which tasks?' });
}

async function toPreview(): Promise<void> {
  await toTasks();
  next();
  await screen.findByRole('heading', { name: 'Check the times' });
}

describe('plan wizard', () => {
  test('range, tasks, preview and confirm: blocks, estimates and remembered hours are sent', async () => {
    const { api, sent } = fakePlan({
      confirm: () =>
        json({
          blocks: [
            { taskId: 'b', eventId: 'e1', start: at('10:00'), end: at('10:30') },
            { taskId: 'a', eventId: 'e2', start: at('10:40'), end: at('11:40') },
          ],
        }),
    });
    renderApp('/tasks', api);
    fireEvent.click(await screen.findByRole('button', { name: 'Plan' }));
    expect(await screen.findByRole('heading', { name: 'When do you want to plan?' })).toBeTruthy();
    for (const name of ['Today', 'This week', 'This month', 'Custom dates'])
      expect(within(dialog()).getByRole('radio', { name })).toBeTruthy();
    expect((within(dialog()).getByRole('combobox', { name: 'Plan between' }) as HTMLSelectElement).value).toBe('0');
    fireEvent.change(within(dialog()).getByRole('combobox', { name: 'Plan between' }), { target: { value: '60' } });
    expect((within(dialog()).getByRole('checkbox', { name: 'Remember these hours' }) as HTMLInputElement).checked).toBe(
      true,
    );
    fireEvent.click(within(dialog()).getByRole('radio', { name: 'Custom dates' }));
    fireEvent.change(within(dialog()).getByLabelText('From'), { target: { value: TOMORROW } });
    fireEvent.change(within(dialog()).getByLabelText('To'), { target: { value: TOMORROW } });
    next();

    // Tasks: the server's default ticks, and the fit summary.
    expect(await screen.findByRole('heading', { name: 'Which tasks?' })).toBeTruthy();
    expect(sent[0]).toEqual({
      path: '/api/plan/preview',
      body: { range: { from: TOMORROW, to: TOMORROW }, hours: FROM_ONE, tz: TZ, replanBlocked: false },
    });
    const box = (name: string): HTMLInputElement =>
      within(dialog()).getByRole('checkbox', { name }) as HTMLInputElement;
    expect(box('Write report').checked).toBe(true);
    expect(box('Call the bank').checked).toBe(true);
    expect(box('Read a book').checked).toBe(false);
    expect(within(dialog()).getByText('Overdue')).toBeTruthy();
    expect(within(dialog()).getByText(/^2 tasks, 1 hr 30 min/)).toBeTruthy();
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Select none' }));
    expect((within(dialog()).getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Select all' }));
    fireEvent.click(box('Read a book'));
    next();

    // Preview: busy time, the proposal and the late task.
    expect(await screen.findByRole('heading', { name: 'Check the times' })).toBeTruthy();
    expect(sent[1]?.body).toMatchObject({ taskIds: ['b', 'a'] });
    const grid = within(dialog()).getByRole('region', { name: 'Your calendar with the proposed times' });
    expect(within(grid).getByText('Busy')).toBeTruthy();
    expect(within(grid).getByText('Write report')).toBeTruthy();
    expect(within(grid).getAllByText(/Late/).length).toBe(1);
    expect(within(dialog()).getByText("Placed after it's due")).toBeTruthy();
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Move “Write report” 15 minutes later' }));
    expect((within(dialog()).getByLabelText('Start of “Write report”') as HTMLInputElement).value).toBe('10:55');
    fireEvent.change(within(dialog()).getByLabelText('Start of “Write report”'), { target: { value: '12:00' } });
    next();

    // Confirm.
    expect(await screen.findByRole('heading', { name: 'Add to your calendar' })).toBeTruthy();
    expect(within(dialog()).getByText(/^Block 2 tasks, 1 hr 30 min, on /)).toBeTruthy();
    const picker = within(dialog()).getByRole('combobox', { name: /Calendar/ }) as HTMLSelectElement;
    expect(picker.value).toBe('c1');
    // Only your own calendars: not Bob's, though you can edit it.
    expect([...picker.options].map((o) => o.value)).toEqual(['c1']);
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Add to calendar' }));
    await waitFor(() => expect(sent[2]?.path).toBe('/api/plan/confirm'));
    expect(sent[2]?.body).toEqual({
      calendarId: 'c1',
      blocks: [
        { taskId: 'b', start: at('10:00'), end: at('10:30') },
        { taskId: 'a', start: at('12:00'), end: at('13:00') },
      ],
      hours: FROM_ONE,
      idempotencyKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
    });
    expect((await screen.findAllByText('2 tasks added to your calendar')).length).toBeGreaterThan(0);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Plan your tasks' })).toBeNull());
    // On the calendar, at the first planned day.
    expect(await screen.findByRole('button', { name: 'New event' })).toBeTruthy();
  });

  test('a changed estimate is planned here and saved on confirm; Remember off sends no hours', async () => {
    const { api, sent } = fakePlan({ confirm: () => json({ blocks: [] }) });
    renderApp('/tasks', api);
    fireEvent.click(await screen.findByRole('button', { name: 'Plan' }));
    await screen.findByRole('heading', { name: 'When do you want to plan?' });
    fireEvent.click(within(dialog()).getByRole('checkbox', { name: 'Remember these hours' }));
    fireEvent.click(within(dialog()).getByRole('radio', { name: 'Custom dates' }));
    fireEvent.change(within(dialog()).getByLabelText('From'), { target: { value: TOMORROW } });
    fireEvent.change(within(dialog()).getByLabelText('To'), { target: { value: TOMORROW } });
    next();
    await screen.findByRole('heading', { name: 'Which tasks?' });
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Estimate for “Write report”: 1 hr' }));
    fireEvent.click(await screen.findByRole('button', { name: '2 hr' }));
    expect(within(dialog()).getByText(/^2 tasks, 2 hr 30 min/)).toBeTruthy();
    next();
    await screen.findByRole('heading', { name: 'Check the times' });
    // Planned again with core: the overdue task first, then the report for 2 hours after a 10-minute gap.
    expect((within(dialog()).getByLabelText('Start of “Write report”') as HTMLInputElement).value).toBe('00:40');
    next();
    fireEvent.click(await within(dialog()).findByRole('button', { name: 'Add to calendar' }));
    await waitFor(() => expect(sent[2]?.path).toBe('/api/plan/confirm'));
    expect(sent[2]?.body).toMatchObject({ estimates: { a: 120 } });
    expect(sent[2]?.body).not.toHaveProperty('hours');
    expect(sent[2]?.body.blocks).toContainEqual({ taskId: 'a', start: at('00:40'), end: at('02:40') });
  });

  test('a clash goes back to the preview with the tasks marked; the changed plan gets a new key', async () => {
    let refuse = true;
    const { api, sent } = fakePlan({
      confirm: () =>
        refuse ? json({ error: 'Some of these times are no longer free', clashes: ['a'] }, 409) : json({ blocks: [] }),
    });
    renderApp('/tasks', api);
    await toPreview();
    next();
    fireEvent.click(await within(dialog()).findByRole('button', { name: 'Add to calendar' }));
    expect(await screen.findByRole('heading', { name: 'Check the times' })).toBeTruthy();
    expect(
      within(dialog()).getByText('Some times are no longer free. Pick new times for the marked tasks.'),
    ).toBeTruthy();
    const grid = within(dialog()).getByRole('region', { name: 'Your calendar with the proposed times' });
    expect(within(grid).getByText(/Time taken/)).toBeTruthy();
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Move “Write report” 15 minutes later' }));
    expect(within(grid).queryByText(/Time taken/)).toBeNull();
    refuse = false;
    next();
    fireEvent.click(await within(dialog()).findByRole('button', { name: 'Add to calendar' }));
    await waitFor(() => expect(sent).toHaveLength(4));
    expect(sent[3]?.body.idempotencyKey).not.toBe(sent[2]?.body.idempotencyKey);
    // Hours the same as the saved ones aren't sent, though Remember is on.
    expect(sent[2]?.body).not.toHaveProperty('hours');
  });

  test('a retry of the same plan keeps the key', async () => {
    const { api, sent } = fakePlan({
      confirm: (n) => (n === 1 ? json({ error: 'Database is down' }, 500) : json({ blocks: [] })),
    });
    renderApp('/tasks', api);
    await toPreview();
    next();
    fireEvent.click(await within(dialog()).findByRole('button', { name: 'Add to calendar' }));
    expect(await within(dialog()).findByRole('alert')).toBeTruthy();
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Add to calendar' }));
    await waitFor(() => expect(sent).toHaveLength(4));
    expect(sent[3]?.body.idempotencyKey).toBe(sent[2]?.body.idempotencyKey);
  });

  test('unplaced tasks can be placed by hand or dropped', async () => {
    const { api } = fakePlan({
      preview: () =>
        json(
          preview({
            proposal: [{ taskId: 'a', start: at('10:40'), end: at('11:40'), late: false }],
            unplaced: [{ taskId: 'b', reason: 'no-time-before-due' }],
          }),
        ),
    });
    renderApp('/tasks', api);
    await toPreview();
    expect(within(dialog()).getByText("No free time before it's due")).toBeTruthy();
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Place “Call the bank” manually' }));
    fireEvent.change(within(dialog()).getByLabelText('Start'), { target: { value: '14:00' } });
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Place' }));
    // Placed, but still after its due.
    expect((within(dialog()).getByLabelText('Start of “Call the bank”') as HTMLInputElement).value).toBe('14:00');
    expect(within(dialog()).getByText("Placed after it's due")).toBeTruthy();
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Drop “Call the bank” from the plan' }));
    expect(within(dialog()).queryByLabelText('Start of “Call the bank”')).toBeNull();
    expect(within(dialog()).queryByRole('heading', { name: 'Not placed, or late' })).toBeNull();
  });

  test('suggestions: Add places the task that day; Not now hides the card; none without them', async () => {
    const { api } = fakePlan({
      preview: (body) =>
        json(
          body.taskIds ? preview({ suggestions: [{ day: TOMORROW, freeMinutes: 180, taskIds: ['c'] }] }) : preview(),
        ),
    });
    const r = renderApp('/tasks', api);
    await toPreview();
    expect(within(dialog()).getByText(/^You have 3 hr free on .+\. Fit some of these in\?$/)).toBeTruthy();
    fireEvent.click(within(dialog()).getByRole('button', { name: /^Add “Read a book” on / }));
    // The earliest free stretch tomorrow: midnight, before the busy hour.
    expect((within(dialog()).getByLabelText('Start of “Read a book”') as HTMLInputElement).value).toBe('00:00');
    expect(within(dialog()).queryByText(/Fit some of these in/)).toBeNull();
    r.unmount();

    const off = fakePlan();
    renderApp('/tasks', off.api);
    await toPreview();
    expect(within(dialog()).queryByText(/Fit some of these in/)).toBeNull();
  });

  test('Not now dismisses a suggestion card', async () => {
    const { api } = fakePlan({
      preview: (body) =>
        json(
          body.taskIds ? preview({ suggestions: [{ day: TOMORROW, freeMinutes: 180, taskIds: ['c'] }] }) : preview(),
        ),
    });
    renderApp('/tasks', api);
    await toPreview();
    fireEvent.click(within(dialog()).getByRole('button', { name: /^Not now for / }));
    expect(within(dialog()).queryByText(/Fit some of these in/)).toBeNull();
  });

  test('a custom range must be in order; a failed preview says so', async () => {
    const { api } = fakePlan({ preview: () => json({ error: 'Database is down' }, 500) });
    renderApp('/tasks', api);
    fireEvent.click(await screen.findByRole('button', { name: 'Plan' }));
    await screen.findByRole('heading', { name: 'When do you want to plan?' });
    fireEvent.click(within(dialog()).getByRole('radio', { name: 'Custom dates' }));
    fireEvent.change(within(dialog()).getByLabelText('From'), { target: { value: TOMORROW } });
    fireEvent.change(within(dialog()).getByLabelText('To'), { target: { value: isoDate(today(TZ)) } });
    expect(within(dialog()).getByText('The end must be on or after the start.')).toBeTruthy();
    expect((within(dialog()).getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(dialog()).getByRole('radio', { name: 'This week' }));
    next();
    expect(await within(dialog()).findByText("Couldn't plan: Database is down")).toBeTruthy();
    expect(within(dialog()).getByRole('heading', { name: 'When do you want to plan?' })).toBeTruthy();
  });

  test('the calendar toolbar opens the wizard too', async () => {
    const { api } = fakePlan();
    renderApp('/', api);
    fireEvent.click(await screen.findByRole('button', { name: 'Plan' }));
    expect(await screen.findByRole('heading', { name: 'When do you want to plan?' })).toBeTruthy();
  });
});
