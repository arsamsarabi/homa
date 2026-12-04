// Polls, their slots, participants, answers and the events they made. Access checks live in the
// service: these functions trust the ids they get.
import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  notInArray,
  or,
  type SQL,
  sql,
} from 'drizzle-orm';
import type { Executor } from '../client';
import { pollAnswers, pollEvents, pollMarks, pollParticipants, pollSlots, polls, users } from '../schema';
import { listPendingBookingHolds } from './booking';

export type PollRow = typeof polls.$inferSelect;
export type NewPoll = typeof polls.$inferInsert;
export type PollColumns = Partial<Omit<NewPoll, 'id' | 'organizerUserId' | 'createdAt' | 'updatedAt'>>;
export type PollSlotRow = typeof pollSlots.$inferSelect;
export type PollParticipantRow = typeof pollParticipants.$inferSelect & { name: string; email: string | null };
export type PollAnswerRow = typeof pollAnswers.$inferSelect;
export type PollMarkRow = typeof pollMarks.$inferSelect;
export type PollEventRow = typeof pollEvents.$inferSelect;

export async function insertPoll(db: Executor, values: NewPoll): Promise<PollRow> {
  const [row] = await db.insert(polls).values(values).returning();
  if (!row) throw new Error('insert returned no poll');
  return row;
}

export async function findPoll(db: Executor, id: string): Promise<PollRow | undefined> {
  const [row] = await db.select().from(polls).where(eq(polls.id, id));
  return row;
}

/** The poll, locked for update: status changes and answers run one at a time per poll. */
export async function lockPoll(db: Executor, id: string): Promise<PollRow | undefined> {
  const [row] = await db.select().from(polls).where(eq(polls.id, id)).for('update');
  return row;
}

export async function updatePoll(db: Executor, id: string, columns: PollColumns): Promise<void> {
  // updatedAt keeps the set non-empty when only the people or slots changed.
  await db
    .update(polls)
    .set({ ...columns, updatedAt: new Date() })
    .where(eq(polls.id, id));
}

export async function deletePoll(db: Executor, id: string): Promise<void> {
  await db.delete(polls).where(eq(polls.id, id));
}

export async function countOpenPolls(db: Executor, organizerUserId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(polls)
    .where(and(eq(polls.organizerUserId, organizerUserId), inArray(polls.status, ['draft', 'open', 'closed'])));
  return row?.n ?? 0;
}

/** Polls the user organizes or takes part in, newest first. */
export async function listPollsFor(db: Executor, userId: string): Promise<PollRow[]> {
  const mine = db
    .select({ id: pollParticipants.pollId })
    .from(pollParticipants)
    .where(eq(pollParticipants.userId, userId));
  return db
    .select()
    .from(polls)
    .where(or(eq(polls.organizerUserId, userId), inArray(polls.id, mine)))
    .orderBy(desc(polls.createdAt));
}

export const listSlots = (db: Executor, pollIds: readonly string[]): Promise<PollSlotRow[]> =>
  pollIds.length
    ? db
        .select()
        .from(pollSlots)
        .where(inArray(pollSlots.pollId, [...pollIds]))
        .orderBy(asc(pollSlots.startAt))
    : Promise.resolve([]);

/** Makes the poll's slots exactly `wanted`: keeps those with the same start, removes the rest (and their answers). */
export async function setSlots(
  db: Executor,
  pollId: string,
  wanted: readonly { start: Date; end: Date }[],
): Promise<void> {
  const starts = wanted.map((w) => w.start);
  await db
    .delete(pollSlots)
    .where(and(eq(pollSlots.pollId, pollId), starts.length ? notInArray(pollSlots.startAt, starts) : undefined));
  if (wanted.length)
    await db
      .insert(pollSlots)
      .values(wanted.map((w) => ({ pollId, startAt: w.start, endAt: w.end })))
      .onConflictDoUpdate({ target: [pollSlots.pollId, pollSlots.startAt], set: { endAt: sql`excluded.end_at` } });
}

const participantName: SQL<string> = sql<string>`coalesce(${users.name}, ${pollParticipants.guestName}, split_part(${pollParticipants.guestEmail}, '@', 1), '')`;

/** Members and guests of these polls, by name. A guest's name falls back to their address's local part. */
export const listParticipants = (db: Executor, pollIds: readonly string[]): Promise<PollParticipantRow[]> =>
  pollIds.length
    ? db
        .select({
          id: pollParticipants.id,
          pollId: pollParticipants.pollId,
          userId: pollParticipants.userId,
          guestEmail: pollParticipants.guestEmail,
          guestName: pollParticipants.guestName,
          linkVersion: pollParticipants.linkVersion,
          required: pollParticipants.required,
          holds: pollParticipants.holds,
          respondedAt: pollParticipants.respondedAt,
          name: participantName,
          email: sql<string | null>`coalesce(${users.email}, ${pollParticipants.guestEmail})`,
        })
        .from(pollParticipants)
        .leftJoin(users, eq(users.id, pollParticipants.userId))
        .where(inArray(pollParticipants.pollId, [...pollIds]))
        .orderBy(asc(participantName))
    : Promise.resolve([]);

/** Makes the poll's members exactly `wanted`, keeping the answers of those who stay. Guests are untouched. */
export async function setParticipants(
  db: Executor,
  pollId: string,
  wanted: readonly { userId: string; required: boolean }[],
): Promise<void> {
  const ids = wanted.map((w) => w.userId);
  await db
    .delete(pollParticipants)
    .where(
      and(
        eq(pollParticipants.pollId, pollId),
        isNotNull(pollParticipants.userId),
        ids.length ? notInArray(pollParticipants.userId, ids) : undefined,
      ),
    );
  if (wanted.length)
    await db
      .insert(pollParticipants)
      .values(wanted.map((w) => ({ pollId, userId: w.userId, required: w.required })))
      .onConflictDoUpdate({
        target: [pollParticipants.pollId, pollParticipants.userId],
        set: { required: sql`excluded.required` },
      });
}

type ParticipantRow = typeof pollParticipants.$inferSelect;

/**
 * Updates `required` on the poll's guests in `keep` and invites the new addresses in `add`. Never
 * deletes a guest (one may have joined by the share link meanwhile): see `removeGuests`. Returns the rows it added.
 */
export async function setGuests(
  db: Executor,
  pollId: string,
  keep: readonly { id: string; required: boolean }[],
  add: readonly { email: string; required: boolean }[],
): Promise<ParticipantRow[]> {
  for (const k of keep)
    await db
      .update(pollParticipants)
      .set({ required: k.required })
      .where(and(eq(pollParticipants.id, k.id), eq(pollParticipants.pollId, pollId), isNull(pollParticipants.userId)));
  if (!add.length) return [];
  return db
    .insert(pollParticipants)
    .values(add.map((a) => ({ pollId, guestEmail: a.email.toLowerCase(), required: a.required, linkVersion: 1 })))
    .onConflictDoNothing()
    .returning();
}

/** Deletes these guests of the poll, answers and all; ids that aren't its guests are ignored. */
export async function removeGuests(db: Executor, pollId: string, ids: readonly string[]): Promise<void> {
  if (!ids.length) return;
  await db
    .delete(pollParticipants)
    .where(
      and(eq(pollParticipants.pollId, pollId), isNull(pollParticipants.userId), inArray(pollParticipants.id, [...ids])),
    );
}

/** A guest who joined through the share link (or was added one at a time). */
export async function insertGuest(
  db: Executor,
  values: { pollId: string; guestName: string; guestEmail: string | null },
): Promise<ParticipantRow> {
  const [row] = await db
    .insert(pollParticipants)
    .values({ ...values, guestEmail: values.guestEmail?.toLowerCase() ?? null, linkVersion: 1 })
    .returning();
  if (!row) throw new Error('insert returned no participant');
  return row;
}

export async function findParticipantById(db: Executor, id: string): Promise<ParticipantRow | undefined> {
  const [row] = await db.select().from(pollParticipants).where(eq(pollParticipants.id, id));
  return row;
}

/** Renames a guest or bumps their link version. Members are left alone. */
export async function updateGuest(
  db: Executor,
  id: string,
  set: { guestName?: string; linkVersion?: number },
): Promise<void> {
  await db
    .update(pollParticipants)
    .set(set)
    .where(and(eq(pollParticipants.id, id), isNull(pollParticipants.userId)));
}

export const countParticipants = (db: Executor, pollId: string): Promise<number> =>
  db.$count(pollParticipants, eq(pollParticipants.pollId, pollId));

/**
 * Turns guest rows into `userId`'s membership: those named by id, and those invited at `email`.
 * Skips polls where the user already takes part. Returns the participant ids it claimed.
 */
export async function claimGuests(
  db: Executor,
  userId: string,
  ids: readonly string[],
  email: string | null,
): Promise<string[]> {
  // Ids first, then email: two statements, so the email pass sees polls the id pass just claimed.
  const byId = ids.length ? await claimWhere(db, userId, inArray(pollParticipants.id, [...ids])) : [];
  const byEmail = email ? await claimWhere(db, userId, eq(pollParticipants.guestEmail, email.toLowerCase())) : [];
  return [...byId, ...byEmail];
}

async function claimWhere(db: Executor, userId: string, match: SQL): Promise<string[]> {
  const rows = await db
    .update(pollParticipants)
    .set({ userId, guestEmail: null, guestName: null, linkVersion: null })
    .where(
      and(
        isNull(pollParticipants.userId),
        match,
        sql`not exists (select 1 from ${pollParticipants} as mine where mine.poll_id = ${pollParticipants.pollId} and mine.user_id = ${userId})`,
      ),
    )
    .returning({ id: pollParticipants.id });
  return rows.map((r) => r.id);
}

/**
 * Before an account is deleted: its places in other people's polls become nameless guests, so the
 * answers still count. A guest row with no name and no email is how a deleted account shows (no
 * real guest has neither). Link version 0 was never signed into a link.
 */
export async function detachParticipations(db: Executor, userId: string): Promise<number> {
  const rows = await db
    .update(pollParticipants)
    .set({ userId: null, guestEmail: null, guestName: null, linkVersion: 0, holds: false })
    .where(eq(pollParticipants.userId, userId))
    .returning({ id: pollParticipants.id });
  return rows.length;
}

export async function findParticipant(
  db: Executor,
  pollId: string,
  userId: string,
): Promise<typeof pollParticipants.$inferSelect | undefined> {
  const [row] = await db
    .select()
    .from(pollParticipants)
    .where(and(eq(pollParticipants.pollId, pollId), eq(pollParticipants.userId, userId)));
  return row;
}

export const listAnswers = (db: Executor, pollIds: readonly string[]): Promise<PollAnswerRow[]> =>
  pollIds.length
    ? db
        .select({ participantId: pollAnswers.participantId, slotId: pollAnswers.slotId, rank: pollAnswers.rank })
        .from(pollAnswers)
        .innerJoin(pollParticipants, eq(pollParticipants.id, pollAnswers.participantId))
        .where(inArray(pollParticipants.pollId, [...pollIds]))
    : Promise.resolve([]);

/** Replaces one participant's answers and marks them as having answered. */
export async function replaceAnswers(
  db: Executor,
  participantId: string,
  answer: { ranked: readonly string[]; cannot: readonly string[]; holds: boolean },
  now: Date,
): Promise<void> {
  await db.delete(pollAnswers).where(eq(pollAnswers.participantId, participantId));
  const rows = [
    ...answer.ranked.map((slotId, i) => ({ participantId, slotId, rank: i + 1 })),
    ...answer.cannot.map((slotId) => ({ participantId, slotId, rank: null })),
  ];
  if (rows.length) await db.insert(pollAnswers).values(rows);
  await db
    .update(pollParticipants)
    .set({ respondedAt: now, holds: answer.holds })
    .where(eq(pollParticipants.id, participantId));
}

export const listMarks = (db: Executor, pollIds: readonly string[]): Promise<PollMarkRow[]> =>
  pollIds.length
    ? db
        .select({ participantId: pollMarks.participantId, at: pollMarks.at, level: pollMarks.level })
        .from(pollMarks)
        .innerJoin(pollParticipants, eq(pollParticipants.id, pollMarks.participantId))
        .where(inArray(pollParticipants.pollId, [...pollIds]))
        .orderBy(pollMarks.at)
    : Promise.resolve([]);

/** Replaces a participant's marks and stamps them as answered. */
export async function replaceMarks(
  db: Executor,
  participantId: string,
  marks: readonly { at: Date; level: PollMarkRow['level'] }[],
  now: Date,
): Promise<void> {
  await db.delete(pollMarks).where(eq(pollMarks.participantId, participantId));
  if (marks.length) await db.insert(pollMarks).values(marks.map((m) => ({ participantId, ...m })));
  await db.update(pollParticipants).set({ respondedAt: now }).where(eq(pollParticipants.id, participantId));
}

/** Open polls whose deadline has passed. */
export const listPollsToClose = (db: Executor, now: Date): Promise<PollRow[]> =>
  db
    .select()
    .from(polls)
    .where(and(eq(polls.status, 'open'), isNotNull(polls.deadline), lte(polls.deadline, now)));

/** Open polls whose deadline is within `withinMs` and whose "closes tomorrow" notice hasn't gone out. */
export const listPollsClosingSoon = (db: Executor, now: Date, withinMs: number): Promise<PollRow[]> =>
  db
    .select()
    .from(polls)
    .where(
      and(
        eq(polls.status, 'open'),
        isNull(polls.remindedAt),
        gt(polls.deadline, now),
        lte(polls.deadline, new Date(now.getTime() + withinMs)),
      ),
    );

/** A tentative block: a poll slot (`pollId`) or a pending booking (`bookingId`, 9c). */
export type HoldRow = {
  userId: string;
  pollId: string | null;
  bookingId: string | null;
  title: string;
  start: Date;
  end: Date;
};

/**
 * Tentative holds of these users overlapping [from, to): every slot of an open poll they organize
 * with holds on, the slots they ranked in open polls where their holds are on, and their pending
 * bookings.
 */
export async function listHolds(db: Executor, userIds: readonly string[], from: Date, to: Date): Promise<HoldRow[]> {
  if (!userIds.length) return [];
  const inRange = and(lt(pollSlots.startAt, to), gt(pollSlots.endAt, from));
  const organized = await db
    .select({
      userId: polls.organizerUserId,
      pollId: polls.id,
      title: polls.title,
      start: pollSlots.startAt,
      end: pollSlots.endAt,
    })
    .from(polls)
    .innerJoin(pollSlots, eq(pollSlots.pollId, polls.id))
    .where(and(eq(polls.status, 'open'), eq(polls.holds, true), inArray(polls.organizerUserId, [...userIds]), inRange));
  const ranked = await db
    .select({
      // Never null here: the where clause matches user ids only.
      userId: sql<string>`${pollParticipants.userId}`,
      pollId: polls.id,
      title: polls.title,
      start: pollSlots.startAt,
      end: pollSlots.endAt,
    })
    .from(pollParticipants)
    .innerJoin(polls, eq(polls.id, pollParticipants.pollId))
    .innerJoin(pollAnswers, eq(pollAnswers.participantId, pollParticipants.id))
    .innerJoin(pollSlots, eq(pollSlots.id, pollAnswers.slotId))
    .where(
      and(
        eq(polls.status, 'open'),
        eq(pollParticipants.holds, true),
        isNotNull(pollAnswers.rank),
        inArray(pollParticipants.userId, [...userIds]),
        inRange,
      ),
    );
  const pending = await listPendingBookingHolds(db, userIds, from, to);
  // The organizer holding every slot and also ranking one would count it twice.
  const seen = new Set<string>();
  const polled = [...organized, ...ranked].filter((h) => {
    const k = `${h.userId}|${h.pollId}|${h.start.getTime()}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return [...polled.map((h) => ({ ...h, bookingId: null })), ...pending.map((h) => ({ ...h, pollId: null }))];
}

export async function insertPollEvents(db: Executor, rows: readonly (typeof pollEvents.$inferInsert)[]): Promise<void> {
  if (rows.length) await db.insert(pollEvents).values([...rows]);
}

export async function findPollEvent(db: Executor, eventId: string): Promise<PollEventRow | undefined> {
  const [row] = await db.select().from(pollEvents).where(eq(pollEvents.eventId, eventId));
  return row;
}

export const listPollEvents = (db: Executor, pollId: string): Promise<PollEventRow[]> =>
  db.select().from(pollEvents).where(eq(pollEvents.pollId, pollId));

/** The poll each of these events came from, by event id. */
export async function pollIdsByEvent(db: Executor, eventIds: readonly string[]): Promise<Map<string, string>> {
  if (!eventIds.length) return new Map();
  const rows = await db
    .select({ eventId: pollEvents.eventId, pollId: pollEvents.pollId })
    .from(pollEvents)
    .where(inArray(pollEvents.eventId, [...eventIds]));
  return new Map(rows.map((r) => [r.eventId, r.pollId]));
}
