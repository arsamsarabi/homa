// Writes one stored event (a series with its overrides, or a single event) as an iCalendar object,
// the body a CalDAV PUT sends. Times are written as wall-clock fields with the event's IANA zone as
// TZID (UTC events as Z times, all-day events as dates), the same way parseIcs reads them back.
// A timed event in a zone also gets that zone's VTIMEZONE (vtimezone.ts), as RFC 5545 asks.
import ICAL from 'ical.js';
import { HORIZON_DAYS } from '../events/occurrences';
import { expand } from '../recurrence';
import { isRepeatCalendar, type RepeatCalendar } from '../time';
import type { IcsExtension, IcsExtras } from './extension';
import { vtimezone } from './vtimezone';

export type SerializableEvent = IcsExtras & {
  uid: string;
  summary: string;
  description: string | null;
  location: string | null;
  startAt: Date;
  endAt: Date;
  allDay: boolean;
  tz: string;
  rrule: string | null;
  exdates: readonly Date[];
  rdates: readonly Date[];
  /** Yearly date in this second calendar; omitted or null for Gregorian. */
  repeatCalendar?: RepeatCalendar | null;
};

/** A reminder as a VALARM: `minutes` before the start. */
export type SerializableReminder = { minutes: number; action: 'display' | 'email' };

export type SerializableOverride = {
  recurrenceId: Date;
  /** Null inherits the series' value. */
  summary: string | null;
  description: string | null;
  location: string | null;
  startAt: Date;
  endAt: Date;
};

/** An instant as an ical.js time: a date (all-day), a Z time (UTC) or wall-clock fields in `tz`. */
function timeOf(d: Date, allDay: boolean, tz: string): ICAL.Time {
  if (allDay)
    return ICAL.Time.fromData({
      year: d.getUTCFullYear(),
      month: d.getUTCMonth() + 1,
      day: d.getUTCDate(),
      isDate: true,
    });
  if (tz === 'UTC') return ICAL.Time.fromJSDate(d, true);
  const z = Temporal.Instant.fromEpochMilliseconds(d.getTime()).toZonedDateTimeISO(tz);
  return ICAL.Time.fromData({
    year: z.year,
    month: z.month,
    day: z.day,
    hour: z.hour,
    minute: z.minute,
    second: z.second,
  });
}

function addTime(c: ICAL.Component, name: string, d: Date, e: SerializableEvent): void {
  const p = new ICAL.Property(name, c);
  if (!e.allDay && e.tz !== 'UTC') p.setParameter('tzid', e.tz);
  p.setValue(timeOf(d, e.allDay, e.tz));
  c.addProperty(p);
}

function addText(c: ICAL.Component, name: string, value: string | null): void {
  if (value) c.addPropertyWithValue(name, value);
}

/** One VALARM per reminder. DISPLAY needs a DESCRIPTION; EMAIL a SUMMARY too (RFC 5545 3.6.6). */
function addAlarms(c: ICAL.Component, reminders: readonly SerializableReminder[], summary: string): void {
  for (const r of reminders) {
    const alarm = new ICAL.Component('valarm');
    alarm.addPropertyWithValue('action', r.action === 'email' ? 'EMAIL' : 'DISPLAY');
    alarm.addPropertyWithValue('trigger', ICAL.Duration.fromSeconds(-r.minutes * 60));
    alarm.addPropertyWithValue('description', summary || 'Reminder');
    if (r.action === 'email') alarm.addPropertyWithValue('summary', summary || 'Reminder');
    c.addSubcomponent(alarm);
  }
}

/** Coming occurrences of a second-calendar yearly series, for connected calendars (not DTSTART). */
function horizonDates(e: SerializableEvent, cal: RepeatCalendar, now: Date): Date[] {
  const until = new Date(now.getTime() + HORIZON_DAYS * 86_400_000);
  const seen = new Set<number>([e.startAt.getTime(), ...e.rdates.map((d) => d.getTime())]);
  const extra = expand(
    {
      start: e.startAt,
      end: e.endAt,
      tz: e.tz,
      rrule: e.rrule,
      exdates: [...e.exdates],
      rdates: [...e.rdates],
      repeatCalendar: cal,
    },
    now,
    until,
  )
    .map((o) => o.start)
    .filter((d) => d.getTime() !== e.startAt.getTime() && d >= now);
  const out = [...e.rdates];
  for (const d of extra) if (!seen.has(d.getTime())) out.push(d);
  return out;
}

function vevent(e: SerializableEvent, stamp: ICAL.Time): ICAL.Component {
  const c = new ICAL.Component('vevent');
  c.addPropertyWithValue('uid', e.uid);
  c.addPropertyWithValue('dtstamp', stamp);
  return c;
}

/**
 * The event and its overrides as one VCALENDAR.
 * @example serializeEvent(event, overrides) // "BEGIN:VCALENDAR\r\n…"
 */
export function serializeEvent(
  e: SerializableEvent,
  overrides: readonly SerializableOverride[] = [],
  now = new Date(),
  reminders: readonly SerializableReminder[] = [],
  /** The provider's own properties to write (its adaptor), if it has any. */
  extension?: IcsExtension,
): string {
  const cal = new ICAL.Component('vcalendar');
  cal.addPropertyWithValue('version', '2.0');
  cal.addPropertyWithValue('prodid', '-//Homa//Calendar//EN');
  const stamp = ICAL.Time.fromJSDate(now, true);
  if (!e.allDay && e.tz !== 'UTC') {
    const times = [
      e.startAt,
      e.endAt,
      ...e.exdates,
      ...e.rdates,
      ...overrides.flatMap((o) => [o.recurrenceId, o.startAt, o.endAt]),
    ];
    const ms = times.map((t) => t.getTime());
    cal.addSubcomponent(vtimezone(e.tz, new Date(Math.min(...ms)), new Date(Math.max(...ms)), e.rrule !== null));
  }

  const master = vevent(e, stamp);
  addTime(master, 'dtstart', e.startAt, e);
  addTime(master, 'dtend', e.endAt, e);
  master.addPropertyWithValue('summary', e.summary);
  addText(master, 'description', e.description);
  addText(master, 'location', e.location);
  const yearlyCal = isRepeatCalendar(e.repeatCalendar) ? e.repeatCalendar : null;
  const syncDates = yearlyCal && e.rrule ? horizonDates(e, yearlyCal, now) : e.rdates;
  if (yearlyCal && e.rrule) {
    master.addPropertyWithValue('x-homa-repeat-calendar', yearlyCal);
    master.addPropertyWithValue('x-homa-rrule', e.rrule);
  } else if (e.rrule) master.addPropertyWithValue('rrule', ICAL.Recur.fromString(e.rrule));
  for (const d of e.exdates) addTime(master, 'exdate', d, e);
  for (const d of syncDates) addTime(master, 'rdate', d, e);
  addAlarms(master, reminders, e.summary);
  extension?.write(master, { travelMinutes: e.travelMinutes ?? null });
  cal.addSubcomponent(master);

  for (const o of overrides) {
    const c = vevent(e, stamp);
    addTime(c, 'recurrence-id', o.recurrenceId, e);
    addTime(c, 'dtstart', o.startAt, e);
    addTime(c, 'dtend', o.endAt, e);
    c.addPropertyWithValue('summary', o.summary ?? e.summary);
    addText(c, 'description', o.description ?? e.description);
    addText(c, 'location', o.location ?? e.location);
    // Clients read alarms per VEVENT, so a moved occurrence carries the series' alarms too.
    addAlarms(c, reminders, o.summary ?? e.summary);
    cal.addSubcomponent(c);
  }
  return `${cal.toString()}\r\n`;
}

/** One occurrence in a subscribed feed: already expanded, and already cut to what the reader may see. */
export type FeedEvent = {
  uid: string;
  summary: string;
  location: string | null;
  start: Date;
  end: Date;
  allDay: boolean;
  /** Free/busy blocks: CLASS:PRIVATE. */
  private: boolean;
};

/**
 * A read-only subscription calendar (7g feeds): one VEVENT per occurrence, timed ones in UTC, no
 * descriptions, with the calendar name and an hourly refresh hint for Apple and Google.
 */
export function serializeFeed(name: string, events: readonly FeedEvent[], now = new Date()): string {
  const cal = new ICAL.Component('vcalendar');
  cal.addPropertyWithValue('version', '2.0');
  cal.addPropertyWithValue('prodid', '-//Homa//Calendar//EN');
  cal.addPropertyWithValue('calscale', 'GREGORIAN');
  cal.addPropertyWithValue('method', 'PUBLISH');
  cal.addPropertyWithValue('x-wr-calname', name);
  const refresh = new ICAL.Property('refresh-interval', cal);
  refresh.setParameter('value', 'DURATION');
  refresh.setValue('PT1H');
  cal.addProperty(refresh);
  cal.addPropertyWithValue('x-published-ttl', 'PT1H');
  const stamp = ICAL.Time.fromJSDate(now, true);
  for (const e of events) {
    const c = new ICAL.Component('vevent');
    c.addPropertyWithValue('uid', e.uid);
    c.addPropertyWithValue('dtstamp', stamp);
    c.addPropertyWithValue('dtstart', timeOf(e.start, e.allDay, 'UTC'));
    c.addPropertyWithValue('dtend', timeOf(e.end, e.allDay, 'UTC'));
    c.addPropertyWithValue('summary', e.summary);
    addText(c, 'location', e.location);
    if (e.private) c.addPropertyWithValue('class', 'PRIVATE');
    c.addPropertyWithValue('transp', 'OPAQUE');
    cal.addSubcomponent(c);
  }
  return `${cal.toString()}\r\n`;
}
