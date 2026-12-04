// The public booking page's month (9c): plain dates (YYYY-MM-DD), no zones; the server groups free
// times by date in the guest's zone.

export type Month = { year: number; month: number };

const pad = (n: number): string => String(n).padStart(2, '0');
const iso = (y: number, m: number, d: number): string => `${y}-${pad(m)}-${pad(d)}`;
const daysIn = (m: Month): number => new Date(Date.UTC(m.year, m.month, 0)).getUTCDate();

/** The month a wall time (see @/services/zones) falls in. */
export const monthOf = (wall: Date): Month => ({ year: wall.getUTCFullYear(), month: wall.getUTCMonth() + 1 });

export const addMonths = (m: Month, n: number): Month => {
  const i = m.year * 12 + (m.month - 1) + n;
  return { year: Math.floor(i / 12), month: (i % 12) + 1 };
};

/** The month's first and last dates. */
export const monthRange = (m: Month): { from: string; to: string } => ({
  from: iso(m.year, m.month, 1),
  to: iso(m.year, m.month, daysIn(m)),
});

/**
 * The month as weeks of 7 from `weekStart` (0 = Sunday), null outside the month.
 *
 * @example
 * monthWeeks({ year: 2030, month: 1 }, 1)[0] // [null, '2030-01-01', …, '2030-01-06']
 */
export function monthWeeks(m: Month, weekStart: number): (string | null)[][] {
  const lead = (new Date(Date.UTC(m.year, m.month - 1, 1)).getUTCDay() - weekStart + 7) % 7;
  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= daysIn(m); d++) cells.push(iso(m.year, m.month, d));
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}
