// Runtime schemas for polls, as the API returns them.
import { z } from 'zod';

const isoDateTime = z.iso.datetime({ offset: true });
const Person = z.object({ id: z.string(), name: z.string() });

export const POLL_STATUSES = ['draft', 'open', 'closed', 'finalized', 'cancelled'] as const;
export type PollStatus = (typeof POLL_STATUSES)[number];

export const PollSlotSchema = z.object({ id: z.string(), start: isoDateTime, end: isoDateTime });
export type PollSlot = z.infer<typeof PollSlotSchema>;

export const PollParticipantSchema = z.object({
  id: z.string(),
  userId: z.string().nullable(),
  guest: z.boolean(),
  name: z.string(),
  email: z.string().nullable(),
  required: z.boolean(),
  responded: z.boolean(),
  holds: z.boolean(),
  /** The account was deleted; the web app names it "Deleted account". */
  deleted: z.boolean().optional(),
});
export type PollParticipant = z.infer<typeof PollParticipantSchema>;

export const PollResultSchema = z.object({
  slotId: z.string(),
  points: z.number().int(),
  canMake: z.array(z.string()),
  cannot: z.array(z.string()),
  unranked: z.array(z.string()),
  eligible: z.boolean(),
  requiredCannot: z.array(z.string()),
  needed: z.number().int(),
});
export type PollResult = z.infer<typeof PollResultSchema>;

/** A trip or start time on a painted poll, with who's free, maybe, can't or hasn't said. */
export const PollCandidateSchema = z.object({
  start: isoDateTime,
  end: isoDateTime,
  nights: z.number().int().nullable(),
  points: z.number(),
  free: z.array(z.string()),
  maybe: z.array(z.string()),
  cannot: z.array(z.string()),
  unknown: z.array(z.string()),
  eligible: z.boolean(),
  requiredCannot: z.array(z.string()),
  needed: z.number().int(),
});
export type PollCandidate = z.infer<typeof PollCandidateSchema>;

export const POLL_MODES = ['slots', 'trip', 'window'] as const;
export type PollMode = (typeof POLL_MODES)[number];
const PollTripSchema = z.object({
  minNights: z.number().int(),
  maxNights: z.number().int(),
  startDays: z.number().int().nullable(),
  weekend: z.boolean(),
});

export const PollSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  location: z.string().nullable(),
  locationLat: z.number().nullable().optional(),
  locationLng: z.number().nullable().optional(),
  durationMinutes: z.number().int(),
  tz: z.string(),
  status: z.enum(POLL_STATUSES),
  mode: z.enum(POLL_MODES),
  window: z.object({ from: z.string(), to: z.string() }).nullable(),
  trip: PollTripSchema.nullable(),
  day: z.object({ from: z.number().int(), to: z.number().int() }).nullable(),
  deadline: isoDateTime.nullable(),
  quorum: z.number().int().nullable(),
  holds: z.boolean(),
  calendarId: z.string().nullable(),
  finalSlotId: z.string().nullable(),
  finalStart: isoDateTime.nullable(),
  finalEnd: isoDateTime.nullable(),
  organizer: Person,
  slots: z.array(PollSlotSchema),
  participants: z.array(PollParticipantSchema),
  answers: z.array(z.object({ participantId: z.string(), ranked: z.array(z.string()), cannot: z.array(z.string()) })),
  results: z.array(PollResultSchema),
  /** One char per paint cell in order: f free, m maybe, c can't, - unknown. */
  marks: z.array(z.object({ participantId: z.string(), levels: z.string() })),
  candidates: z.array(PollCandidateSchema),
  busy: z.array(z.object({ participantId: z.string(), slotIds: z.array(z.string()) })).nullable(),
  me: z.object({ participantId: z.string().nullable(), organizer: z.boolean() }),
  createdAt: isoDateTime,
});
export type Poll = z.infer<typeof PollSchema>;

/** A poll as the guest of a personal link sees it, with who they are and whether they may sign up. */
export const GuestPollSchema = PollSchema.extend({
  // A guest's view hides the organizer's id.
  organizer: z.object({ id: z.null(), name: z.string() }),
  guest: z.object({ name: z.string().nullable(), email: z.string().nullable(), canRegister: z.boolean() }),
});
export type GuestPoll = z.infer<typeof GuestPollSchema>;

/** What a share link joins: the poll's title, organizer and state. */
export const PollJoinInfoSchema = z.object({ title: z.string(), organizer: z.string(), status: z.enum(POLL_STATUSES) });
export type PollJoinInfo = z.infer<typeof PollJoinInfoSchema>;

export const PollJoinResultSchema = z.object({ token: z.string(), emailed: z.boolean() });
export type PollJoinResult = z.infer<typeof PollJoinResultSchema>;

export const PollSummarySchema = z.object({
  id: z.string(),
  title: z.string(),
  status: z.enum(POLL_STATUSES),
  deadline: isoDateTime.nullable(),
  organizer: Person,
  slots: z.number().int(),
  participants: z.number().int(),
  responded: z.number().int(),
  meResponded: z.boolean(),
  organizing: z.boolean(),
  finalStart: isoDateTime.nullable(),
  finalEnd: isoDateTime.nullable(),
  mode: z.enum(POLL_MODES),
});
export type PollSummary = z.infer<typeof PollSummarySchema>;
export const PollSummaryListSchema = z.array(PollSummarySchema);

export const SuggestionSchema = z.object({ start: isoDateTime, end: isoDateTime, busy: z.array(z.string()) });
export type Suggestion = z.infer<typeof SuggestionSchema>;

/** A tentative block: a poll's slot, or a booking waiting for approval (9c). */
export const HoldSchema = z.object({
  pollId: z.string().nullable(),
  bookingId: z.string().nullable().default(null),
  title: z.string(),
  start: isoDateTime,
  end: isoDateTime,
});
export type Hold = z.infer<typeof HoldSchema>;

export const POLL_TABS = ['answer', 'mine', 'past'] as const;
export type PollTab = (typeof POLL_TABS)[number];
export const PollsSearchSchema = z.object({ tab: z.enum(POLL_TABS).optional().catch(undefined) });

export const POLL_VIEWS = ['best', 'calendar', 'people'] as const;
export type PollView = (typeof POLL_VIEWS)[number];
const viewParam = z.enum(POLL_VIEWS).optional().catch(undefined);
export const PollSearchSchema = z.object({ view: viewParam });

/** `?joined=` when a guest just joined from a share link (`email` when it was emailed to them too). */
export const GuestPollSearchSchema = z.object({
  view: viewParam,
  joined: z.enum(['plain', 'email']).optional().catch(undefined),
});
