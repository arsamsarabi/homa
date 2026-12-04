// Booking pages (phase 9c): which start times a booking type offers, and default usernames. Pure, so
// the public page, the booking re-check and the tests agree. See docs/design/phase-9-platform.md.
//
// Slot rules:
// - Starts step through each day's hours (in the type's zone) from the hours' start, every
//   `slotStepMinutes(duration)`: the duration, but at most 30 minutes (15 → :00 :15 :30 :45,
//   60 → :00 :30). A slot must end by the hours' end.
// - A slot is offered when it starts at least `minNoticeMinutes` after now, before
//   now + `maxDaysAhead` days, and the slot widened by the buffers overlaps nothing busy.
// - Daylight saving: wall times are turned into instants per day, and a slot always lasts its
//   duration in real time. A skipped wall time (clocks forward) moves on by the gap and duplicates
//   are dropped; a repeated one (clocks back) is offered once, the earlier.
import type { Interval } from '../availability/availability';
import type { PlanningHours } from '../plan/plan';

export type BookingRules = {
  durationMinutes: number;
  hours: PlanningHours;
  bufferBefore: number;
  bufferAfter: number;
  minNoticeMinutes: number;
  maxDaysAhead: number;
};

export type SlotInput = {
  rules: BookingRules;
  /** Everything busy for the owner (6c availability, which counts pending bookings as holds). */
  busy: readonly Interval[];
  /** Starts in [from, to) are returned. */
  range: { from: Date; to: Date };
  /** The zone the hours are in. */
  tz: string;
  now: Date;
};

const MINUTE = 60_000;
const DAY = 86_400_000;

export const slotStepMinutes = (durationMinutes: number): number => Math.min(durationMinutes, 30);

const at = (d: Temporal.PlainDate, minutes: number, tz: string): number =>
  d.toPlainDateTime().add({ minutes }).toZonedDateTime(tz, { disambiguation: 'compatible' }).epochMilliseconds;

const dateIn = (ms: number, tz: string): Temporal.PlainDate =>
  Temporal.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO(tz).toPlainDate();

/**
 * The bookable start times in the range, earliest first.
 *
 * @example
 * bookableSlots({ rules, busy, range: { from, to }, tz: 'Europe/London', now: new Date() })
 */
export function bookableSlots(input: SlotInput): Date[] {
  const { rules, busy, range, tz, now } = input;
  const length = rules.durationMinutes * MINUTE;
  const lo = Math.max(range.from.getTime(), now.getTime() + rules.minNoticeMinutes * MINUTE);
  const hi = Math.min(range.to.getTime(), now.getTime() + rules.maxDaysAhead * DAY);
  if (lo >= hi) return [];
  const step = slotStepMinutes(rules.durationMinutes);
  const free = (start: number): boolean => {
    const s = start - rules.bufferBefore * MINUTE;
    const e = start + length + rules.bufferAfter * MINUTE;
    return !busy.some((b) => b.start.getTime() < e && b.end.getTime() > s);
  };
  const seen = new Set<number>();
  const out: Date[] = [];
  // A day's hours can start before `lo`'s date in that zone only by a day at most.
  const last = dateIn(hi, tz);
  for (let day = dateIn(lo, tz).subtract({ days: 1 }); Temporal.PlainDate.compare(day, last) <= 0; ) {
    if (rules.hours.days & (1 << (day.dayOfWeek % 7))) {
      const close = at(day, rules.hours.to, tz);
      for (let m = rules.hours.from; m + rules.durationMinutes <= rules.hours.to; m += step) {
        const start = at(day, m, tz);
        if (start + length > close || start < lo || start >= hi || seen.has(start)) continue;
        seen.add(start);
        if (free(start)) out.push(new Date(start));
      }
    }
    day = day.add({ days: 1 });
  }
  return out.sort((a, b) => a.getTime() - b.getTime());
}

/** Start times grouped by their date in `tz` (the guest's zone), in order. */
export function slotsByDay(starts: readonly Date[], tz: string): { date: string; slots: Date[] }[] {
  const out: { date: string; slots: Date[] }[] = [];
  for (const s of starts) {
    const date = dateIn(s.getTime(), tz).toString();
    const lastDay = out.at(-1);
    if (lastDay?.date === date) lastDay.slots.push(s);
    else out.push({ date, slots: [s] });
  }
  return out;
}

/** What a username looks like: 3 to 30 of a-z, 0-9 and dashes. */
export const USERNAME_PATTERN: RegExp = /^[a-z0-9-]{3,30}$/;
/** First path segments of the /b/ links the server answers itself, so never usernames. */
export const RESERVED_USERNAMES: ReadonlySet<string> = new Set(['cancel', 'approve', 'decline']);

const slug = (s: string): string => {
  // Runs of non-alphanumerics are already one dash, so trimming a single dash each end is enough.
  const trim = (x: string): string => x.replace(/^-|-$/g, '');
  return trim(trim(s.toLowerCase().replace(/[^a-z0-9]+/g, '-')).slice(0, 26));
};

/**
 * A default username before numbering: the name, else the email's local part, else "user", as
 * a-z, 0-9 and dashes, at most 26 characters (room for "-NNN"). Mirrors migration 0033's backfill.
 *
 * @example
 * usernameBase('Ada Lovelace', 'ada@example.com') // 'ada-lovelace'
 */
export function usernameBase(name: string, email: string): string {
  const fromName = slug(name);
  if (fromName.length >= 3) return fromName;
  const fromEmail = slug(email.split('@')[0] ?? '');
  return fromEmail.length >= 3 ? fromEmail : 'user';
}
