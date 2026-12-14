import { describe, expect, test } from 'bun:test';
import { EventInput, EventPatch } from './schemas';

describe('event text', () => {
  test('control characters are dropped on create and change; tabs and newlines stay', () => {
    const made = EventInput.parse({
      calendarId: '00000000-0000-4000-8000-000000000000',
      summary: 'a\u0000\u0001b',
      description: 'a\tb\r\n\u000Bc',
      location: null,
      start: '2026-12-03T09:00:00Z',
      end: '2026-12-03T10:00:00Z',
      tz: 'UTC',
    });
    expect([made.summary, made.description, made.location]).toEqual(['ab', 'a\tb\r\nc', null]);
    expect(EventPatch.parse({ location: 'x\u001Fy' })).toEqual({ location: 'xy' });
  });
});
