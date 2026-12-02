import { describe, expect, test } from 'bun:test';
import type { Calendar } from '@/schemas';
import {
  groupSharedByOwner,
  isFreeBusyCalendar,
  isReadOnlyCalendar,
  isWritableCalendar,
  occurrenceTitle,
  splitFollowed,
  writableCalendarPickerGroups,
} from './access';

const cal = (partial: Partial<Calendar> & Pick<Calendar, 'id' | 'name' | 'access'>): Calendar => ({
  color: '#4a4e69',
  connectionId: null,
  readOnly: false,
  hidden: false,
  remoteMissing: false,
  owner: { id: 'u1', name: 'Ada' },
  createdAt: '2026-11-01T00:00:00Z',
  updatedAt: '2026-11-01T00:00:00Z',
  ...partial,
});

describe('calendar access helpers', () => {
  test('writable: owner non-subscription and edit, not freebusy/read/subscription', () => {
    expect(isWritableCalendar(cal({ id: '1', name: 'Mine', access: 'owner' }))).toBe(true);
    expect(isWritableCalendar(cal({ id: '2', name: 'Sub', access: 'owner', readOnly: true }))).toBe(false);
    expect(isWritableCalendar(cal({ id: '3', name: 'Edit', access: 'edit', owner: { id: 'u2', name: 'Bob' } }))).toBe(
      true,
    );
    expect(isWritableCalendar(cal({ id: '4', name: 'Read', access: 'read', owner: { id: 'u2', name: 'Bob' } }))).toBe(
      false,
    );
    expect(
      isWritableCalendar(cal({ id: '5', name: 'Busy', access: 'freebusy', owner: { id: 'u2', name: 'Bob' } })),
    ).toBe(false);
    expect(isReadOnlyCalendar(cal({ id: '4', name: 'Read', access: 'read', owner: { id: 'u2', name: 'Bob' } }))).toBe(
      true,
    );
    expect(
      isFreeBusyCalendar(cal({ id: '5', name: 'Busy', access: 'freebusy', owner: { id: 'u2', name: 'Bob' } })),
    ).toBe(true);
  });

  test('occurrenceTitle uses Busy for freebusy', () => {
    const labels = { busy: 'Busy', untitled: '(untitled)' };
    expect(occurrenceTitle('', 'freebusy', labels)).toBe('Busy');
    expect(occurrenceTitle('Dentist', 'read', labels)).toBe('Dentist');
    expect(occurrenceTitle('', 'owner', labels)).toBe('(untitled)');
  });

  test('groupSharedByOwner skips owned and sorts by owner name', () => {
    const mine = cal({ id: 'a', name: 'Mine', access: 'owner' });
    const bobWork = cal({ id: 'b', name: 'Bob work', access: 'read', owner: { id: 'u2', name: 'Bob' } });
    const zed = cal({ id: 'c', name: 'Ada shared', access: 'freebusy', owner: { id: 'u3', name: 'Zed' } });
    const bobHome = cal({ id: 'd', name: 'Bob home', access: 'edit', owner: { id: 'u2', name: 'Bob' } });
    expect(groupSharedByOwner([mine, bobWork, zed, bobHome])).toEqual([
      {
        ownerId: 'u2',
        ownerName: 'Bob',
        calendars: [bobWork, bobHome],
      },
      {
        ownerId: 'u3',
        ownerName: 'Zed',
        calendars: [zed],
      },
    ]);
  });

  test('writableCalendarPickerGroups groups mine then shared edit by owner', () => {
    const list = [
      cal({ id: 'a', name: 'Personal', access: 'owner' }),
      cal({ id: 'b', name: 'Sub', access: 'owner', readOnly: true }),
      cal({ id: 'c', name: 'Bob edit', access: 'edit', owner: { id: 'u2', name: 'Bob' } }),
      cal({ id: 'd', name: 'Bob read', access: 'read', owner: { id: 'u2', name: 'Bob' } }),
    ];
    expect(writableCalendarPickerGroups(list, 'My calendars', (n) => `Shared by ${n}`)).toEqual([
      { group: 'My calendars', items: [{ value: 'a', label: 'Personal' }] },
      { group: 'Shared by Bob', items: [{ value: 'c', label: 'Bob edit' }] },
    ]);
  });

  test('splitFollowed groups followed people, keeps ones sharing nothing, leaves the rest loose', () => {
    const mine = cal({ id: 'a', name: 'Mine', access: 'owner' });
    const bob = cal({ id: 'b', name: 'Bob work', access: 'read', owner: { id: 'u2', name: 'Bob' } });
    const zed = cal({ id: 'c', name: 'Zed home', access: 'freebusy', owner: { id: 'u3', name: 'Zed' } });
    const follows = [
      { person: { id: 'u2', name: 'Bob' }, hasFeed: true },
      { person: { id: 'u4', name: 'Sam' }, hasFeed: false },
    ];
    expect(splitFollowed([mine, bob, zed], follows)).toEqual({
      people: [
        { person: { id: 'u2', name: 'Bob' }, hasFeed: true, calendars: [bob] },
        { person: { id: 'u4', name: 'Sam' }, hasFeed: false, calendars: [] },
      ],
      others: [{ ownerId: 'u3', ownerName: 'Zed', calendars: [zed] }],
    });
  });
});
