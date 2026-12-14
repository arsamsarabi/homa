// Test fixtures for the Booking page (9c).
import type { Booking, BookingType } from '@/schemas';

export const bookingType = (over: Partial<BookingType> = {}): BookingType => ({
  id: 'bt1',
  title: 'Intro call',
  slug: 'intro',
  description: null,
  location: null,
  locationLat: null,
  locationLng: null,
  durationMinutes: 30,
  hours: { from: 540, to: 1080, days: 62 },
  bufferBefore: 0,
  bufferAfter: 0,
  minNoticeMinutes: 240,
  maxDaysAhead: 30,
  calendarId: 'c1',
  tz: 'Europe/London',
  requiresApproval: false,
  enabled: true,
  ...over,
});

export const booking = (over: Partial<Booking> = {}): Booking => ({
  id: 'b1',
  bookingTypeId: 'bt1',
  typeTitle: 'Intro call',
  eventId: null,
  guestName: 'Sara',
  guestEmail: 'sara@example.com',
  guestTz: 'Asia/Tehran',
  note: null,
  start: '2030-01-07T10:00:00.000Z',
  end: '2030-01-07T10:30:00.000Z',
  status: 'confirmed',
  ...over,
});
