// Request and response schemas for booking types and bookings (9c), owner and public.
import { z } from '@hono/zod-openapi';
import { Tz } from '@/reminders';
import { PlanningHours } from '@/settings';

const Slug = z
  .string()
  .regex(/^[a-z0-9-]{1,60}$/, '1 to 60 of a-z, 0-9 and dashes')
  .openapi({ example: '30-min-call', description: 'The last part of the public link, unique among your types' });
const Username = z.string().regex(/^[a-z0-9-]{3,30}$/);
const Status = z.enum(['pending', 'confirmed', 'declined', 'cancelled', 'expired']);

/** The fields a type is made of, without defaults (a patch must not fill them in). */
const TypeFields = z.object({
  title: z.string().trim().min(1).max(200),
  slug: Slug,
  description: z.string().max(2000).nullable(),
  location: z.string().max(500).nullable(),
  locationLat: z.number().min(-90).max(90).nullable(),
  locationLng: z.number().min(-180).max(180).nullable(),
  durationMinutes: z.int().min(15).max(240),
  hours: PlanningHours,
  bufferBefore: z.int().min(0).max(240),
  bufferAfter: z.int().min(0).max(240),
  minNoticeMinutes: z.int().min(0).max(43200),
  maxDaysAhead: z.int().min(1).max(365),
  calendarId: z.uuid().openapi({ description: 'One of your own writable calendars' }),
  tz: Tz.openapi({ description: 'The zone the hours are in' }),
  requiresApproval: z.boolean().openapi({ description: 'Bookings wait for your Approve or Decline' }),
  enabled: z.boolean(),
});

export const BookingTypeInput = TypeFields.extend({
  description: TypeFields.shape.description.default(null),
  location: TypeFields.shape.location.default(null),
  locationLat: TypeFields.shape.locationLat.default(null),
  locationLng: TypeFields.shape.locationLng.default(null),
  hours: PlanningHours.optional().openapi({ description: 'Defaults to your planning hours' }),
  bufferBefore: TypeFields.shape.bufferBefore.default(0),
  bufferAfter: TypeFields.shape.bufferAfter.default(0),
  minNoticeMinutes: TypeFields.shape.minNoticeMinutes.default(240),
  maxDaysAhead: TypeFields.shape.maxDaysAhead.default(30),
  requiresApproval: TypeFields.shape.requiresApproval.default(false),
  enabled: TypeFields.shape.enabled.default(true),
}).openapi('BookingTypeInput');

export const BookingTypePatch = TypeFields.partial().openapi('BookingTypePatch');

export const BookingType = TypeFields.extend({
  id: z.uuid(),
  overLimit: z.boolean().openapi({ description: 'Over your plan: the public page answers 404' }),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
}).openapi('BookingType');

export const Booking = z
  .object({
    id: z.uuid(),
    bookingTypeId: z.uuid(),
    typeTitle: z.string(),
    eventId: z.uuid().nullable().openapi({ description: 'The event, once confirmed; null once deleted' }),
    guestName: z.string(),
    guestEmail: z.string(),
    guestTz: z.string(),
    note: z.string().nullable(),
    start: z.iso.datetime(),
    end: z.iso.datetime(),
    status: Status,
    createdAt: z.iso.datetime(),
  })
  .openapi('Booking');

export const Id = z.object({ id: z.uuid() });

export const PublicPath = z.object({ username: Username, slug: Slug });

export const PublicBookingType = z
  .object({
    title: z.string(),
    description: z.string().nullable(),
    location: z.string().nullable(),
    locationLat: z.number().nullable(),
    locationLng: z.number().nullable(),
    durationMinutes: z.int(),
    ownerName: z.string(),
    requiresApproval: z.boolean(),
  })
  .openapi('PublicBookingType', { description: 'All a guest sees of a booking type and its owner' });

export const SlotsQuery = z
  .object({
    from: z.iso.date().openapi({ description: 'First date, in `tz`' }),
    to: z.iso.date().openapi({ description: 'Last date, in `tz`, at most 42 days after `from`' }),
    tz: Tz.openapi({ description: "The guest's zone, which days and times are grouped in" }),
  })
  .refine((q) => q.from <= q.to, { message: 'from must not be after to', path: ['to'] });

export const Slots = z
  .object({
    tz: z.string(),
    days: z.array(z.object({ date: z.iso.date(), slots: z.array(z.iso.datetime()) })),
  })
  .openapi('BookingSlots', { description: 'Free start times only, by date in `tz`; days without any are left out' });

export const BookInput = z
  .object({
    start: z.iso.datetime({ offset: true }).transform((v) => new Date(v)),
    name: z.string().trim().min(1).max(100),
    email: z.email().max(254),
    note: z.string().trim().max(1000).optional(),
    tz: Tz,
  })
  .openapi('BookInput');

export const BookResult = z
  .object({ status: z.enum(['confirmed', 'pending']), start: z.iso.datetime(), end: z.iso.datetime() })
  .openapi('BookResult', { description: 'confirmed: booked; pending: waits for the owner to approve' });
