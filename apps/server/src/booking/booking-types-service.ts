// The owner's booking types (9c). Bookings go to one of the owner's own writable calendars; a slug is
// unique among the owner's types.

import {
  applyPlacePatch,
  ConflictError,
  DEFAULT_PLANNING_HOURS,
  NotFoundError,
  placeCoords,
  ValidationError,
} from '@homa/core';
import { type Db, type Executor, repo } from '@homa/db';
import type { z } from '@hono/zod-openapi';
import { activeIds, pausedConnectionIds, requireFeature, requireRoom } from '@/billing';
import type { BookingTypeInput, BookingTypePatch } from './schemas';

/** Of the owner's booking pages, the ids the plan still serves (the oldest). */
export const servedTypeIds = async (db: Executor, userId: string): Promise<Set<string>> =>
  activeIds(db, userId, 'bookingTypes', await repo.listOwnedBookingTypes(db, userId));

export const listBookingTypes = (db: Db, userId: string): Promise<repo.BookingTypeRow[]> =>
  repo.listOwnedBookingTypes(db, userId);

async function checkCalendar(db: Executor, userId: string, calendarId: string): Promise<void> {
  const cal = await repo.findOwnedCalendar(db, userId, calendarId);
  const paused = cal?.connectionId && (await pausedConnectionIds(db, userId)).has(cal.connectionId);
  if (!cal || cal.readOnly || paused)
    throw new ValidationError('Pick one of your own calendars that you can add events to');
}

async function checkSlug(db: Executor, userId: string, slug: string, exceptId?: string): Promise<void> {
  if (await repo.bookingSlugTaken(db, userId, slug, exceptId))
    throw new ConflictError('You already have a booking type with that link');
}

export async function createBookingType(
  db: Db,
  userId: string,
  input: z.output<typeof BookingTypeInput>,
): Promise<repo.BookingTypeRow> {
  return db.transaction(async (tx) => {
    await checkCalendar(tx, userId, input.calendarId);
    await checkSlug(tx, userId, input.slug);
    await requireRoom(tx, userId, 'bookingTypes', (await repo.listOwnedBookingTypes(tx, userId)).length);
    if (input.requiresApproval) await requireFeature(tx, userId, 'bookingApproval');
    const hours = input.hours ?? (await repo.findSettings(tx, userId))?.planningHours ?? DEFAULT_PLANNING_HOURS;
    return repo.insertBookingType(tx, {
      ...input,
      hours,
      userId,
      ...placeCoords(input.location ?? null, input.locationLat, input.locationLng),
    });
  });
}

export async function updateBookingType(
  db: Db,
  userId: string,
  id: string,
  patch: z.output<typeof BookingTypePatch>,
): Promise<repo.BookingTypeRow> {
  return db.transaction(async (tx) => {
    if (patch.calendarId) await checkCalendar(tx, userId, patch.calendarId);
    if (patch.slug) await checkSlug(tx, userId, patch.slug, id);
    const current = await repo.findOwnedBookingType(tx, userId, id);
    if (!current) throw new NotFoundError();
    if (patch.requiresApproval && !current.requiresApproval) await requireFeature(tx, userId, 'bookingApproval');
    const placed =
      patch.location !== undefined || patch.locationLat !== undefined || patch.locationLng !== undefined
        ? applyPlacePatch(
            { location: current.location, locationLat: current.locationLat, locationLng: current.locationLng },
            patch,
          )
        : {};
    const row = Object.keys(patch).length
      ? await repo.updateOwnedBookingType(tx, userId, id, { ...patch, ...placed })
      : current;
    if (!row) throw new NotFoundError();
    return row;
  });
}

/** Deletes a type with no upcoming bookings (409 otherwise: cancel them first, so guests are told). */
export async function deleteBookingType(db: Db, userId: string, id: string, now: Date = new Date()): Promise<void> {
  await db.transaction(async (tx) => {
    // Under the bookings lock, so no booking slips in between the check and the delete.
    await repo.lockBookingOwner(tx, userId);
    if (!(await repo.findOwnedBookingType(tx, userId, id))) throw new NotFoundError();
    if (await repo.hasUpcomingBookings(tx, id, now)) throw new ConflictError('Cancel its upcoming bookings first');
    await repo.deleteOwnedBookingType(tx, userId, id);
  });
}
