import { expect, test } from 'bun:test';
import { guestEmail } from './guest-email';

const appUrl = 'https://app.homa.day';
const v = { organizer: 'Ada', title: 'Book club', when: 'Friday 3 December 2027 at 19:00', url: `${appUrl}/p/tok` };

test('each kind has its subject, and the link', () => {
  const subject = (kind: Parameters<typeof guestEmail>[1]): string =>
    guestEmail('en', kind, 'sam@example.com', v, appUrl).subject;
  expect(subject('invite')).toBe('Ada asks: when can you do Book club?');
  expect(subject('joined')).toBe('Your link for Book club');
  expect(subject('finalized')).toBe('Book club is set: Friday 3 December 2027 at 19:00');
  expect(subject('cancelled')).toBe('Book club was cancelled');
  const invite = guestEmail('en', 'invite', 'sam@example.com', v, appUrl);
  expect(invite.text).toContain(v.url);
  expect(invite.text).toContain("You don't need an account");
  expect(invite.html).toContain('Anyone who has it can answer as you.');
});

test('only a finalized email with an ics attaches it', () => {
  const ics = 'BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n';
  expect(guestEmail('en', 'finalized', 'sam@example.com', v, appUrl).attachments).toBeUndefined();
  expect(guestEmail('en', 'cancelled', 'sam@example.com', { ...v, ics }, appUrl).attachments).toBeUndefined();
  expect(guestEmail('en', 'finalized', 'sam@example.com', { ...v, ics }, appUrl).attachments).toEqual([
    { filename: 'invite.ics', content: ics, contentType: 'text/calendar; method=PUBLISH' },
  ]);
});

test('Farsi subjects name the poll', () => {
  const fa = guestEmail('fa', 'invite', 'sam@example.com', { ...v, title: 'باشگاه کتاب' }, appUrl);
  expect(fa.subject).toContain('باشگاه کتاب');
  expect(fa.html).toContain('dir="rtl"');
});
