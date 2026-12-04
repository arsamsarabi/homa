import { describe, expect, test } from 'bun:test';
import { ValidationError } from '../errors';
import { parseTodo, priorityFromIcal, serializeTodo } from './todo';

const base = {
  uid: 'task-1',
  title: 'Call Sam',
  notes: 'About the trip',
  priority: 3,
  dueDate: '2026-12-05',
  dueTime: '17:30:00',
  tz: 'Europe/London',
  rrule: 'FREQ=WEEKLY;BYDAY=FR',
  completedAt: null,
  parentUid: 'parent-1',
  categories: ['Home', 'calls'],
  updatedAt: new Date('2026-12-01T10:00:00Z'),
};

describe('VTODO', () => {
  test('serialises the mapped fields', () => {
    const ics = serializeTodo(base);
    expect(ics).toContain('BEGIN:VTODO');
    expect(ics).toContain('SUMMARY:Call Sam');
    expect(ics).toContain('DESCRIPTION:About the trip');
    expect(ics).toContain('DUE;TZID=Europe/London:20261205T173000');
    expect(ics).toContain('PRIORITY:1');
    expect(ics).toContain('STATUS:NEEDS-ACTION');
    expect(ics).toContain('RELATED-TO:parent-1');
    expect(ics).toContain('CATEGORIES:Home,calls');
    expect(ics).toContain('RRULE:FREQ=WEEKLY;BYDAY=FR');
    const done = serializeTodo({ ...base, priority: 0, dueTime: null, completedAt: new Date('2026-12-02T08:00:00Z') });
    expect(done).toContain('DUE;VALUE=DATE:20261205');
    expect(done).toContain('STATUS:COMPLETED');
    expect(done).toContain('COMPLETED:20261202T080000Z');
    expect(done).not.toContain('PRIORITY');
    expect(serializeTodo({ ...base, tz: 'UTC' })).toContain('DUE:20261205T173000Z');
  });

  test('round trip', () => {
    const back = parseTodo(serializeTodo(base), { floatingTz: 'UTC' });
    expect(back).toEqual({
      uid: 'task-1',
      title: 'Call Sam',
      notes: 'About the trip',
      priority: 3,
      dueDate: '2026-12-05',
      dueTime: '17:30',
      tz: 'Europe/London',
      rrule: 'FREQ=WEEKLY;BYDAY=FR',
      completed: false,
      parentUid: 'parent-1',
      categories: ['Home', 'calls'],
    });
  });

  test('client input: UTC dues, absent properties, unsupported repeats', () => {
    const t = parseTodo(
      'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VTODO\r\nUID:x\r\nSUMMARY:Pay rent\r\nDUE:20261205T090000Z\r\nPRIORITY:5\r\nRRULE:FREQ=HOURLY\r\nSTATUS:COMPLETED\r\nX-APPLE-SORT-ORDER:3\r\nEND:VTODO\r\nEND:VCALENDAR\r\n',
      { floatingTz: 'Asia/Tehran' },
    );
    expect(t).toMatchObject({ dueDate: '2026-12-05', dueTime: '12:30', tz: 'Asia/Tehran', priority: 2, rrule: null });
    expect(t.completed).toBe(true);
    expect(t.parentUid).toBeUndefined();
    expect(t.categories).toBeUndefined();
    expect(() => parseTodo('BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n', { floatingTz: 'UTC' })).toThrow(ValidationError);
    expect([1, 4, 5, 6, 9, 0].map(priorityFromIcal)).toEqual([3, 3, 2, 1, 1, 0]);
  });
});
