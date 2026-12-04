// Poll guests from their own side: no session, the signed link is the credential. A bad, replaced
// or expired link is a 404, the same as a poll you can't see. See docs/design/phase-7b-poll-guests.md.
import { cleanBallot, NotFoundError, POLL_LIMITS, ValidationError } from '@homa/core';
import { type Db, type Executor, repo } from '@homa/db';
import type { z } from '@hono/zod-openapi';
import { getInstanceSettings } from '@/instance/instance-service';
import { log } from '@/log';
import { INVITE_OTHER_EMAIL, INVITE_UNUSABLE, mayInvite } from '@/people/invites-service';
import type { GuestLinks } from './guest-links';
import { comingFor } from './painted-service';
import { pollIcs } from './poll-ics';
import {
  buildView,
  copyForParticipant,
  mailGuests,
  organizerName,
  type PollMail,
  type PollView,
  storeMarks,
} from './polls-service';
import type { GuestAnswerInput, JoinInput, MarksInput } from './schemas';

const DAY_MS = 86_400_000;
/** A personal link stops working this long after its poll is finalized or cancelled. */
const EXPIRES_MS: number = 30 * DAY_MS;

export type GuestRow = NonNullable<Awaited<ReturnType<typeof repo.findParticipantById>>>;

/** The guest a personal link names, and their poll; anything else is a 404. */
export async function guestByToken(
  db: Executor,
  links: GuestLinks,
  token: string,
  now: Date,
): Promise<{ poll: repo.PollRow; guest: GuestRow }> {
  const link = links.read('guest', token);
  const guest = link && (await repo.findParticipantById(db, link.id));
  if (!link || !guest || guest.userId !== null || guest.linkVersion !== link.version) throw new NotFoundError();
  const poll = await repo.findPoll(db, guest.pollId);
  if (!poll || poll.status === 'draft') throw new NotFoundError();
  const ended = poll.finalizedAt ?? poll.closedAt;
  if (
    (poll.status === 'finalized' || poll.status === 'cancelled') &&
    ended &&
    ended.getTime() < now.getTime() - EXPIRES_MS
  )
    throw new NotFoundError();
  return { poll, guest };
}

/** Whether the guest is offered an account: sign-ups are open, or the organizer may invite. */
export async function canRegister(db: Db, organizerId: string): Promise<boolean> {
  return (await getInstanceSettings(db)).signUps === 'open' || (await mayInvite(db, organizerId));
}

export type GuestPollView = { view: PollView; guest: GuestRow; canRegister: boolean };

/** The poll as the link's guest sees it. */
export async function guestPoll(db: Db, links: GuestLinks, token: string, now = new Date()): Promise<GuestPollView> {
  const { poll, guest } = await guestByToken(db, links, token, now);
  const [view, register] = await Promise.all([
    buildView(db, poll, { userId: null, participantId: guest.id }),
    canRegister(db, poll.organizerUserId),
  ]);
  return { view, guest, canRegister: register };
}

/** The guest types their own name (1 to 80 characters, trimmed by the schema). */
export async function setGuestName(
  db: Db,
  links: GuestLinks,
  token: string,
  name: string,
  now = new Date(),
): Promise<GuestPollView> {
  const { poll, guest } = await guestByToken(db, links, token, now);
  if (poll.status !== 'open' && poll.status !== 'closed') throw new ValidationError('The poll is finished');
  await repo.updateGuest(db, guest.id, { guestName: name });
  return guestPoll(db, links, token, now);
}

/** Replaces the guest's answer while the poll is open; guests have no holds. */
export async function answerAsGuest(
  db: Db,
  links: GuestLinks,
  token: string,
  a: z.output<typeof GuestAnswerInput>,
  now = new Date(),
): Promise<GuestPollView> {
  await db.transaction(async (tx) => {
    const { guest } = await guestByToken(tx, links, token, now);
    const p = await repo.lockPoll(tx, guest.pollId);
    if (!p) throw new NotFoundError();
    if (p.status !== 'open') throw new ValidationError('Answers are closed');
    if (p.mode !== 'slots') throw new ValidationError('This poll is painted, not ranked');
    const slotIds = new Set((await repo.listSlots(tx, [p.id])).map((s) => s.id));
    await repo.replaceAnswers(tx, guest.id, { ...cleanBallot(a.ranked, a.cannot, slotIds), holds: false }, now);
  });
  return guestPoll(db, links, token, now);
}

/** Replaces the guest's marks on a trip or window poll while it is open. */
export async function markAsGuest(
  db: Db,
  links: GuestLinks,
  token: string,
  marks: z.output<typeof MarksInput>['marks'],
  now = new Date(),
): Promise<GuestPollView> {
  await db.transaction(async (tx) => {
    const { guest } = await guestByToken(tx, links, token, now);
    const p = await repo.lockPoll(tx, guest.pollId);
    if (!p) throw new NotFoundError();
    await storeMarks(tx, p, guest.id, marks, now);
  });
  return guestPoll(db, links, token, now);
}

/** The finalized time as an .ics; 404 until the poll is finalized. */
export async function guestIcs(db: Db, links: GuestLinks, token: string, now = new Date()): Promise<string> {
  const { poll } = await guestByToken(db, links, token, now);
  if (poll.status !== 'finalized' || !poll.finalStart || !poll.finalEnd) throw new NotFoundError();
  return pollIcs(poll, { start: poll.finalStart, end: poll.finalEnd, allDay: poll.mode === 'trip' });
}

/** Whether `p` is the live poll of share link `link`: on, not replaced, and sent. */
const liveJoin = (link: { id: string; version: number } | null, p: repo.PollRow | undefined): p is repo.PollRow =>
  Boolean(
    link && p && p.status !== 'draft' && p.joinVersion != null && p.joinVersion > 0 && p.joinVersion === link.version,
  );

/** What the join page shows for a share link; 404 for a bad, off or replaced link. */
export async function joinInfo(
  db: Db,
  links: GuestLinks,
  joinToken: string,
): Promise<{ title: string; organizer: string; status: repo.PollRow['status'] }> {
  const link = links.read('join', joinToken);
  const p = link ? await repo.findPoll(db, link.id) : undefined;
  if (!liveJoin(link, p)) throw new NotFoundError();
  return { title: p.title, organizer: await organizerName(db, p.organizerUserId), status: p.status };
}

/**
 * Joins a poll from its share link as a new guest; returns the guest's personal link token, and
 * whether the link was emailed (an email was given and the mail went out).
 */
export async function joinPoll(
  db: Db,
  links: GuestLinks,
  joinToken: string,
  input: z.output<typeof JoinInput>,
  mail?: PollMail,
): Promise<{ token: string; emailed: boolean }> {
  const email = input.email?.toLowerCase() ?? null;
  const { poll, guest, organizer } = await db.transaction(async (tx) => {
    const link = links.read('join', joinToken);
    const p = link ? await repo.lockPoll(tx, link.id) : undefined;
    if (!liveJoin(link, p)) throw new NotFoundError();
    if (p.status !== 'open') throw new ValidationError('Answers are closed');
    if ((await repo.countParticipants(tx, p.id)) >= POLL_LIMITS.participants)
      throw new ValidationError(`A poll can have at most ${POLL_LIMITS.participants} people`);
    if (email && (await repo.listParticipants(tx, [p.id])).some((x) => x.guestEmail === email))
      throw new ValidationError('That email is already in this poll');
    const g = await repo.insertGuest(tx, { pollId: p.id, guestName: input.name, guestEmail: email });
    return { poll: p, guest: g, organizer: await organizerName(tx, p.organizerUserId) };
  });
  const emailed = email ? (await mailGuests(mail, poll, 'joined', organizer, [guest])) > 0 : false;
  return { token: links.make('guest', guest.id, guest.linkVersion ?? 1), emailed };
}

// Registering from a personal or share-link guest link: the sign-up page passes the link as its
// invite, and the auth hooks call these. See decisions 9 and 10 in docs/design/phase-7b-poll-guests.md.

/** What the sign-up page shows for a guest link; NotFoundError when it can't be used to register. */
export async function lookupGuestInvite(
  db: Db,
  links: GuestLinks,
  token: string,
  now = new Date(),
): Promise<{ instanceName: string; invitedBy: string; email: string | null }> {
  const { poll, guest } = await guestByToken(db, links, token, now);
  if (!(await canRegister(db, poll.organizerUserId))) throw new NotFoundError();
  return {
    instanceName: (await getInstanceSettings(db)).name,
    invitedBy: await organizerName(db, poll.organizerUserId),
    email: guest.guestEmail,
  };
}

/**
 * Checks a guest link for a sign-up with `email`, before the account exists (nothing is claimed).
 * Throws ValidationError for an unusable link, or a personal link whose guest has another address.
 * A poll link never proves the address: an organizer or a share-link joiner types it, unchecked.
 */
export async function checkGuestSignUp(
  db: Db,
  links: GuestLinks,
  token: string,
  email: string,
  now = new Date(),
): Promise<{ emailProven: boolean }> {
  const found = await guestByToken(db, links, token, now).catch((err: unknown) => {
    if (err instanceof NotFoundError) return null;
    throw err;
  });
  if (!found || !(await canRegister(db, found.poll.organizerUserId))) throw new ValidationError(INVITE_UNUSABLE);
  const lower = email.toLowerCase();
  if (found.guest.guestEmail && found.guest.guestEmail !== lower) throw new ValidationError(INVITE_OTHER_EMAIL);
  return { emailProven: false };
}

/**
 * After the account exists: the link's own guest row becomes the user's (never other rows by
 * email, which a poll link doesn't prove), and if its poll is finalized and the guest ranked the
 * final time, the event is copied for them. Never throws for a link that stopped working since the check.
 */
export async function claimGuestSignUp(
  db: Db,
  links: GuestLinks,
  token: string,
  userId: string,
  now = new Date(),
): Promise<void> {
  const found = await guestByToken(db, links, token, now).catch((err: unknown) => {
    if (err instanceof NotFoundError) return null;
    throw err;
  });
  if (!found) {
    log.warn('guest link stopped working during sign-up', { userId });
    return;
  }
  const ids = await repo.claimGuests(db, userId, [found.guest.id], null);
  for (const id of ids) {
    const row = await repo.findParticipantById(db, id);
    const poll = row && (await repo.findPoll(db, row.pollId));
    if (poll?.status !== 'finalized' || !poll.finalStart || !poll.finalEnd) continue;
    const coming =
      poll.mode === 'slots'
        ? (await repo.listAnswers(db, [poll.id])).some(
            (a) => a.participantId === id && a.slotId === poll.finalSlotId && a.rank !== null,
          )
        : comingFor(poll, id, await repo.listMarks(db, [poll.id]));
    if (coming)
      await copyForParticipant(
        db,
        poll,
        { start: poll.finalStart, end: poll.finalEnd, allDay: poll.mode === 'trip', coming: new Set() },
        userId,
      );
  }
}
