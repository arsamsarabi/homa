import { expect, test } from 'bun:test';
import { addMonths, monthOf, monthRange, monthWeeks } from './month';

test('a month as weeks from the week start', () => {
  // 1 January 2030 is a Tuesday.
  const mon = monthWeeks({ year: 2030, month: 1 }, 1);
  expect(mon[0]).toEqual([null, '2030-01-01', '2030-01-02', '2030-01-03', '2030-01-04', '2030-01-05', '2030-01-06']);
  expect(mon.at(-1)?.filter(Boolean).at(-1)).toBe('2030-01-31');
  // Saturday first (Farsi): three blanks.
  expect(monthWeeks({ year: 2030, month: 1 }, 6)[0]?.slice(0, 4)).toEqual([null, null, null, '2030-01-01']);
});

test('ranges, moving between months and the month of a wall time', () => {
  expect(monthRange({ year: 2028, month: 2 })).toEqual({ from: '2028-02-01', to: '2028-02-29' });
  expect(addMonths({ year: 2030, month: 12 }, 1)).toEqual({ year: 2031, month: 1 });
  expect(addMonths({ year: 2030, month: 1 }, -1)).toEqual({ year: 2029, month: 12 });
  expect(monthOf(new Date('2030-03-31T23:00:00Z'))).toEqual({ year: 2030, month: 3 });
});
