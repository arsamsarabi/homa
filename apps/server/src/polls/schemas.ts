// Request and response schemas for polls. See docs/design/phase-7-polls.md ("API").
import { POLL_LIMITS } from '@homa/core';
import { z } from '@hono/zod-openapi';
import { AVAILABILITY_LIMITS } from '@/calendar/schemas';
import { Tz } from '@/reminders';

const When = z.iso.datetime({ offset: true }).transform((v) => new Date(v));
const Hhmm = z.string().regex(/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/, 'a time like 18:30');

export const Id = z.object({ id: z.uuid() });
export const ParticipantParam = z.object({ id: z.uuid(), pid: z.uuid() });

const Person = z.object({ id: z.string(), name: z.string() });

export const PollSlot = z.object({ id: z.uuid(), start: z.iso.datetime(), end: z.iso.datetime() }).openapi('PollSlot');

export const PollParticipant = z
  .object({
    id: z.uuid().openapi({ description: 'The participant id answers and results refer to' }),
    userId: z.string().nullable(),
    guest: z.boolean(),
    name: z.string(),
    email: z.string().nullable().openapi({ description: "A guest's email, for the organizer only" }),
    required: z.boolean(),
    responded: z.boolean(),
    holds: z.boolean(),
    deleted: z.boolean().openapi({ description: 'A place whose account was deleted; its answers still count' }),
  })
  .openapi('PollParticipant');

export const PollAnswer = z
  .object({
    participantId: z.uuid(),
    ranked: z.array(z.uuid()).openapi({ description: 'Slot ids, best first' }),
    cannot: z.array(z.uuid()),
  })
  .openapi('PollAnswer');

export const PollResult = z
  .object({
    slotId: z.uuid(),
    points: z.int(),
    canMake: z.array(z.uuid()),
    cannot: z.array(z.uuid()),
    unranked: z.array(z.uuid()),
    eligible: z.boolean(),
    requiredCannot: z.array(z.uuid()).openapi({ description: "Required participants who can't make it" }),
    needed: z.int().openapi({ description: 'People needed (the quorum, or everyone)' }),
  })
  .openapi('PollResult');

const POLL_MODES = ['slots', 'trip', 'window'] as const; // as in the db schema
const Day = z.iso.date();
export const PollWindow = z.object({ from: Day, to: Day }).openapi('PollWindow');
export const TripRules = z
  .object({
    minNights: z.int().min(1).max(POLL_LIMITS.maxNights),
    maxNights: z.int().min(1).max(POLL_LIMITS.maxNights),
    startDays: z
      .int()
      .min(1)
      .max(127)
      .nullable()
      .openapi({ description: 'Allowed start weekdays as bits, bit 0 = Sunday; null = any' }),
    weekend: z.boolean(),
  })
  .refine((r) => r.maxNights >= r.minNights, { message: 'maxNights must be at least minNights', path: ['maxNights'] })
  .openapi('PollTripRules');
export const DayHours = z
  .object({ from: z.int().min(0).max(1410).multipleOf(30), to: z.int().min(30).max(1440).multipleOf(30) })
  .refine((d) => d.to > d.from, { message: 'to must be after from', path: ['to'] })
  .openapi('PollDayHours');

export const MarkLevel = z.enum(['free', 'maybe', 'cannot']);
export const MarksInput = z
  .object({ marks: z.array(z.object({ at: When, level: MarkLevel })).max(POLL_LIMITS.marks) })
  .openapi('PollMarksInput');
export const PollMarks = z
  .object({
    participantId: z.uuid(),
    levels: z.string().openapi({
      description:
        'One character per painted cell, in the order of the poll’s cells (trip: each day from the first; window: each half-hour inside the daily hours, day by day, skipping clock-change gaps): f free, m maybe, c cannot, - unknown. Empty for slot polls.',
    }),
  })
  .openapi('PollMarks');
export const PollCandidate = z
  .object({
    start: z.iso.datetime(),
    end: z.iso.datetime(),
    nights: z.int().nullable(),
    points: z.number(),
    free: z.array(z.uuid()),
    maybe: z.array(z.uuid()),
    cannot: z.array(z.uuid()),
    unknown: z.array(z.uuid()),
    eligible: z.boolean(),
    requiredCannot: z.array(z.uuid()),
    needed: z.int(),
  })
  .openapi('PollCandidate');

export const PollStatus = z.enum(['draft', 'open', 'closed', 'finalized', 'cancelled']);

export const Poll = z
  .object({
    id: z.uuid(),
    title: z.string(),
    description: z.string().nullable(),
    location: z.string().nullable(),
    locationLat: z.number().nullable(),
    locationLng: z.number().nullable(),
    durationMinutes: z.int(),
    tz: z.string(),
    status: PollStatus,
    deadline: z.iso.datetime().nullable(),
    quorum: z.int().nullable(),
    holds: z.boolean(),
    calendarId: z.uuid().nullable(),
    finalSlotId: z.uuid().nullable(),
    mode: z.enum(POLL_MODES),
    window: PollWindow.nullable(),
    trip: TripRules.nullable(),
    day: DayHours.nullable(),
    finalStart: z.iso.datetime().nullable(),
    finalEnd: z.iso.datetime().nullable(),
    organizer: Person,
    slots: z.array(PollSlot),
    participants: z.array(PollParticipant),
    answers: z.array(PollAnswer),
    results: z.array(PollResult).openapi({ description: 'Best first' }),
    marks: z.array(PollMarks),
    candidates: z
      .array(PollCandidate)
      .openapi({ description: 'Trip and window polls: the best first; empty for slot polls' }),
    busy: z
      .array(z.object({ participantId: z.uuid(), slotIds: z.array(z.uuid()) }))
      .nullable()
      .openapi({
        description:
          'For the organizer: slots that clash with each person’s busy time, as far as the organizer can see',
      }),
    me: z.object({ participantId: z.uuid().nullable(), organizer: z.boolean() }),
    createdAt: z.iso.datetime(),
  })
  .openapi('Poll');

export const PollSummary = z
  .object({
    id: z.uuid(),
    title: z.string(),
    status: PollStatus,
    deadline: z.iso.datetime().nullable(),
    organizer: Person,
    slots: z.int(),
    participants: z.int(),
    responded: z.int(),
    meResponded: z.boolean().openapi({ description: 'Whether you answered (false for the organizer who has not)' }),
    organizing: z.boolean(),
    finalStart: z.iso.datetime().nullable(),
    finalEnd: z.iso.datetime().nullable(),
    mode: z.enum(POLL_MODES),
  })
  .openapi('PollSummary');

export const PollListQuery = z.object({ view: z.enum(['mine', 'answer', 'past']).default('mine') });

const Member = z.object({ userId: z.string().min(1), required: z.boolean().default(false) });
/** A member by id, anyone by email (a member if the address has an account), or a guest already in the poll. */
const PersonInput = z.union([
  Member,
  z.object({
    email: z
      .email()
      .max(254)
      .transform((e) => e.toLowerCase()),
    required: z.boolean().default(false),
  }),
  z.object({ guestId: z.uuid(), required: z.boolean().default(false) }),
]);

// No defaults here: zod applies a default inside .partial() too, so a patch would reset fields.
const PollFields = z.object({
  title: z.string().trim().min(1).max(POLL_LIMITS.title),
  description: z.string().max(POLL_LIMITS.description).nullable(),
  location: z.string().max(POLL_LIMITS.location).nullable(),
  locationLat: z.number().min(-90).max(90).nullable(),
  locationLng: z.number().min(-180).max(180).nullable(),
  durationMinutes: z.int().min(POLL_LIMITS.minMinutes).max(POLL_LIMITS.maxMinutes),
  tz: Tz,
  slots: z.array(When).max(POLL_LIMITS.slots).openapi({ description: 'Slot starts; each lasts durationMinutes' }),
  people: z.array(PersonInput).max(POLL_LIMITS.participants).openapi({
    description:
      'Everyone but you; you are always in, and required. Members not listed are removed; guests not listed stay (remove them with removeGuests)',
  }),
  removeGuests: z
    .array(z.uuid())
    .max(POLL_LIMITS.participants)
    .optional()
    .openapi({ description: 'Guests (participant ids) to take out of the poll, answers and all' }),
  deadline: When.nullable(),
  quorum: z.int().min(1).nullable(),
  holds: z.boolean(),
  calendarId: z.uuid().nullable(),
  mode: z.enum(POLL_MODES),
  window: PollWindow.nullable(),
  trip: TripRules.nullable(),
  day: DayHours.nullable(),
});

export const PollInput = PollFields.omit({ removeGuests: true })
  .extend({
    description: PollFields.shape.description.default(null),
    location: PollFields.shape.location.default(null),
    locationLat: PollFields.shape.locationLat.default(null),
    locationLng: PollFields.shape.locationLng.default(null),
    deadline: PollFields.shape.deadline.default(null),
    quorum: PollFields.shape.quorum.default(null),
    holds: PollFields.shape.holds.default(false),
    calendarId: PollFields.shape.calendarId.default(null),
    mode: PollFields.shape.mode.default('slots'),
    window: PollFields.shape.window.default(null),
    trip: PollFields.shape.trip.default(null),
    day: PollFields.shape.day.default(null),
  })
  .openapi('PollInput');
export const PollPatch = PollFields.partial()
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'nothing to change')
  .openapi('PollPatch');

export const AnswerInput = z
  .object({
    ranked: z.array(z.uuid()).max(POLL_LIMITS.slots),
    cannot: z.array(z.uuid()).max(POLL_LIMITS.slots),
    holds: z.boolean().default(false),
  })
  .openapi('PollAnswerInput');

export const FinalizeInput = z
  .object({
    calendarId: z.uuid(),
    slotId: z.uuid().optional().openapi({ description: 'Polls with set times' }),
    start: When.optional().openapi({ description: 'Trip and window polls: a candidate’s start' }),
    nights: z.int().min(1).optional().openapi({ description: 'Trip polls: the candidate’s nights' }),
  })
  .refine((v) => Boolean(v.slotId) !== Boolean(v.start), 'give slotId or start')
  .openapi('PollFinalizeInput');
export const ReopenInput = z.object({ deadline: When.nullable() }).openapi('PollReopenInput');

export const SuggestInput = z
  .object({
    from: When,
    to: When,
    durationMinutes: z.int().min(POLL_LIMITS.minMinutes).max(POLL_LIMITS.maxMinutes),
    tz: Tz,
    people: z.array(Member).max(AVAILABILITY_LIMITS.maxPeople - 1),
    days: z.enum(['any', 'weekdays', 'weekends']).default('any'),
    between: z.object({ from: Hhmm, to: Hhmm }).nullable().default(null),
  })
  .refine((q) => q.to > q.from, { message: 'to must be after from', path: ['to'] })
  .refine((q) => q.to.getTime() - q.from.getTime() <= AVAILABILITY_LIMITS.maxRangeDays * 86_400_000, {
    message: `the range can be at most ${AVAILABILITY_LIMITS.maxRangeDays} days`,
    path: ['to'],
  })
  .openapi('PollSuggestInput');

export const Suggestion = z
  .object({
    start: z.iso.datetime(),
    end: z.iso.datetime(),
    busy: z.array(z.string()).openapi({ description: 'User ids busy then' }),
  })
  .openapi('PollSuggestion');

export const GuestLink = z.object({ url: z.url() }).openapi('PollGuestLink');

export const Prefill = z.object({ cannot: z.array(z.uuid()), cells: z.array(z.iso.datetime()) }).openapi('PollPrefill');

export const HoldQuery = z.object({ from: When, to: When });
export const Hold = z
  .object({
    pollId: z.uuid().nullable().openapi({ description: "The poll's slot this holds; null for a pending booking" }),
    bookingId: z.uuid().nullable().openapi({ description: 'The pending booking this holds (9c); null for a poll' }),
    title: z.string(),
    start: z.iso.datetime(),
    end: z.iso.datetime(),
  })
  .openapi('Hold', { description: 'A tentative block: a slot of an open poll, or a booking waiting for approval' });

export const GuestToken = z.object({ token: z.string().min(1).max(200) });
export const GuestPoll = Poll.extend({
  organizer: z.object({ id: z.null().openapi({ description: 'Hidden from guests' }), name: z.string() }),
  participants: z.array(PollParticipant.extend({ userId: z.null().openapi({ description: 'Hidden from guests' }) })),
  guest: z.object({
    name: z.string().nullable().openapi({ description: 'Null until the guest types it' }),
    email: z.string().nullable().openapi({ description: 'The email a personal link was sent to' }),
    canRegister: z.boolean().openapi({ description: 'Whether the guest is offered an account' }),
  }),
}).openapi('GuestPoll');
const GuestName = z.string().trim().min(1).max(80);
export const GuestNameInput = z.object({ name: GuestName }).openapi('GuestNameInput');
export const GuestAnswerInput = AnswerInput.omit({ holds: true }).openapi('GuestAnswerInput');
export const JoinInput = z.object({ name: GuestName, email: z.email().max(254).optional() }).openapi('PollJoinInput');
export const JoinResult = z
  .object({
    token: z.string().openapi({ description: 'The new guest’s personal link token' }),
    emailed: z.boolean().openapi({ description: 'True only when the link was actually emailed' }),
  })
  .openapi('PollJoinResult');
export const JoinInfo = z
  .object({
    title: z.string(),
    organizer: z.string().openapi({ description: 'The organizer’s name' }),
    status: PollStatus,
  })
  .openapi('PollJoinInfo');
