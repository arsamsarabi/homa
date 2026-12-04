// Booking types, bookings and usernames (9c). Access checks live in the service: functions named
// "owned" filter by owner, the others trust the ids they get.
import { and, asc, eq, gt, inArray, isNull, lt, lte, ne, sql } from 'drizzle-orm';
import type { Executor } from '../client';
import { type BookingStatus, bookings, bookingTypes, users } from '../schema';

export type BookingTypeRow = typeof bookingTypes.$inferSelect;
export type NewBookingType = typeof bookingTypes.$inferInsert;
export type BookingTypeValues = Partial<Omit<NewBookingType, 'id' | 'userId' | 'createdAt' | 'updatedAt'>>;
export type BookingRow = typeof bookings.$inferSelect;
export type NewBooking = typeof bookings.$inferInsert;

export const listOwnedBookingTypes = (db: Executor, userId: string): Promise<BookingTypeRow[]> =>
  db.select().from(bookingTypes).where(eq(bookingTypes.userId, userId)).orderBy(asc(bookingTypes.createdAt));

export async function findOwnedBookingType(
  db: Executor,
  userId: string,
  id: string,
): Promise<BookingTypeRow | undefined> {
  const [row] = await db
    .select()
    .from(bookingTypes)
    .where(and(eq(bookingTypes.id, id), eq(bookingTypes.userId, userId)));
  return row;
}

export async function findBookingType(db: Executor, id: string): Promise<BookingTypeRow | undefined> {
  const [row] = await db.select().from(bookingTypes).where(eq(bookingTypes.id, id));
  return row;
}

/** Whether another of the user's types has this slug. */
export async function bookingSlugTaken(
  db: Executor,
  userId: string,
  slug: string,
  exceptId?: string,
): Promise<boolean> {
  const [row] = await db
    .select({ id: bookingTypes.id })
    .from(bookingTypes)
    .where(
      and(
        eq(bookingTypes.userId, userId),
        eq(bookingTypes.slug, slug),
        exceptId ? ne(bookingTypes.id, exceptId) : undefined,
      ),
    );
  return Boolean(row);
}

export async function insertBookingType(db: Executor, values: NewBookingType): Promise<BookingTypeRow> {
  const [row] = await db.insert(bookingTypes).values(values).returning();
  if (!row) throw new Error('insert returned no row');
  return row;
}

export async function updateOwnedBookingType(
  db: Executor,
  userId: string,
  id: string,
  values: BookingTypeValues,
): Promise<BookingTypeRow | undefined> {
  const [row] = await db
    .update(bookingTypes)
    .set(values)
    .where(and(eq(bookingTypes.id, id), eq(bookingTypes.userId, userId)))
    .returning();
  return row;
}

/** Whether the type has a pending or confirmed booking that hasn't ended. */
export async function hasUpcomingBookings(db: Executor, bookingTypeId: string, now: Date): Promise<boolean> {
  const [row] = await db
    .select({ id: bookings.id })
    .from(bookings)
    .where(
      and(
        eq(bookings.bookingTypeId, bookingTypeId),
        inArray(bookings.status, ['pending', 'confirmed']),
        gt(bookings.endAt, now),
      ),
    )
    .limit(1);
  return Boolean(row);
}

/** Deletes the type and (by cascade) its bookings; their events stay. */
export async function deleteOwnedBookingType(db: Executor, userId: string, id: string): Promise<boolean> {
  const rows = await db
    .delete(bookingTypes)
    .where(and(eq(bookingTypes.id, id), eq(bookingTypes.userId, userId)))
    .returning({ id: bookingTypes.id });
  return rows.length > 0;
}

/** An enabled type by its public address, with its owner's name. */
export async function findPublicBookingType(
  db: Executor,
  username: string,
  slug: string,
): Promise<{ type: BookingTypeRow; ownerName: string } | undefined> {
  const [row] = await db
    .select({ type: bookingTypes, ownerName: users.name })
    .from(bookingTypes)
    .innerJoin(users, eq(users.id, bookingTypes.userId))
    .where(
      and(
        eq(users.username, username),
        eq(bookingTypes.slug, slug),
        eq(bookingTypes.enabled, true),
        eq(users.banned, false),
      ),
    );
  return row;
}

/**
 * Holds the owner's bookings until the transaction ends, so two bookings (of any of their types,
 * which share their calendars) run one after the other.
 */
export async function lockBookingOwner(tx: Executor, userId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`bookings:${userId}`}))`);
}

export async function insertBooking(db: Executor, values: NewBooking): Promise<BookingRow> {
  const [row] = await db.insert(bookings).values(values).returning();
  if (!row) throw new Error('insert returned no row');
  return row;
}

export type BookingWithType = { booking: BookingRow; type: BookingTypeRow };

export async function findBookingWithType(db: Executor, id: string): Promise<BookingWithType | undefined> {
  const [row] = await db
    .select({ booking: bookings, type: bookingTypes })
    .from(bookings)
    .innerJoin(bookingTypes, eq(bookingTypes.id, bookings.bookingTypeId))
    .where(eq(bookings.id, id));
  return row;
}

export async function findBookingByCancelHash(db: Executor, hash: string): Promise<BookingWithType | undefined> {
  const [row] = await db
    .select({ booking: bookings, type: bookingTypes })
    .from(bookings)
    .innerJoin(bookingTypes, eq(bookingTypes.id, bookings.bookingTypeId))
    .where(eq(bookings.cancelTokenHash, hash));
  return row;
}

/** Moves the booking on from one of `from`; undefined when it was in another status (someone was first). */
export async function moveBooking(
  db: Executor,
  id: string,
  from: readonly BookingStatus[],
  values: Partial<Pick<BookingRow, 'status' | 'eventId' | 'decidedAt' | 'cancelTokenHash'>>,
): Promise<BookingRow | undefined> {
  const [row] = await db
    .update(bookings)
    .set(values)
    .where(and(eq(bookings.id, id), inArray(bookings.status, [...from])))
    .returning();
  return row;
}

/** The owner's pending and confirmed bookings that haven't ended, soonest first. */
export const listUpcomingBookings = (db: Executor, userId: string, now: Date): Promise<BookingWithType[]> =>
  db
    .select({ booking: bookings, type: bookingTypes })
    .from(bookings)
    .innerJoin(bookingTypes, eq(bookingTypes.id, bookings.bookingTypeId))
    .where(
      and(eq(bookingTypes.userId, userId), inArray(bookings.status, ['pending', 'confirmed']), gt(bookings.endAt, now)),
    )
    .orderBy(asc(bookings.startAt))
    .limit(200);

/** Pending bookings made at or before `before`. */
export const listPendingBefore = (db: Executor, before: Date): Promise<BookingWithType[]> =>
  db
    .select({ booking: bookings, type: bookingTypes })
    .from(bookings)
    .innerJoin(bookingTypes, eq(bookingTypes.id, bookings.bookingTypeId))
    .where(and(eq(bookings.status, 'pending'), lte(bookings.createdAt, before)));

export type PendingBookingHold = { userId: string; bookingId: string; title: string; start: Date; end: Date };

/** These users' pending bookings overlapping [from, to): tentative blocks until answered. */
export const listPendingBookingHolds = (
  db: Executor,
  userIds: readonly string[],
  from: Date,
  to: Date,
): Promise<PendingBookingHold[]> =>
  userIds.length
    ? db
        .select({
          userId: bookingTypes.userId,
          bookingId: bookings.id,
          title: sql<string>`${bookingTypes.title} || ' · ' || ${bookings.guestName}`,
          start: bookings.startAt,
          end: bookings.endAt,
        })
        .from(bookings)
        .innerJoin(bookingTypes, eq(bookingTypes.id, bookings.bookingTypeId))
        .where(
          and(
            eq(bookings.status, 'pending'),
            inArray(bookingTypes.userId, [...userIds]),
            lt(bookings.startAt, to),
            gt(bookings.endAt, from),
          ),
        )
    : Promise.resolve([]);

export async function usernameTaken(db: Executor, username: string, exceptUserId?: string): Promise<boolean> {
  const [row] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.username, username), exceptUserId ? ne(users.id, exceptUserId) : undefined));
  return Boolean(row);
}

/** Sets the username when the user has none yet; false when they already had one. */
export async function setUsernameIfUnset(db: Executor, userId: string, username: string): Promise<boolean> {
  const rows = await db
    .update(users)
    .set({ username })
    .where(and(eq(users.id, userId), isNull(users.username)))
    .returning({ id: users.id });
  return rows.length > 0;
}

export async function findUsername(db: Executor, userId: string): Promise<string | null> {
  const [row] = await db.select({ username: users.username }).from(users).where(eq(users.id, userId));
  return row?.username ?? null;
}
