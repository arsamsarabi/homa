// Bookings (9c): the public page's slots, booking, the owner's Approve, Decline and Cancel, the
// guest's cancel link and the expiry job. Booking re-checks the slot under a per-owner advisory
// lock against fresh availability (6c: every calendar, routine sessions, poll holds and pending
// bookings), so two guests racing for one time get one booking and one 409. A pending booking is a
// tentative hold (repo.listHolds) until the owner answers, or the job expires it after 48 hours.
// Emails go out after the transaction commits; a failed email is logged and never fails the request.

import {
  type BookingRules,
  bookableSlots,
  ConflictError,
  type Interval,
  NotFoundError,
  serializeEvent,
  slotsByDay,
  ValidationError,
} from '@homa/core';
import { type Db, type Executor, repo } from '@homa/db';
import { calendarAccess } from '@/calendar/access';
import { getAvailability } from '@/calendar/availability-service';
import { createEvent, deleteEvent } from '@/calendar/events-service';
import type { EmailLanguage } from '@/email/layout';
import { errorFields, log } from '@/log';
import { type Mail, notify } from '@/reminders';
import { servedTypeIds } from './booking-types-service';
import { bookingWhen, type GuestMailKind, guestBookingEmail, type OwnerMailKind, ownerBookingEmail } from './emails';
import {
  answerUrls,
  bookingPageUrl,
  cancelUrl,
  hashCancelToken,
  looksLikeCancelToken,
  newCancelToken,
  PENDING_TTL_MS,
  readAnswerToken,
} from './links';

const MINUTE = 60_000;
/** The widest range the public page may ask slots for. */
export const MAX_SLOT_DAYS = 42;

export type BookingMail = { send: (m: Mail) => Promise<void>; appUrl: string; secret?: string };

const rulesOf = (t: repo.BookingTypeRow): BookingRules => ({
  durationMinutes: t.durationMinutes,
  hours: t.hours,
  bufferBefore: t.bufferBefore,
  bufferAfter: t.bufferAfter,
  minNoticeMinutes: t.minNoticeMinutes,
  maxDaysAhead: t.maxDaysAhead,
});

const lang = (l: string | undefined): EmailLanguage => (l === 'fa' ? 'fa' : 'en');

async function ownerBusy(
  db: Executor,
  t: repo.BookingTypeRow,
  from: Date,
  to: Date,
  exceptBookingId?: string,
): Promise<Interval[]> {
  const a = await getAvailability(db, t.userId, { from, to, userIds: [t.userId], exceptBookingId });
  return a.people[0]?.busy ?? [];
}

/** Whether `start` is offered, given `busy` (none: is it on the type's grid at all?). */
const offered = (t: repo.BookingTypeRow, busy: readonly Interval[], start: Date, now: Date): boolean =>
  bookableSlots({ rules: rulesOf(t), busy, range: { from: start, to: new Date(start.getTime() + 1) }, tz: t.tz, now })
    .length > 0;

/** An enabled type at /b/{username}/{slug}; anything else is a 404. */
export async function publicType(
  db: Executor,
  username: string,
  slug: string,
): Promise<{ type: repo.BookingTypeRow; ownerName: string }> {
  const found = await repo.findPublicBookingType(db, username, slug);
  if (!found) throw new NotFoundError();
  // A page over the owner's plan looks like no page at all.
  if (!(await servedTypeIds(db, found.type.userId)).has(found.type.id)) throw new NotFoundError();
  // Nor can a page take bookings into a paused calendar.
  if ((await calendarAccess(db, found.type.userId, found.type.calendarId))?.paused) throw new NotFoundError();
  return found;
}

/** Free start times between two dates (inclusive) in the guest's zone, by date there. */
export async function publicSlots(
  db: Db,
  username: string,
  slug: string,
  q: { from: string; to: string; tz: string },
  now: Date = new Date(),
): Promise<{ tz: string; days: { date: string; slots: Date[] }[] }> {
  const { type } = await publicType(db, username, slug);
  const fromDay = Temporal.PlainDate.from(q.from);
  const toDay = Temporal.PlainDate.from(q.to);
  if (fromDay.until(toDay).days > MAX_SLOT_DAYS) throw new ValidationError(`Ask for at most ${MAX_SLOT_DAYS} days`);
  const from = new Date(fromDay.toZonedDateTime(q.tz).epochMilliseconds);
  const to = new Date(toDay.add({ days: 1 }).toZonedDateTime(q.tz).epochMilliseconds);
  // Only the part of the range the notice and days ahead allow needs busy time.
  const lo = Math.max(from.getTime(), now.getTime() + type.minNoticeMinutes * MINUTE);
  const hi = Math.min(to.getTime(), now.getTime() + type.maxDaysAhead * 86_400_000);
  if (lo >= hi) return { tz: q.tz, days: [] };
  const busy = await ownerBusy(
    db,
    type,
    new Date(lo - type.bufferBefore * MINUTE),
    new Date(hi + (type.durationMinutes + type.bufferAfter) * MINUTE),
  );
  const slots = bookableSlots({ rules: rulesOf(type), busy, range: { from, to }, tz: type.tz, now });
  return { tz: q.tz, days: slotsByDay(slots, q.tz) };
}

const EVENT_TEXT = {
  en: { title: (t: string, g: string): string => `${t} with ${g}`, by: 'Booked by', note: 'Note' },
  fa: { title: (t: string, g: string): string => `${t} با ${g}`, by: 'رزرو از طرف', note: 'یادداشت' },
} as const;

const NOTICE = {
  en: {
    booked: (g: string, t: string): string => `${g} booked ${t}`,
    requested: (g: string, t: string): string => `${g} asks to book ${t}. Approve or decline it in Booking`,
    cancelled: (g: string, t: string): string => `${g} cancelled ${t}`,
  },
  fa: {
    booked: (g: string, t: string): string => `${g} ${t} را رزرو کرد`,
    requested: (g: string, t: string): string => `${g} می‌خواهد ${t} را رزرو کند. در رزرو تأیید یا رد کنید`,
    cancelled: (g: string, t: string): string => `${g} ${t} را لغو کرد`,
  },
} as const;

/** The owner's event for a confirmed booking: "30-min call with Sara", the guest's email and note. */
async function bookingEvent(tx: Executor, t: repo.BookingTypeRow, b: repo.BookingRow): Promise<string> {
  const w = EVENT_TEXT[lang((await repo.findRecipient(tx, t.userId))?.language)];
  const description = [`${w.by}: ${b.guestName} <${b.guestEmail}>`, ...(b.note ? [`${w.note}: ${b.note}`] : [])].join(
    '\n\n',
  );
  const e = await createEvent(
    tx,
    t.userId,
    {
      calendarId: t.calendarId,
      summary: w.title(t.title, b.guestName),
      description,
      location: t.location,
      locationLat: t.locationLat,
      locationLng: t.locationLng,
      start: b.startAt,
      end: b.endAt,
      allDay: false,
      tz: t.tz,
      rrule: null,
    },
    [],
    { source: 'booking' },
  );
  return e.id;
}

/** Deletes the booking's event, if it still has one. */
async function dropEvent(tx: Executor, t: repo.BookingTypeRow, b: repo.BookingRow): Promise<void> {
  if (b.eventId && (await repo.findEvent(tx, b.eventId)))
    await deleteEvent(tx, t.userId, b.eventId, 'all', undefined, true);
}

async function notifyOwner(
  tx: Executor,
  t: repo.BookingTypeRow,
  b: repo.BookingRow,
  kind: keyof (typeof NOTICE)['en'],
  now: Date,
): Promise<void> {
  const to = await repo.findRecipient(tx, t.userId);
  await notify(
    tx,
    [
      {
        ownerUserId: t.userId,
        // A cancelled booking's event is gone.
        eventId: kind === 'booked' ? b.eventId : null,
        title: NOTICE[lang(to?.language)][kind](b.guestName, t.title),
        occurrenceStart: b.startAt,
        fireAt: now,
        dedupeKey: `booking:${b.id}:${kind}`,
      },
    ],
    now,
  );
}

const icsFor = (t: repo.BookingTypeRow, b: repo.BookingRow, summary: string): string =>
  serializeEvent({
    uid: `booking-${b.id}@homa`,
    summary,
    description: t.description,
    location: t.location,
    startAt: b.startAt,
    endAt: b.endAt,
    allDay: false,
    tz: t.tz,
    rrule: null,
    exdates: [],
    rdates: [],
  });

async function send(mail: BookingMail, m: Mail, bookingId: string): Promise<void> {
  await mail.send(m).catch((err: unknown) => log.warn('booking email failed', { bookingId, ...errorFields(err) }));
}

/** Emails the guest. `cancelToken` adds the cancel link; otherwise expired and cancelled get "Book again". */
async function mailGuest(
  db: Executor,
  mail: BookingMail | undefined,
  t: repo.BookingTypeRow,
  b: repo.BookingRow,
  kind: GuestMailKind,
  cancelToken?: string,
): Promise<void> {
  if (!mail) return;
  const language = lang(b.guestLanguage);
  const owner = (await repo.userNames(db, [t.userId])).get(t.userId) ?? '';
  const username = await repo.findUsername(db, t.userId);
  const again = kind === 'expired' || kind === 'cancelled' || kind === 'declined';
  const link = cancelToken
    ? cancelUrl(mail.appUrl, cancelToken)
    : again && username && t.enabled
      ? bookingPageUrl(mail.appUrl, username, t.slug)
      : undefined;
  const confirmed = kind === 'booked' || kind === 'approved';
  const vars = {
    title: t.title,
    owner,
    guest: b.guestName,
    email: b.guestEmail,
    when: bookingWhen(b.startAt, language, b.guestTz),
    // Never echo what a guest typed back to the address they gave: booking would relay their text.
    note: null,
  };
  await send(
    mail,
    guestBookingEmail({
      language,
      kind,
      to: b.guestEmail,
      vars,
      appUrl: mail.appUrl,
      link,
      ...(confirmed && { ics: icsFor(t, b, `${t.title} – ${owner}`) }),
    }),
    b.id,
  );
}

async function mailOwner(
  db: Executor,
  mail: BookingMail | undefined,
  t: repo.BookingTypeRow,
  b: repo.BookingRow,
  kind: OwnerMailKind,
): Promise<void> {
  const to = await repo.findRecipient(db, t.userId);
  if (!mail || !to) return;
  const language = lang(to.language);
  const vars = {
    title: t.title,
    owner: '',
    guest: b.guestName,
    email: b.guestEmail,
    when: bookingWhen(b.startAt, language, to.homeTz ?? t.tz),
    note: b.note,
  };
  const answer =
    kind === 'requested' && mail.secret ? answerUrls(mail.secret, mail.appUrl, b.id, b.createdAt) : undefined;
  await send(
    mail,
    ownerBookingEmail({
      language,
      kind,
      to: to.email,
      vars,
      appUrl: mail.appUrl,
      answer,
      ...(kind === 'booked' && { ics: icsFor(t, b, EVENT_TEXT[language].title(t.title, b.guestName)) }),
    }),
    b.id,
  );
}

export type BookInput = { start: Date; name: string; email: string; note?: string; tz: string };

/**
 * Books `start` for a guest: confirmed (with an event in the owner's calendar) or, when the type asks
 * for approval, pending. A time that isn't on the type's grid is a 400; one that was just taken a 409.
 */
export async function book(
  db: Db,
  username: string,
  slug: string,
  input: BookInput,
  ctx: { language: EmailLanguage; mail?: BookingMail; now?: Date },
): Promise<repo.BookingRow> {
  const now = ctx.now ?? new Date();
  const { type } = await publicType(db, username, slug);
  if (!offered(type, [], input.start, now)) throw new ValidationError('That time is not one of the bookable times');
  const end = new Date(input.start.getTime() + type.durationMinutes * MINUTE);
  const cancel = newCancelToken();
  const booking = await db.transaction(async (tx) => {
    await repo.lockBookingOwner(tx, type.userId);
    const busy = await ownerBusy(
      tx,
      type,
      new Date(input.start.getTime() - type.bufferBefore * MINUTE),
      new Date(end.getTime() + type.bufferAfter * MINUTE),
    );
    if (!offered(type, busy, input.start, now)) throw new ConflictError('That time was just taken. Pick another.');
    const row = await repo.insertBooking(tx, {
      bookingTypeId: type.id,
      guestName: input.name,
      guestEmail: input.email.toLowerCase(),
      guestTz: input.tz,
      guestLanguage: ctx.language,
      note: input.note || null,
      startAt: input.start,
      endAt: end,
      status: type.requiresApproval ? 'pending' : 'confirmed',
      cancelTokenHash: cancel.hash,
      createdAt: now,
    });
    if (type.requiresApproval) {
      await notifyOwner(tx, type, row, 'requested', now);
      return row;
    }
    const eventId = await bookingEvent(tx, type, row);
    const confirmed = (await repo.moveBooking(tx, row.id, ['confirmed'], { eventId })) ?? row;
    await notifyOwner(tx, type, confirmed, 'booked', now);
    return confirmed;
  });
  await mailGuest(db, ctx.mail, type, booking, type.requiresApproval ? 'requested' : 'booked', cancel.token);
  await mailOwner(db, ctx.mail, type, booking, type.requiresApproval ? 'requested' : 'booked');
  return booking;
}

/** The owner's pending and confirmed bookings that haven't ended. */
export const listBookings = (db: Db, userId: string, now: Date = new Date()): Promise<repo.BookingWithType[]> =>
  repo.listUpcomingBookings(db, userId, now);

async function ownedBooking(db: Executor, userId: string, id: string): Promise<repo.BookingWithType> {
  const found = await repo.findBookingWithType(db, id);
  if (!found || found.type.userId !== userId) throw new NotFoundError();
  return found;
}

/**
 * Approves or declines a pending booking; null when it isn't pending any more. Approving makes the
 * event and emails the guest a new cancel link (the one from the request stops working).
 */
async function answer(
  db: Db,
  found: repo.BookingWithType,
  action: 'approve' | 'decline',
  mail: BookingMail | undefined,
  now: Date,
): Promise<repo.BookingRow | null> {
  const { type } = found;
  const cancel = newCancelToken();
  const moved = await db.transaction(async (tx) => {
    await repo.lockBookingOwner(tx, type.userId);
    const fresh = await repo.findBookingWithType(tx, found.booking.id);
    if (fresh?.booking.status !== 'pending') return null;
    if (action === 'decline')
      return repo.moveBooking(tx, fresh.booking.id, ['pending'], { status: 'declined', decidedAt: now });
    // The calendar may have filled since the request: approving then would double-book.
    const b = fresh.booking;
    const from = new Date(b.startAt.getTime() - type.bufferBefore * MINUTE);
    const to = new Date(b.endAt.getTime() + type.bufferAfter * MINUTE);
    const busy = await ownerBusy(tx, type, from, to, b.id);
    if (busy.some((i) => i.start < to && i.end > from))
      throw new ConflictError('That time is no longer free. Decline the request, or free the time first.');
    const eventId = await bookingEvent(tx, type, fresh.booking);
    return repo.moveBooking(tx, fresh.booking.id, ['pending'], {
      status: 'confirmed',
      eventId,
      decidedAt: now,
      cancelTokenHash: cancel.hash,
    });
  });
  if (!moved) return null;
  if (action === 'approve') await mailGuest(db, mail, type, moved, 'approved', cancel.token);
  else await mailGuest(db, mail, type, moved, 'declined');
  return moved;
}

/** The owner approves or declines a pending booking (a 409 once it isn't pending). */
export async function answerBooking(
  db: Db,
  userId: string,
  id: string,
  action: 'approve' | 'decline',
  mail?: BookingMail,
  now: Date = new Date(),
): Promise<repo.BookingWithType> {
  const found = await ownedBooking(db, userId, id);
  const moved = await answer(db, found, action, mail, now);
  if (!moved) throw new ConflictError('This booking was already answered or cancelled');
  return { booking: moved, type: found.type };
}

/**
 * Cancels a pending or confirmed booking, deleting its event; null when it was neither. `found` may
 * be stale (read before the lock): the event comes from the row as cancelled.
 */
export async function cancel(
  db: Db,
  found: repo.BookingWithType,
  now: Date,
  by: 'owner' | 'guest',
): Promise<repo.BookingRow | null> {
  const { type } = found;
  return db.transaction(async (tx) => {
    await repo.lockBookingOwner(tx, type.userId);
    const moved = await repo.moveBooking(tx, found.booking.id, ['pending', 'confirmed'], {
      status: 'cancelled',
      decidedAt: now,
    });
    if (!moved) return null;
    await dropEvent(tx, type, moved);
    if (by === 'guest') await notifyOwner(tx, type, moved, 'cancelled', now);
    return moved;
  });
}

/** The owner cancels a booking: its event goes, and the guest is emailed. */
export async function cancelBooking(
  db: Db,
  userId: string,
  id: string,
  mail?: BookingMail,
  now: Date = new Date(),
): Promise<repo.BookingWithType> {
  const found = await ownedBooking(db, userId, id);
  const moved = await cancel(db, found, now, 'owner');
  if (!moved) throw new ConflictError('This booking is already over');
  await mailGuest(db, mail, found.type, moved, 'cancelled');
  return { booking: moved, type: found.type };
}

export type LinkAbout = { title: string; when: string; language: EmailLanguage };
export type CancelLinkAnswer = { result: 'invalid' } | ({ result: 'used' | 'confirm' | 'cancelled' } & LinkAbout);

/** The guest's cancel link: `apply` false only says what it would cancel (the GET page). */
export async function cancelFromLink(
  db: Db,
  token: string,
  apply: boolean,
  mail?: BookingMail,
  now: Date = new Date(),
): Promise<CancelLinkAnswer> {
  const found = looksLikeCancelToken(token)
    ? await repo.findBookingByCancelHash(db, hashCancelToken(token))
    : undefined;
  if (!found) return { result: 'invalid' };
  const { booking: b, type } = found;
  const language = lang(b.guestLanguage);
  const about = { title: type.title, when: bookingWhen(b.startAt, language, b.guestTz), language };
  if (b.status !== 'pending' && b.status !== 'confirmed') return { result: 'used', ...about };
  if (!apply) return { result: 'confirm', ...about };
  const moved = await cancel(db, found, now, 'guest');
  if (!moved) return { result: 'used', ...about };
  await mailGuest(db, mail, type, moved, 'youCancelled');
  await mailOwner(db, mail, type, moved, 'cancelled');
  return { result: 'cancelled', ...about };
}

export type AnswerLinkAnswer =
  | { result: 'invalid' }
  | ({ result: 'expired' | 'used' | 'confirm' | 'answered' | 'clash' } & LinkAbout & { guest: string });

/** The owner's signed Approve or Decline link from the request email. */
export async function answerFromLink(
  db: Db,
  secret: string,
  token: string,
  action: 'approve' | 'decline',
  apply: boolean,
  mail?: BookingMail,
  now: Date = new Date(),
): Promise<AnswerLinkAnswer> {
  const link = readAnswerToken(secret, token);
  const found = link && (await repo.findBookingWithType(db, link.bookingId));
  if (!link || !found) return { result: 'invalid' };
  const to = await repo.findRecipient(db, found.type.userId);
  const language = lang(to?.language);
  const about = {
    title: found.type.title,
    guest: found.booking.guestName,
    when: bookingWhen(found.booking.startAt, language, to?.homeTz ?? found.type.tz),
    language,
  };
  if (found.booking.status !== 'pending') return { result: 'used', ...about };
  if (link.expiresAt <= now) return { result: 'expired', ...about };
  if (!apply) return { result: 'confirm', ...about };
  try {
    return { result: (await answer(db, found, action, mail, now)) ? 'answered' : 'used', ...about };
  } catch (err) {
    if (err instanceof ConflictError) return { result: 'clash', ...about };
    throw err;
  }
}

/** The expiry job: pending bookings older than 48 hours lapse, freeing the time; guests are emailed. */
export async function expirePendingBookings(
  db: Db,
  mail?: BookingMail,
  now: Date = new Date(),
): Promise<{ expired: number }> {
  let expired = 0;
  for (const found of await repo.listPendingBefore(db, new Date(now.getTime() - PENDING_TTL_MS))) {
    const moved = await repo.moveBooking(db, found.booking.id, ['pending'], { status: 'expired', decidedAt: now });
    if (!moved) continue;
    expired++;
    await mailGuest(db, mail, found.type, moved, 'expired');
  }
  return { expired };
}
