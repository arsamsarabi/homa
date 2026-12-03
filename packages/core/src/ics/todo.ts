// Tasks as VTODOs, for the CalDAV Tasks collection (9d). The mapping:
//   title ↔ SUMMARY, notes ↔ DESCRIPTION, due ↔ DUE (a date, or a time with its TZID),
//   done ↔ STATUS:COMPLETED and COMPLETED, priority 3/2/1 ↔ PRIORITY 1/5/9 (none: left out),
//   parent ↔ RELATED-TO (the parent's UID), project and tags ↔ CATEGORIES, repeat ↔ RRULE.
// Anything else a client sends is dropped. A body is hostile input, as for .ics import.
import ICAL from 'ical.js';
import { ValidationError } from '../errors';
import { parseRrule } from '../recurrence';
import { TASK_LIMITS } from '../tasks';
import { ICS_LIMITS } from './import';
import { zoneForTzid } from './zones';

export type SerializableTodo = {
  uid: string;
  title: string;
  notes: string | null;
  /** 0 none, 1 low, 2 medium, 3 high. */
  priority: number;
  /** YYYY-MM-DD in `tz`. */
  dueDate: string | null;
  /** HH:MM or HH:MM:SS, or null for a date-only due. */
  dueTime: string | null;
  tz: string;
  rrule: string | null;
  completedAt: Date | null;
  parentUid: string | null;
  /** The project's name first, then the tags. */
  categories: readonly string[];
  /** The last change: DTSTAMP and LAST-MODIFIED. */
  updatedAt: Date;
};

/** What a client's VTODO says. `parentUid` and `categories` are undefined when the property is absent. */
export type ParsedTodo = {
  uid: string;
  title: string;
  notes: string | null;
  priority: number;
  dueDate: string | null;
  /** HH:MM, or null. */
  dueTime: string | null;
  tz: string;
  rrule: string | null;
  completed: boolean;
  parentUid: string | null | undefined;
  categories: string[] | undefined;
};

const TO_ICAL: Record<number, number> = { 3: 1, 2: 5, 1: 9 };
/** iCalendar PRIORITY (1 highest … 9 lowest, 0 undefined) as Homa's 0–3. */
export const priorityFromIcal = (p: number): number => (p >= 1 && p <= 4 ? 3 : p === 5 ? 2 : p >= 6 && p <= 9 ? 1 : 0);

const REPEATS = new Set(['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY']);
const pad = (n: number): string => String(n).padStart(2, '0');

/**
 * One task as a VCALENDAR with one VTODO.
 * @example serializeTodo({ uid, title: 'Call Sam', priority: 3, dueDate: '2026-12-05', … })
 */
export function serializeTodo(t: SerializableTodo): string {
  const cal = new ICAL.Component('vcalendar');
  cal.addPropertyWithValue('version', '2.0');
  cal.addPropertyWithValue('prodid', '-//Homa//Calendar//EN');
  const c = new ICAL.Component('vtodo');
  const stamp = ICAL.Time.fromJSDate(t.updatedAt, true);
  c.addPropertyWithValue('uid', t.uid);
  c.addPropertyWithValue('dtstamp', stamp);
  c.addPropertyWithValue('last-modified', stamp);
  c.addPropertyWithValue('summary', t.title);
  if (t.notes) c.addPropertyWithValue('description', t.notes);
  if (t.dueDate) {
    const [y, m, d] = t.dueDate.split('-').map(Number) as [number, number, number];
    const due = new ICAL.Property('due', c);
    if (t.dueTime) {
      const [h, min] = t.dueTime.split(':').map(Number) as [number, number];
      const utc = t.tz === 'UTC';
      if (!utc) due.setParameter('tzid', t.tz);
      const wall = { year: y, month: m, day: d, hour: h, minute: min, second: 0, isDate: false };
      due.setValue(ICAL.Time.fromData(wall, utc ? ICAL.Timezone.utcTimezone : undefined));
    } else due.setValue(ICAL.Time.fromData({ year: y, month: m, day: d, isDate: true }));
    c.addProperty(due);
  }
  c.addPropertyWithValue('status', t.completedAt ? 'COMPLETED' : 'NEEDS-ACTION');
  if (t.completedAt) c.addPropertyWithValue('completed', ICAL.Time.fromJSDate(t.completedAt, true));
  const priority = TO_ICAL[t.priority];
  if (priority) c.addPropertyWithValue('priority', priority);
  if (t.parentUid) c.addPropertyWithValue('related-to', t.parentUid);
  if (t.categories.length) {
    const p = new ICAL.Property('categories', c);
    p.setValues([...t.categories]);
    c.addProperty(p);
  }
  if (t.rrule && t.dueDate) c.addPropertyWithValue('rrule', ICAL.Recur.fromString(t.rrule));
  cal.addSubcomponent(c);
  return `${cal.toString()}\r\n`;
}

const clean = (v: unknown, max: number): string =>
  String(v ?? '')
    .replace(/[^\P{Cc}\t\n\r]/gu, '')
    .trim()
    .slice(0, max);

/** A repeat rule Homa's tasks take (daily to yearly), without the RRULE: prefix, or null. */
function taskRepeat(value: unknown): string | null {
  const s = clean(value instanceof ICAL.Recur ? value.toString() : value, ICS_LIMITS.rrule);
  if (!s) return null;
  try {
    return REPEATS.has(String(parseRrule(s).freq)) ? s : null;
  } catch {
    return null;
  }
}

/**
 * The VTODO in a client's PUT body. Times with a TZID keep that zone; UTC times become wall-clock
 * times in `floatingTz`, as do floating ones. Throws ValidationError if there is no VTODO.
 */
export function parseTodo(text: string, options: { floatingTz: string }): ParsedTodo {
  if (new TextEncoder().encode(text).length > ICS_LIMITS.maxBytes) throw new ValidationError('The task is too large');
  let todo: ICAL.Component | null = null;
  try {
    todo = new ICAL.Component(ICAL.parse(text) as unknown as never).getFirstSubcomponent('vtodo');
  } catch (err) {
    throw new ValidationError(`Not a valid iCalendar object: ${(err as Error).message.slice(0, 200)}`);
  }
  if (!todo) throw new ValidationError('Expected a VTODO');

  const uid = clean(todo.getFirstPropertyValue('uid'), ICS_LIMITS.uid);
  if (!uid) throw new ValidationError('The task has no UID');
  let tz = options.floatingTz;
  let dueDate: string | null = null;
  let dueTime: string | null = null;
  const dueProp = todo.getFirstProperty('due');
  const due = dueProp?.getFirstValue() as ICAL.Time | null | undefined;
  if (due) {
    if (due.isDate) dueDate = `${due.year}-${pad(due.month)}-${pad(due.day)}`;
    else {
      const tzid = dueProp?.getParameter('tzid');
      const zone = typeof tzid === 'string' ? zoneForTzid(tzid) : undefined;
      let wall = { year: due.year, month: due.month, day: due.day, hour: due.hour, minute: due.minute };
      if (zone) tz = zone;
      else if (due.zone === ICAL.Timezone.utcTimezone) {
        const z = Temporal.Instant.fromEpochMilliseconds(due.toUnixTime() * 1000).toZonedDateTimeISO(tz);
        wall = { year: z.year, month: z.month, day: z.day, hour: z.hour, minute: z.minute };
      }
      dueDate = `${wall.year}-${pad(wall.month)}-${pad(wall.day)}`;
      dueTime = `${pad(wall.hour)}:${pad(wall.minute)}`;
    }
  }
  const status = String(todo.getFirstPropertyValue('status') ?? '').toUpperCase();
  const related = todo.getAllProperties('related-to').find((p) => {
    const type = p.getParameter('reltype');
    return !type || String(type).toUpperCase() === 'PARENT';
  });
  const categoryProps = todo.getAllProperties('categories');
  return {
    uid,
    title: clean(todo.getFirstPropertyValue('summary'), TASK_LIMITS.title) || 'Untitled',
    notes: clean(todo.getFirstPropertyValue('description'), TASK_LIMITS.notes) || null,
    priority: priorityFromIcal(Number(todo.getFirstPropertyValue('priority') ?? 0)),
    dueDate,
    dueTime,
    tz,
    rrule: dueDate ? taskRepeat(todo.getFirstPropertyValue('rrule')) : null,
    completed: status === 'COMPLETED' || todo.hasProperty('completed'),
    parentUid: related ? clean(related.getFirstValue(), ICS_LIMITS.uid) || null : undefined,
    categories: categoryProps.length
      ? categoryProps
          .flatMap((p) => p.getValues())
          .map((v) => clean(v, TASK_LIMITS.projectName))
          .filter(Boolean)
      : undefined,
  };
}
