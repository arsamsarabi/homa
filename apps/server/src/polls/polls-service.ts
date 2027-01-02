// Polls: drafts, opening, ranked answers, closing at the deadline, finalizing into events, and
// tentative holds. A poll is visible only to its organizer and participants (others get a 404),
// and only the organizer changes it. See docs/design/phase-7-polls.md.

import {
  applyPlacePatch,
  type Ballot,
  cleanBallot,
  type EventFields,
  ForbiddenError,
  NotFoundError,
  POLL_LIMITS,
  paintCandidates,
  paintCells,
  placeCoords,
  rankSlots,
  suggestSlots,
  ValidationError,
} from '@homa/core';
import { type Db, type Executor, repo } from '@homa/db';
import type { z } from '@hono/zod-openapi';
import { requireFeature, requireRoom } from '@/billing';
import { getAvailability } from '@/calendar/availability-service';
import { requireEditCalendar } from '@/calendar/calendars-service';
import { createEvent } from '@/calendar/events-service';
import type { EmailLanguage } from '@/email/layout';
import { errorFields, log } from '@/log';
import type { Mail } from '@/reminders';
import { type GuestMailKind, guestEmail } from './guest-email';
import type { GuestLinks } from './guest-links';
import { notifyPoll, pollWhen } from './notices';
import {
  busyCells,
  candidatesFor,
  cleanMarks,
  type FinalPick,
  type MarksByPerson,
  type ModeInput,
  marksByPerson,
  modeColumns,
  modeFields,
  paintDef,
  pickFor,
} from './painted-service';
import { pollIcs } from './poll-ics';
import type { AnswerInput, MarksInput, PollInput, PollPatch, SuggestInput } from './schemas';

const DAY_MS = 86_400_000;
const MINUTE = 60_000;

type Fields = z.output<typeof PollInput>;
type Patch = z.output<typeof PollPatch>;
type PersonIn = Fields['people'][number];

/** What building a guest's link needs: the signer and the app's address. */
export type PollLinks = { links: GuestLinks; appUrl: string };
/** Sending guest emails; absent when SMTP isn't set up. */
export type PollMail = PollLinks & { send: (m: Mail) => Promise<void>; language: EmailLanguage };

type GuestRow = Pick<repo.PollParticipantRow, 'id' | 'guestEmail' | 'linkVersion'>;

const guestUrl = (l: PollLinks, id: string, version: number): string =>
  new URL(`/p/${l.links.make('guest', id, version)}`, l.appUrl).href;
const shareUrl = (l: PollLinks, pollId: string, version: number): string =>
  new URL(`/p/join/${l.links.make('join', pollId, version)}`, l.appUrl).href;

/**
 * Emails each guest with an address their personal link. Run after the transaction commits; a
 * failed email is logged and never fails the request.
 */
export async function mailGuests(
  mail: PollMail | undefined,
  poll: Pick<repo.PollRow, 'id' | 'title'>,
  kind: GuestMailKind,
  organizer: string,
  guests: readonly GuestRow[],
  more: (g: GuestRow) => { when?: string; ics?: string } = () => ({}),
): Promise<number> {
  if (!mail) return 0;
  const sends = guests.flatMap((g) => {
    if (!g.guestEmail || g.linkVersion == null) return [];
    const url = guestUrl(mail, g.id, g.linkVersion);
    return [
      mail.send(
        guestEmail(mail.language, kind, g.guestEmail, { organizer, title: poll.title, url, ...more(g) }, mail.appUrl),
      ),
    ];
  });
  let sent = 0;
  for (const r of await Promise.allSettled(sends))
    if (r.status === 'rejected') log.warn('poll guest email failed', { pollId: poll.id, ...errorFields(r.reason) });
    else sent++;
  return sent;
}

export const organizerName = async (db: Executor, userId: string): Promise<string> =>
  (await repo.userNames(db, [userId])).get(userId) ?? '';

/** Everything a poll response needs. */
export type PollView = {
  poll: repo.PollRow;
  organizerName: string;
  slots: repo.PollSlotRow[];
  participants: repo.PollParticipantRow[];
  answers: { participantId: string; ranked: string[]; cannot: string[] }[];
  results: ReturnType<typeof rankSlots>;
  marks: MarksByPerson;
  /** The painted poll's cells, in order (empty for slot polls). */
  cells: Date[];
  candidates: ReturnType<typeof candidatesFor>;
  needed: number;
  busy: { participantId: string; slotIds: string[] }[] | null;
  me: { participantId: string | null; organizer: boolean };
};

/** The account ids among these participants; guests have none. */
const memberIds = (rows: readonly repo.PollParticipantRow[]): string[] =>
  rows.flatMap((x) => (x.userId ? [x.userId] : []));

const editable = (p: repo.PollRow): boolean => p.status === 'draft' || p.status === 'open' || p.status === 'closed';

/** The poll, if `userId` may see it: the organizer always, participants once it isn't a draft. */
async function visiblePoll(db: Executor, userId: string, id: string): Promise<repo.PollRow> {
  const p = await repo.findPoll(db, id);
  if (!p) throw new NotFoundError();
  if (p.organizerUserId === userId) return p;
  if (p.status === 'draft' || !(await repo.findParticipant(db, id, userId))) throw new NotFoundError();
  return p;
}

/** The poll, locked, if `userId` organizes it; participants get a 403, anyone else a 404. */
async function organizedPoll(db: Executor, userId: string, id: string): Promise<repo.PollRow> {
  const p = await repo.lockPoll(db, id);
  if (!p) throw new NotFoundError();
  if (p.organizerUserId !== userId) {
    await visiblePoll(db, userId, id);
    throw new ForbiddenError('Only the organizer can change the poll');
  }
  return p;
}

function checkSlots(starts: readonly Date[], durationMinutes: number): { start: Date; end: Date }[] {
  const unique = [...new Map(starts.map((s) => [s.getTime(), s])).values()].sort((a, b) => a.getTime() - b.getTime());
  const first = unique[0];
  const last = unique.at(-1);
  if (first && last && last.getTime() - first.getTime() > POLL_LIMITS.spanDays * DAY_MS)
    throw new ValidationError(`The times must be within ${POLL_LIMITS.spanDays} days of each other`);
  return unique.map((start) => ({ start, end: new Date(start.getTime() + durationMinutes * MINUTE) }));
}

function checkDeadline(deadline: Date | null | undefined, now: Date): void {
  if (!deadline) return;
  if (deadline <= now) throw new ValidationError('The deadline must be in the future');
  if (deadline.getTime() - now.getTime() > POLL_LIMITS.deadlineDays * DAY_MS)
    throw new ValidationError(`The deadline can be at most ${POLL_LIMITS.deadlineDays} days ahead`);
}

type People = {
  members: { userId: string; required: boolean }[];
  keep: { id: string; required: boolean }[];
  add: { email: string; required: boolean }[];
};

/**
 * Splits `people` into members (the organizer first, required), listed guests of `pollId` (to update), and
 * new guests to invite. An email with an account adds that member (any guest with that email stays
 * as they are); an email already a guest keeps them.
 */
async function checkPeople(
  db: Executor,
  organizerId: string,
  pollId: string | null,
  people: readonly PersonIn[],
): Promise<People> {
  const guests = pollId ? (await repo.listParticipants(db, [pollId])).filter((x) => !x.userId) : [];
  const members = new Map<string, { userId: string; required: boolean }>();
  const keep = new Map<string, { id: string; required: boolean }>();
  const add = new Map<string, { email: string; required: boolean }>();
  const member = (userId: string, required: boolean): void => {
    if (userId !== organizerId) members.set(userId, { userId, required });
  };
  // A guest stays a guest: their email is unverified (a share-link joiner types any), so merging
  // them into the account with that email would put their answers under someone else's name.
  for (const p of people) {
    if ('userId' in p) member(p.userId, p.required);
    else if ('guestId' in p) {
      const guest = guests.find((g) => g.id === p.guestId);
      if (!guest) throw new ValidationError('Unknown person');
      keep.set(guest.id, { id: guest.id, required: p.required });
    } else {
      const userId = await repo.findUserIdByEmail(db, p.email);
      const guest = guests.find((g) => g.guestEmail === p.email);
      if (userId) member(userId, p.required);
      if (guest && !keep.has(guest.id))
        keep.set(guest.id, { id: guest.id, required: userId ? guest.required : p.required });
      else if (!userId && !guest) add.set(p.email, { email: p.email, required: p.required });
    }
  }
  const found = await repo.existingUserIds(db, [...members.keys()]);
  if ([...members.keys()].some((u) => !found.has(u))) throw new ValidationError('Unknown person');
  // Every guest of the poll stays unless removed first, so all of them count.
  if (members.size + guests.length + add.size + 1 > POLL_LIMITS.participants)
    throw new ValidationError(`A poll can have at most ${POLL_LIMITS.participants} people`);
  return {
    members: [{ userId: organizerId, required: true }, ...members.values()],
    keep: [...keep.values()],
    add: [...add.values()],
  };
}

/** Writes the poll's people; returns the guests it added. */
async function setPeople(db: Executor, pollId: string, p: People): Promise<GuestRow[]> {
  await repo.setParticipants(db, pollId, p.members);
  return repo.setGuests(db, pollId, p.keep, p.add);
}

function checkQuorum(quorum: number | null | undefined, people: number): void {
  if (quorum != null && quorum > people) throw new ValidationError(`The poll has only ${people} people`);
}

export async function createPoll(db: Db, userId: string, f: Fields, now = new Date()): Promise<PollView> {
  const id = await db.transaction(async (tx) => {
    if ((await repo.countOpenPolls(tx, userId)) >= POLL_LIMITS.openPerOrganizer)
      throw new ValidationError(`You can have at most ${POLL_LIMITS.openPerOrganizer} polls going`);
    await requireRoom(tx, userId, 'openPolls', await repo.countOpenPolls(tx, userId));
    if (f.mode !== 'slots') await requireFeature(tx, userId, 'pollModes');
    if (f.holds) await requireFeature(tx, userId, 'pollAssist');
    if (f.calendarId) await requireEditCalendar(tx, userId, f.calendarId);
    checkDeadline(f.deadline, now);
    const people = await checkPeople(tx, userId, null, f.people);
    checkQuorum(f.quorum, people.members.length + people.add.length);
    const durationMinutes = f.mode === 'trip' ? 1440 : f.durationMinutes;
    const mode = modeColumns({ ...f, durationMinutes });
    const poll = await repo.insertPoll(tx, {
      ...mode,
      organizerUserId: userId,
      title: f.title,
      description: f.description,
      location: f.location,
      ...placeCoords(f.location, f.locationLat, f.locationLng),
      durationMinutes,
      tz: f.tz,
      deadline: f.deadline,
      quorum: f.quorum,
      holds: f.holds,
      calendarId: f.calendarId,
    });
    if (f.mode === 'slots') await repo.setSlots(tx, poll.id, checkSlots(f.slots, f.durationMinutes));
    await setPeople(tx, poll.id, people);
    return poll.id;
  });
  return getPoll(db, userId, id);
}

/** Checks a patch that touches the poll's mode and returns the columns to store, or null if it doesn't. */
function patchMode(p: repo.PollRow, f: Patch): Partial<repo.PollRow> | null {
  // Painted marks are keyed by instant, so a new zone would orphan them all.
  if (p.status !== 'draft' && p.mode !== 'slots' && f.tz !== undefined && f.tz !== p.tz)
    throw new ValidationError('The days and rules can’t change once the poll is sent');
  const touched = ['mode', 'window', 'trip', 'day', 'holds', 'durationMinutes', 'slots'] as const;
  if (!touched.some((k) => f[k] !== undefined)) return null;
  const mode = f.mode ?? p.mode;
  if (p.status !== 'draft') {
    if (mode !== p.mode) throw new ValidationError('The kind of poll can’t change once it’s sent');
    const was = modeFields(p);
    const moved = (['window', 'trip', 'day'] as const).some(
      (k) => f[k] !== undefined && JSON.stringify(f[k]) !== JSON.stringify(was[k]),
    );
    if (moved) throw new ValidationError('The days and rules can’t change once the poll is sent');
  }
  const stored = modeFields(p);
  // A trip's stored length is a day; leaving trip mode without a new one falls back to an hour.
  const durationMinutes = mode === 'trip' ? 1440 : (f.durationMinutes ?? (p.mode === 'trip' ? 60 : p.durationMinutes));
  const input: ModeInput = {
    mode,
    window: f.window === undefined ? stored.window : f.window,
    trip: f.trip === undefined ? stored.trip : f.trip,
    day: f.day === undefined ? stored.day : f.day,
    durationMinutes,
    slots: f.slots ?? [],
    holds: f.holds ?? p.holds,
  };
  return { ...modeColumns(input), durationMinutes };
}

export async function updatePoll(
  db: Db,
  userId: string,
  id: string,
  f: Patch,
  mail?: PollMail,
  now = new Date(),
): Promise<PollView> {
  const invite = await db.transaction(async (tx) => {
    const p = await organizedPoll(tx, userId, id);
    if (!editable(p)) throw new ValidationError('A finished poll can’t change');
    if (f.mode && f.mode !== p.mode && f.mode !== 'slots') await requireFeature(tx, userId, 'pollModes');
    if (f.holds && !p.holds) await requireFeature(tx, userId, 'pollAssist');
    if (
      p.mode !== 'trip' &&
      f.durationMinutes !== undefined &&
      f.durationMinutes !== p.durationMinutes &&
      p.status !== 'draft'
    )
      throw new ValidationError('The length can’t change once the poll is sent');
    if (f.calendarId) await requireEditCalendar(tx, userId, f.calendarId);
    if (f.deadline !== undefined) checkDeadline(f.deadline, now);
    const mode = patchMode(p, f);
    const duration = mode?.durationMinutes ?? f.durationMinutes ?? p.durationMinutes;
    const before = await repo.listParticipants(tx, [id]);
    if (f.removeGuests) await repo.removeGuests(tx, id, f.removeGuests);
    const people = f.people && (await checkPeople(tx, userId, id, f.people));
    const added = people ? await setPeople(tx, id, people) : [];
    checkQuorum(f.quorum === undefined ? p.quorum : f.quorum, await repo.countParticipants(tx, id));
    if (mode && mode.mode !== 'slots') await repo.setSlots(tx, id, []);
    else if (f.slots) await repo.setSlots(tx, id, checkSlots(f.slots, duration));
    else if (f.durationMinutes !== undefined && p.mode === 'slots') {
      const slots = await repo.listSlots(tx, [id]);
      await repo.setSlots(
        tx,
        id,
        checkSlots(
          slots.map((s) => s.startAt),
          duration,
        ),
      );
    }
    await repo.updatePoll(tx, id, {
      ...(f.title !== undefined && { title: f.title }),
      ...(f.description !== undefined && { description: f.description }),
      ...((f.location !== undefined || f.locationLat !== undefined || f.locationLng !== undefined) &&
        applyPlacePatch(p, f)),
      ...(f.durationMinutes !== undefined && { durationMinutes: f.durationMinutes }),
      ...(f.tz !== undefined && { tz: f.tz }),
      ...(f.deadline !== undefined && { deadline: f.deadline, remindedAt: null }),
      ...(f.quorum !== undefined && { quorum: f.quorum }),
      ...(f.holds !== undefined && { holds: f.holds }),
      ...(f.calendarId !== undefined && { calendarId: f.calendarId }),
      ...mode,
    });
    // People added to a poll that's already out hear about it; guests by email, once committed.
    if (p.status !== 'open' || !people) return null;
    const had = new Set(memberIds(before));
    const organizer = await organizerName(tx, userId);
    const joined = people.members.map((x) => x.userId).filter((u) => !had.has(u));
    await notifyPoll(tx, { id, title: f.title ?? p.title }, 'opened', joined, {
      at: p.deadline ?? now,
      key: 'added',
      organizer,
      now,
    });
    return { organizer, title: f.title ?? p.title, guests: added };
  });
  if (invite) await mailGuests(mail, { id, title: invite.title }, 'invite', invite.organizer, invite.guests);
  return getPoll(db, userId, id);
}

/** Deletes a draft or finished poll; cancels one that's out (and tells its people). */
export async function deletePoll(db: Db, userId: string, id: string, mail?: PollMail, now = new Date()): Promise<void> {
  const cancelled = await db.transaction(async (tx) => {
    const p = await organizedPoll(tx, userId, id);
    if (p.status === 'open' || p.status === 'closed') {
      await repo.updatePoll(tx, id, { status: 'cancelled', closedAt: now });
      const all = await repo.listParticipants(tx, [id]);
      const people = memberIds(all).filter((u) => u !== userId);
      await notifyPoll(tx, p, 'cancelled', people, { at: now, key: 'cancel', now });
      return { poll: p, organizer: await organizerName(tx, userId), guests: all.filter((x) => !x.userId) };
    }
    await repo.deletePoll(tx, id);
    return null;
  });
  if (cancelled) await mailGuests(mail, cancelled.poll, 'cancelled', cancelled.organizer, cancelled.guests);
}

export async function openPoll(
  db: Db,
  userId: string,
  id: string,
  mail?: PollMail,
  now = new Date(),
): Promise<PollView> {
  const sent = await db.transaction(async (tx) => {
    const p = await organizedPoll(tx, userId, id);
    if (p.status !== 'draft') throw new ValidationError('Only a draft can be sent');
    const [slots, people] = await Promise.all([repo.listSlots(tx, [id]), repo.listParticipants(tx, [id])]);
    if (p.mode === 'slots' && slots.length < 2) throw new ValidationError('Add at least 2 times');
    const def = paintDef(p);
    if (def && !paintCandidates(def).length)
      throw new ValidationError(
        def.mode === 'trip' ? 'No trip fits these days and rules' : 'No time fits these days and hours',
      );
    const others = people.filter((x) => x.userId !== userId);
    if (!others.length) throw new ValidationError('Add at least one person');
    checkDeadline(p.deadline, now);
    await repo.updatePoll(tx, id, { status: 'open', openedAt: now });
    const organizer = await organizerName(tx, userId);
    await notifyPoll(tx, p, 'opened', memberIds(others), { at: p.deadline ?? now, key: 'open', organizer, now });
    return { poll: p, organizer, guests: others.filter((x) => !x.userId) };
  });
  await mailGuests(mail, sent.poll, 'invite', sent.organizer, sent.guests);
  return getPoll(db, userId, id);
}

export async function closePoll(db: Db, userId: string, id: string, now = new Date()): Promise<PollView> {
  await db.transaction(async (tx) => {
    const p = await organizedPoll(tx, userId, id);
    if (p.status !== 'open') throw new ValidationError('The poll isn’t open');
    await repo.updatePoll(tx, id, { status: 'closed', closedAt: now });
  });
  return getPoll(db, userId, id);
}

export async function reopenPoll(
  db: Db,
  userId: string,
  id: string,
  deadline: Date | null,
  now = new Date(),
): Promise<PollView> {
  await db.transaction(async (tx) => {
    const p = await organizedPoll(tx, userId, id);
    if (p.status !== 'closed') throw new ValidationError('Only a closed poll can open again');
    checkDeadline(deadline, now);
    await repo.updatePoll(tx, id, { status: 'open', deadline, remindedAt: null, closedAt: null });
  });
  return getPoll(db, userId, id);
}

/** Replaces the caller's answer while the poll is open. */
export async function answerPoll(
  db: Db,
  userId: string,
  id: string,
  a: z.output<typeof AnswerInput>,
  now = new Date(),
): Promise<PollView> {
  await db.transaction(async (tx) => {
    const p = await repo.lockPoll(tx, id);
    if (!p) throw new NotFoundError();
    const me = await repo.findParticipant(tx, id, userId);
    if (!me || p.status === 'draft') throw new NotFoundError();
    if (p.status !== 'open') throw new ValidationError('Answers are closed');
    if (p.mode !== 'slots') throw new ValidationError('This poll is painted, not ranked');
    const slotIds = new Set((await repo.listSlots(tx, [id])).map((s) => s.id));
    await repo.replaceAnswers(tx, me.id, { ...cleanBallot(a.ranked, a.cannot, slotIds), holds: a.holds }, now);
  });
  return getPoll(db, userId, id);
}

/** Replaces the caller's marks on a trip or window poll while it is open. */
export async function markPoll(
  db: Db,
  userId: string,
  id: string,
  marks: z.output<typeof MarksInput>['marks'],
  now = new Date(),
): Promise<PollView> {
  await db.transaction(async (tx) => {
    const p = await repo.lockPoll(tx, id);
    if (!p) throw new NotFoundError();
    const me = await repo.findParticipant(tx, id, userId);
    if (!me || p.status === 'draft') throw new NotFoundError();
    await storeMarks(tx, p, me.id, marks, now);
  });
  return getPoll(db, userId, id);
}

/** Stores a participant's marks on a locked poll: open, painted, and only the poll's own cells. */
export async function storeMarks(
  tx: Executor,
  p: repo.PollRow,
  participantId: string,
  marks: z.output<typeof MarksInput>['marks'],
  now: Date,
): Promise<void> {
  if (p.status !== 'open') throw new ValidationError('Answers are closed');
  const def = paintDef(p);
  if (!def) throw new ValidationError('This poll asks about set times');
  await repo.replaceMarks(tx, participantId, cleanMarks(def, marks), now);
}

/**
 * What starts the caller's answer from their calendars: slot ids that clash (slot polls) or the
 * cells that are busy (trip and window polls).
 */
export async function prefill(db: Db, userId: string, id: string): Promise<{ cannot: string[]; cells: Date[] }> {
  const poll = await visiblePoll(db, userId, id);
  const def = paintDef(poll);
  if (def) {
    const all = paintCells(def);
    const last = all.at(-1);
    if (!all[0] || !last) return { cannot: [], cells: [] };
    const a = await getAvailability(db, userId, {
      from: all[0],
      to: new Date(last.getTime() + 86_400_000),
      userIds: [userId],
      exceptPollId: id,
    });
    return { cannot: [], cells: busyCells(def, a.people[0]?.busy ?? []) };
  }
  const slots = await repo.listSlots(db, [id]);
  return { cannot: (await clashes(db, userId, [userId], slots, id)).get(userId) ?? [], cells: [] };
}

/**
 * For each person, the slots that overlap their busy time as `viewerId` may see it. The poll's own
 * holds don't count against it.
 */
async function clashes(
  db: Db,
  viewerId: string,
  userIds: readonly string[],
  slots: readonly repo.PollSlotRow[],
  pollId: string,
): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  const first = slots[0];
  const last = slots.at(-1);
  if (!first || !last || !userIds.length) return out;
  const from = first.startAt;
  const to = new Date(Math.max(...slots.map((s) => s.endAt.getTime())));
  const a = await getAvailability(db, viewerId, { from, to, userIds, exceptPollId: pollId });
  for (const person of a.people) {
    if (!person.shared) continue;
    out.set(
      person.userId,
      slots.filter((s) => person.busy.some((b) => b.start < s.endAt && b.end > s.startAt)).map((s) => s.id),
    );
  }
  return out;
}

export async function getPoll(db: Db, userId: string, id: string): Promise<PollView> {
  const poll = await visiblePoll(db, userId, id);
  return buildView(db, poll, { userId, participantId: null });
}

/**
 * The poll as `viewer` sees it. A member is found by user id; a guest has none and names their
 * participant row. Only the organizer gets the busy clashes.
 */
export async function buildView(
  db: Db,
  poll: repo.PollRow,
  viewer: { userId: string | null; participantId: string | null },
): Promise<PollView> {
  const id = poll.id;
  const [slots, participants, answerRows, names, markRows] = await Promise.all([
    repo.listSlots(db, [id]),
    repo.listParticipants(db, [id]),
    repo.listAnswers(db, [id]),
    repo.userNames(db, [poll.organizerUserId]),
    repo.listMarks(db, [id]),
  ]);
  const def = paintDef(poll);
  const marks = marksByPerson(markRows);
  const answers = participants.map((x) => {
    const mine = answerRows.filter((r) => r.participantId === x.id);
    return {
      participantId: x.id,
      ranked: mine
        .filter((r) => r.rank !== null)
        .sort((l, r) => (l.rank ?? 0) - (r.rank ?? 0))
        .map((r) => r.slotId),
      cannot: mine.filter((r) => r.rank === null).map((r) => r.slotId),
    };
  });
  const ballots: Ballot[] = answers.map((a) => ({
    ...a,
    required: participants.find((x) => x.id === a.participantId)?.required ?? false,
  }));
  const results = rankSlots(
    slots.map((s) => ({ id: s.id, start: s.startAt })),
    ballots,
    poll.quorum,
  );
  const organizer = viewer.userId !== null && poll.organizerUserId === viewer.userId;
  let busy: PollView['busy'] = null;
  if (!def && organizer && (poll.status === 'draft' || poll.status === 'open')) {
    // Guests have no calendar to clash with.
    const waiting = participants.filter((x) => !x.respondedAt && x.userId);
    const byUser = await clashes(db, poll.organizerUserId, memberIds(waiting), slots, id);
    busy = waiting.map((x) => ({ participantId: x.id, slotIds: (x.userId && byUser.get(x.userId)) || [] }));
  }
  return {
    poll,
    organizerName: names.get(poll.organizerUserId) ?? '',
    slots,
    participants,
    answers,
    results,
    marks,
    cells: def ? paintCells(def) : [],
    candidates: def ? candidatesFor(def, participants, marks, poll.quorum) : [],
    needed: poll.quorum ?? participants.length,
    busy,
    me: {
      participantId:
        viewer.participantId ?? participants.find((x) => x.userId && x.userId === viewer.userId)?.id ?? null,
      organizer,
    },
  };
}

export type PollSummaryView = {
  poll: repo.PollRow;
  organizerName: string;
  slots: number;
  participants: number;
  responded: number;
  meResponded: boolean;
  finalStart: Date | null;
};

/** mine: polls you organize that aren't finished; answer: open polls you're in; past: finished ones. */
export async function listPolls(db: Db, userId: string, view: 'mine' | 'answer' | 'past'): Promise<PollSummaryView[]> {
  const all = (await repo.listPollsFor(db, userId)).filter((p) => p.organizerUserId === userId || p.status !== 'draft');
  const chosen = all.filter((p) =>
    view === 'mine'
      ? p.organizerUserId === userId && editable(p)
      : view === 'answer'
        ? p.organizerUserId !== userId && p.status === 'open'
        : p.status === 'finalized' ||
          p.status === 'cancelled' ||
          (p.organizerUserId !== userId && p.status === 'closed'),
  );
  const ids = chosen.map((p) => p.id);
  const [slots, participants, names] = await Promise.all([
    repo.listSlots(db, ids),
    repo.listParticipants(db, ids),
    repo.userNames(db, [...new Set(chosen.map((p) => p.organizerUserId))]),
  ]);
  return chosen.map((p) => {
    const people = participants.filter((x) => x.pollId === p.id);
    return {
      poll: p,
      organizerName: names.get(p.organizerUserId) ?? '',
      slots: slots.filter((s) => s.pollId === p.id).length,
      participants: people.length,
      responded: people.filter((x) => x.respondedAt).length,
      meResponded: Boolean(people.find((x) => x.userId === userId)?.respondedAt),
      finalStart: p.finalStart,
    };
  });
}

/** Up to 10 slots where the required people are free, as far as the caller can see. */
export async function suggest(
  db: Db,
  userId: string,
  q: z.output<typeof SuggestInput>,
): Promise<{ start: Date; end: Date; busy: string[] }[]> {
  await requireFeature(db, userId, 'pollAssist');
  const people = [{ userId, required: true }, ...q.people.filter((p) => p.userId !== userId)];
  const a = await getAvailability(db, userId, {
    from: q.from,
    to: q.to,
    userIds: people.map((p) => p.userId),
  });
  const busy = new Map(a.people.filter((p) => p.shared).map((p) => [p.userId, p.busy]));
  return suggestSlots({
    from: q.from,
    to: q.to,
    durationMinutes: q.durationMinutes,
    busy,
    required: new Set(people.filter((p) => p.required).map((p) => p.userId)),
    tz: q.tz,
    days: q.days,
    between: q.between,
  }).map((s) => ({ start: s.start, end: s.end, busy: s.busy }));
}

/** The first Homa calendar a person owns that takes writes: where a poll's copy goes. */
async function copyCalendar(db: Executor, userId: string): Promise<repo.CalendarRow | undefined> {
  return (await repo.listCalendars(db, userId)).find((c) => !c.connectionId && !c.readOnly);
}

const eventFields = (poll: repo.PollRow, pick: FinalPick): Omit<EventFields, 'calendarId'> => ({
  summary: poll.title,
  description: poll.description,
  location: poll.location,
  locationLat: poll.locationLat,
  locationLng: poll.locationLng,
  start: pick.start,
  end: pick.end,
  allDay: pick.allDay,
  tz: pick.allDay ? 'UTC' : poll.tz,
  rrule: null,
});

/** A participant's copy of a finalized poll's event, in their first writable Homa calendar (if any). */
export async function copyForParticipant(db: Db, poll: repo.PollRow, pick: FinalPick, userId: string): Promise<void> {
  const calendar = await copyCalendar(db, userId);
  if (!calendar) return;
  const copy = await createEvent(db, userId, { ...eventFields(poll, pick), calendarId: calendar.id });
  await repo.insertPollEvents(db, [{ eventId: copy.id, userId, organizer: false, pollId: poll.id }]);
}

/**
 * Sets the poll's time: the organizer's event in `calendarId`, a copy for each other participant
 * who is coming, and a notice to everyone.
 */
export async function finalizePoll(
  db: Db,
  userId: string,
  id: string,
  input: { slotId?: string; start?: Date; nights?: number; calendarId: string },
  mail?: PollMail,
  now = new Date(),
): Promise<PollView> {
  const { poll, pick } = await db.transaction(async (tx) => {
    const p = await organizedPoll(tx, userId, id);
    if (p.status !== 'open' && p.status !== 'closed')
      throw new ValidationError('Only an open or closed poll can be set');
    let chosen: FinalPick;
    let slotId: string | null = null;
    const participants = await repo.listParticipants(tx, [id]);
    if (p.mode === 'slots') {
      const s = (await repo.listSlots(tx, [id])).find((x) => x.id === input.slotId);
      if (!s) throw new ValidationError('Unknown time');
      slotId = s.id;
      const answers = await repo.listAnswers(tx, [id]);
      const coming = new Set(answers.filter((a) => a.slotId === s.id && a.rank !== null).map((a) => a.participantId));
      chosen = { start: s.startAt, end: s.endAt, allDay: false, coming };
    } else chosen = pickFor(p, participants, await repo.listMarks(tx, [id]), input);
    await requireEditCalendar(tx, userId, input.calendarId);
    // Marked first, under the lock, so two clicks can't make two sets of events.
    await repo.updatePoll(tx, id, {
      status: 'finalized',
      finalSlotId: slotId,
      finalStart: chosen.start,
      finalEnd: chosen.end,
      calendarId: input.calendarId,
      finalizedAt: now,
    });
    return { poll: p, pick: chosen };
  });

  let own: { id: string };
  try {
    own = await createEvent(db, userId, { ...eventFields(poll, pick), calendarId: input.calendarId });
  } catch (err) {
    await repo.updatePoll(db, id, {
      status: poll.status,
      finalSlotId: null,
      finalStart: null,
      finalEnd: null,
      finalizedAt: null,
    });
    throw err;
  }
  await repo.insertPollEvents(db, [{ eventId: own.id, userId, organizer: true, pollId: id }]);

  const participants = await repo.listParticipants(db, [id]);
  for (const x of participants) {
    if (!x.userId || x.userId === userId || !pick.coming.has(x.id)) continue;
    await copyForParticipant(db, poll, pick, x.userId);
  }
  await notifyPoll(
    db,
    poll,
    'finalized',
    memberIds(participants).filter((u) => u !== userId),
    { at: pick.start, end: pick.end, allDay: pick.allDay, key: 'final', now },
  );
  if (mail) {
    const when = pollWhen(pick, { email: '', homeTz: poll.tz, language: mail.language });
    const ics = pollIcs(poll, pick);
    await mailGuests(
      mail,
      poll,
      'finalized',
      await organizerName(db, userId),
      participants.filter((x) => !x.userId),
      (g) => ({ when, ...(pick.coming.has(g.id) && { ics }) }),
    );
  }
  return getPoll(db, userId, id);
}

/** The caller's tentative holds overlapping [from, to). */
export const listHolds = (db: Db, userId: string, from: Date, to: Date): Promise<repo.HoldRow[]> =>
  repo.listHolds(db, [userId], from, to);

/**
 * The polls job: closes open polls past their deadline (telling the organizer), and tells people
 * who haven't answered that answers close within a day.
 */
export async function closeDuePolls(db: Db, now = new Date()): Promise<{ closed: number; reminded: number }> {
  let closed = 0;
  for (const p of await repo.listPollsToClose(db, now)) {
    await db.transaction(async (tx) => {
      const locked = await repo.lockPoll(tx, p.id);
      if (locked?.status !== 'open') return;
      await repo.updatePoll(tx, p.id, { status: 'closed', closedAt: now });
      await notifyPoll(tx, p, 'closed', [p.organizerUserId], {
        at: p.deadline ?? now,
        key: String(p.deadline?.getTime()),
        now,
      });
      closed++;
    });
  }
  let reminded = 0;
  for (const p of await repo.listPollsClosingSoon(db, now, DAY_MS)) {
    const waiting = (await repo.listParticipants(db, [p.id])).filter(
      (x) => !x.respondedAt && x.userId !== p.organizerUserId,
    );
    await notifyPoll(db, p, 'closing', memberIds(waiting), {
      at: p.deadline ?? now,
      key: String(p.deadline?.getTime()),
      now,
    });
    await repo.updatePoll(db, p.id, { remindedAt: now });
    reminded++;
  }
  return { closed, reminded };
}

/** The poll (organizer only) and one of its guests; anything else is a 404. */
async function organizedGuest(
  db: Executor,
  userId: string,
  pollId: string,
  pid: string,
): Promise<{ poll: repo.PollRow; guest: GuestRow & { linkVersion: number } }> {
  const poll = await organizedPoll(db, userId, pollId);
  const g = await repo.findParticipantById(db, pid);
  if (!g || g.pollId !== pollId || g.userId || g.linkVersion == null) throw new NotFoundError();
  return { poll, guest: { ...g, linkVersion: g.linkVersion } };
}

/** A guest's personal link, the same one that was emailed. */
export async function guestLink(db: Db, userId: string, pollId: string, pid: string, l: PollLinks): Promise<string> {
  const { guest } = await db.transaction((tx) => organizedGuest(tx, userId, pollId, pid));
  return guestUrl(l, guest.id, guest.linkVersion);
}

/** A new personal link for a guest: the old one stops working. Emailed while the poll is open. */
export async function newGuestLink(
  db: Db,
  userId: string,
  pollId: string,
  pid: string,
  l: PollLinks,
  mail?: PollMail,
): Promise<string> {
  const { poll, guest, organizer } = await db.transaction(async (tx) => {
    const found = await organizedGuest(tx, userId, pollId, pid);
    const linkVersion = found.guest.linkVersion + 1;
    await repo.updateGuest(tx, pid, { linkVersion });
    return { ...found, guest: { ...found.guest, linkVersion }, organizer: await organizerName(tx, userId) };
  });
  if (poll.status === 'open') await mailGuests(mail, poll, 'invite', organizer, [guest]);
  return guestUrl(l, guest.id, guest.linkVersion);
}

/**
 * The poll's share link. `on` turns it on or replaces it (the old link stops working), `off` turns
 * it off (and returns ''), `get` returns it (404 while off). Off is stored as the last version
 * negated rather than null, so turning it on again never revives an old link.
 */
export async function shareLink(
  db: Db,
  userId: string,
  pollId: string,
  action: 'on' | 'off' | 'get',
  l: PollLinks,
): Promise<string> {
  return db.transaction(async (tx) => {
    const p = await organizedPoll(tx, userId, pollId);
    if (action === 'off') {
      if (p.joinVersion != null && p.joinVersion > 0)
        await repo.updatePoll(tx, pollId, { joinVersion: -p.joinVersion });
      return '';
    }
    if (action === 'get') {
      if (p.joinVersion == null || p.joinVersion <= 0) throw new NotFoundError();
      return shareUrl(l, pollId, p.joinVersion);
    }
    if (p.status !== 'open') throw new ValidationError('Only an open poll can have a share link');
    const joinVersion = Math.abs(p.joinVersion ?? 0) + 1;
    await repo.updatePoll(tx, pollId, { joinVersion });
    return shareUrl(l, pollId, joinVersion);
  });
}
