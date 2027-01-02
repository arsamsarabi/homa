// Row → response mapping for booking types and bookings (9c).
import type { repo } from '@homa/db';
import type { z } from '@hono/zod-openapi';
import type { Booking, BookingType } from './schemas';

export const bookingTypeOut = (t: repo.BookingTypeRow, served: Set<string>): z.infer<typeof BookingType> => ({
  id: t.id,
  overLimit: !served.has(t.id),
  title: t.title,
  slug: t.slug,
  description: t.description,
  location: t.location,
  locationLat: t.locationLat,
  locationLng: t.locationLng,
  durationMinutes: t.durationMinutes,
  hours: t.hours,
  bufferBefore: t.bufferBefore,
  bufferAfter: t.bufferAfter,
  minNoticeMinutes: t.minNoticeMinutes,
  maxDaysAhead: t.maxDaysAhead,
  calendarId: t.calendarId,
  tz: t.tz,
  requiresApproval: t.requiresApproval,
  enabled: t.enabled,
  createdAt: t.createdAt.toISOString(),
  updatedAt: t.updatedAt.toISOString(),
});

export const bookingOut = ({ booking: b, type }: repo.BookingWithType): z.infer<typeof Booking> => ({
  id: b.id,
  bookingTypeId: b.bookingTypeId,
  typeTitle: type.title,
  eventId: b.eventId,
  guestName: b.guestName,
  guestEmail: b.guestEmail,
  guestTz: b.guestTz,
  note: b.note,
  start: b.startAt.toISOString(),
  end: b.endAt.toISOString(),
  status: b.status,
  createdAt: b.createdAt.toISOString(),
});
