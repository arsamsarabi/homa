import { expect, test } from '@playwright/test';

// A calendar app's round trip: an app password signs in to /dav, finds the calendar, PUTs an event
// and reads it back. The `request` fixture has no session cookie: only Basic auth signs in there.
const stamp = Date.now();
const email = `caldav-${stamp}@example.com`;
const uid = `e2e-${stamp}`;

const PRINCIPAL = `<?xml version="1.0" encoding="utf-8"?>
<d:propfind xmlns:d="DAV:"><d:prop><d:current-user-principal/></d:prop></d:propfind>`;

const event = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'PRODID:-//Homa e2e//EN',
  'BEGIN:VEVENT',
  `UID:${uid}`,
  'DTSTAMP:20301201T000000Z',
  'DTSTART:20301210T090000Z',
  'DTEND:20301210T100000Z',
  'SUMMARY:From a calendar app',
  'END:VEVENT',
  'END:VCALENDAR',
  '',
].join('\r\n');

type CalendarRow = { id: string; connectionId: string | null; readOnly: boolean; owner: { id: string } };

test('caldav: an app password reads and writes the calendar over /dav @smoke', async ({ page, request }) => {
  await page.goto('/sign-up');
  await page.getByLabel('Name').fill('Dav');
  await page.getByLabel('Email').fill(email);
  await page.locator('input[name=password]').fill('correct horse battery');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByRole('button', { name: 'Go to my calendar' }).click();

  await page.goto('/settings?tab=developer');
  await expect(page.getByTestId('dav-username')).toHaveText(email);
  await page.getByRole('textbox', { name: 'App password name' }).fill('E2e app');
  await page.getByRole('button', { name: 'Create app password' }).click();
  // Exact: "App password name" also contains "App password".
  const secret = page.getByLabel('App password', { exact: true });
  await expect(secret).not.toHaveValue('');
  const password = await secret.inputValue();

  const basic = (pw: string): string => `Basic ${Buffer.from(`${email}:${pw}`).toString('base64')}`;
  const dav = (method: string, path: string, headers: Record<string, string> = {}, data?: string) =>
    request.fetch(path, { method, headers: { Authorization: basic(password), ...headers }, data });

  expect((await request.fetch('/dav/', { method: 'PROPFIND', headers: { Depth: '0' } })).status()).toBe(401);
  expect(
    (
      await request.fetch('/dav/', { method: 'PROPFIND', headers: { Authorization: basic('wrong'), Depth: '0' } })
    ).status(),
  ).toBe(401);

  const root = await dav('PROPFIND', '/dav/', { Depth: '0', 'Content-Type': 'application/xml' }, PRINCIPAL);
  expect(root.status()).toBe(207);
  const principal = (await root.text()).match(/\/dav\/principals\/([^/<]+)\//);
  expect(principal, 'current-user-principal href').not.toBeNull();
  const userId = decodeURIComponent(principal?.[1] ?? '');

  // The signed-in page's own calendar; page.request carries its session.
  const calendars = (await (await page.request.get('/api/calendars')).json()) as CalendarRow[];
  const own = calendars.find((c) => c.connectionId === null && !c.readOnly && c.owner.id === userId);
  expect(own, 'an own, writable calendar').toBeDefined();
  const home = `/dav/calendars/${encodeURIComponent(userId)}/`;
  const listing = await dav('PROPFIND', home, { Depth: '1' });
  expect(listing.status()).toBe(207);
  expect(await listing.text()).toContain(`${home}${own?.id}/`);

  const path = `${home}${own?.id}/${uid}.ics`;
  const put = await dav('PUT', path, { 'Content-Type': 'text/calendar; charset=utf-8' }, event);
  expect([201, 204]).toContain(put.status());

  const got = await dav('GET', path);
  expect(got.status()).toBe(200);
  expect(await got.text()).toContain('SUMMARY:From a calendar app');

  // It's an ordinary Homa event now.
  const occurrences = await page.request.get('/api/occurrences?from=2030-12-10T00:00:00Z&to=2030-12-11T00:00:00Z');
  expect(await occurrences.text()).toContain('From a calendar app');
});
