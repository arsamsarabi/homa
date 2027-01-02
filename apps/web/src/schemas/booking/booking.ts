// Runtime schemas for booking pages (9c): the owner's booking types and bookings, and the public page.
import { z } from 'zod';

const isoDateTime = z.iso.datetime({ offset: true });
const Hours = z.object({ from: z.number().int(), to: z.number().int(), days: z.number().int() });

export const BOOKING_STATUSES = ['pending', 'confirmed', 'declined', 'cancelled', 'expired'] as const;

export const BookingTypeSchema = z.object({
  id: z.string(),
  overLimit: z.boolean().optional(),
  title: z.string(),
  slug: z.string(),
  description: z.string().nullable(),
  location: z.string().nullable().default(null),
  locationLat: z.number().nullable().default(null),
  locationLng: z.number().nullable().default(null),
  durationMinutes: z.number().int(),
  hours: Hours,
  bufferBefore: z.number().int(),
  bufferAfter: z.number().int(),
  minNoticeMinutes: z.number().int(),
  maxDaysAhead: z.number().int(),
  calendarId: z.string(),
  tz: z.string(),
  requiresApproval: z.boolean(),
  enabled: z.boolean(),
});
export type BookingType = z.infer<typeof BookingTypeSchema>;
export const BookingTypeListSchema = z.array(BookingTypeSchema);
/** What the drawer form sends to make or change a type. */
export type BookingTypeInput = Omit<BookingType, 'id'>;

export const BookingSchema = z.object({
  id: z.string(),
  bookingTypeId: z.string(),
  typeTitle: z.string(),
  eventId: z.string().nullable(),
  guestName: z.string(),
  guestEmail: z.string(),
  guestTz: z.string(),
  note: z.string().nullable(),
  start: isoDateTime,
  end: isoDateTime,
  status: z.enum(BOOKING_STATUSES),
});
export type Booking = z.infer<typeof BookingSchema>;
export const BookingListSchema = z.array(BookingSchema);

export const PublicBookingTypeSchema = z.object({
  title: z.string(),
  description: z.string().nullable(),
  location: z.string().nullable().default(null),
  locationLat: z.number().nullable().default(null),
  locationLng: z.number().nullable().default(null),
  durationMinutes: z.number().int(),
  ownerName: z.string(),
  requiresApproval: z.boolean(),
});
export type PublicBookingType = z.infer<typeof PublicBookingTypeSchema>;

export const BookingSlotsSchema = z.object({
  tz: z.string(),
  days: z.array(z.object({ date: z.iso.date(), slots: z.array(isoDateTime) })),
});
export type BookingSlots = z.infer<typeof BookingSlotsSchema>;

export const BookResultSchema = z.object({
  status: z.enum(['confirmed', 'pending']),
  start: isoDateTime,
  end: isoDateTime,
});
export type BookResult = z.infer<typeof BookResultSchema>;

export type BookInput = { start: string; name: string; email: string; note?: string; tz: string };
