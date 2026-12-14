// Poll views to API responses.
import type { repo } from '@homa/db';
import type { z } from '@hono/zod-openapi';
import type { GuestPollView } from './guests-service';
import { modeFields } from './painted-service';
import type { PollSummaryView, PollView } from './polls-service';
import type { GuestPoll, Hold, Poll, PollSummary } from './schemas';

const LETTER = { free: 'f', maybe: 'm', cannot: 'c', unknown: '-' } as const;

const iso = (d: Date | null): string | null => d?.toISOString() ?? null;

const modeOut = (p: repo.PollRow): { mode: repo.PollRow['mode'] } & ReturnType<typeof modeFields> => ({
  mode: p.mode,
  ...modeFields(p),
});

export const pollOut = (v: PollView): z.infer<typeof Poll> => ({
  id: v.poll.id,
  title: v.poll.title,
  description: v.poll.description,
  location: v.poll.location,
  locationLat: v.poll.locationLat,
  locationLng: v.poll.locationLng,
  durationMinutes: v.poll.durationMinutes,
  tz: v.poll.tz,
  status: v.poll.status,
  deadline: iso(v.poll.deadline),
  quorum: v.poll.quorum,
  holds: v.poll.holds,
  calendarId: v.me.organizer ? v.poll.calendarId : null,
  finalSlotId: v.poll.finalSlotId,
  ...modeOut(v.poll),
  finalStart: iso(v.poll.finalStart),
  finalEnd: iso(v.poll.finalEnd),
  organizer: { id: v.poll.organizerUserId, name: v.organizerName },
  slots: v.slots.map((s) => ({ id: s.id, start: s.startAt.toISOString(), end: s.endAt.toISOString() })),
  participants: v.participants.map((x) => ({
    id: x.id,
    userId: x.userId,
    guest: x.userId === null,
    name: x.name,
    email: v.me.organizer && x.userId === null ? x.email : null,
    required: x.required,
    responded: x.respondedAt !== null,
    holds: x.holds,
    // repo.detachParticipations: no real guest has neither a name nor an email.
    deleted: x.userId === null && !x.guestName && !x.email,
  })),
  answers: v.answers,
  results: v.results.map((r) => ({
    slotId: r.slotId,
    points: r.points,
    canMake: r.canMake,
    cannot: r.cannot,
    unranked: r.unranked,
    eligible: r.eligible,
    requiredCannot: r.reason && 'requiredCannot' in r.reason ? r.reason.requiredCannot : [],
    needed: v.needed,
  })),
  marks: v.participants.map((x) => {
    const mine = v.marks.get(x.id);
    return { participantId: x.id, levels: v.cells.map((c) => LETTER[mine?.get(c.getTime()) ?? 'unknown']).join('') };
  }),
  candidates: v.candidates.map((c) => ({
    start: c.start.toISOString(),
    end: c.end.toISOString(),
    nights: c.nights,
    points: c.points,
    free: c.free,
    maybe: c.maybe,
    cannot: c.cannot,
    unknown: c.unknown,
    eligible: c.eligible,
    requiredCannot: c.reason && 'requiredCannot' in c.reason ? c.reason.requiredCannot : [],
    needed: v.needed,
  })),
  busy: v.busy,
  me: v.me,
  createdAt: v.poll.createdAt.toISOString(),
});

export const pollSummaryOut = (v: PollSummaryView, userId: string): z.infer<typeof PollSummary> => ({
  id: v.poll.id,
  title: v.poll.title,
  status: v.poll.status,
  deadline: iso(v.poll.deadline),
  organizer: { id: v.poll.organizerUserId, name: v.organizerName },
  slots: v.slots,
  participants: v.participants,
  responded: v.responded,
  meResponded: v.meResponded,
  organizing: v.poll.organizerUserId === userId,
  finalStart: iso(v.finalStart),
  finalEnd: iso(v.poll.finalEnd),
  mode: v.poll.mode,
});

export const holdOut = (h: repo.HoldRow): z.infer<typeof Hold> => ({
  pollId: h.pollId,
  bookingId: h.bookingId,
  title: h.title,
  start: h.start.toISOString(),
  end: h.end.toISOString(),
});

/** A guest sees no account ids: members by name only. */
export const guestPollOut = (g: GuestPollView): z.infer<typeof GuestPoll> => {
  const p = pollOut(g.view);
  return {
    ...p,
    organizer: { ...p.organizer, id: null },
    participants: p.participants.map((x) => ({ ...x, userId: null })),
    guest: { name: g.guest.guestName, email: g.guest.guestEmail, canRegister: g.canRegister },
  };
};
