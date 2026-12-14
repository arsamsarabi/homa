// The public booking page's routes (9c): no session, nothing about the owner beyond their name and
// the type's title, description and length, and only free start times (never busy ones). A missing or
// turned-off type is a 404. Rate-limited per IP, and bookings also per IP and per type.
import { TooManyRequestsError } from '@homa/core';
import type { Db } from '@homa/db';
import { createRoute, type OpenAPIHono } from '@hono/zod-openapi';
import type { Context } from 'hono';
import { emailLanguage } from '@/auth/emails';
import { clientIp } from '@/http/client-ip';
import { errorResponses as errors, jsonBody, jsonContent, newApi } from '@/http/openapi';
import { getInstanceSettings } from '@/instance/instance-service';
import { fixedWindow } from '@/polls/rate-limit';
import type { NotifySettings } from '@/reminders';
import { book, publicSlots, publicType } from './bookings-service';
import { bookingMail } from './routes';
import { BookInput, BookResult, PublicBookingType, PublicPath, Slots, SlotsQuery } from './schemas';

const tags = ['Booking (public)'];
const HOUR_MS = 3_600_000;

const r = {
  info: createRoute({
    method: 'get',
    path: '/public/booking/{username}/{slug}',
    operationId: 'getPublicBookingType',
    tags,
    summary: 'What a booking page shows: the title, description, length and owner name',
    security: [],
    request: { params: PublicPath },
    responses: { 200: jsonContent(PublicBookingType, 'The booking type'), 404: errors[404], 429: errors[429] },
  }),
  slots: createRoute({
    method: 'get',
    path: '/public/booking/{username}/{slug}/slots',
    operationId: 'getPublicBookingSlots',
    tags,
    summary: 'Free start times between two dates, grouped by date in the guest’s zone',
    security: [],
    request: { params: PublicPath, query: SlotsQuery },
    responses: { 200: jsonContent(Slots, 'Free times'), 400: errors[400], 404: errors[404], 429: errors[429] },
  }),
  book: createRoute({
    method: 'post',
    path: '/public/booking/{username}/{slug}/book',
    operationId: 'book',
    tags,
    summary: 'Book a free start time; it is confirmed, or pending when the owner approves bookings',
    security: [],
    request: { params: PublicPath, ...jsonBody(BookInput) },
    responses: {
      201: jsonContent(BookResult, 'Booked or requested'),
      400: errors[400],
      404: errors[404],
      409: errors[409],
      429: errors[429],
    },
  }),
};

/** Public routes. Without `deps` (the OpenAPI dump) they're described only. */
export function publicBookingApi(deps?: {
  db: Db;
  notify?: NotifySettings;
  secret?: string;
  trustedProxy?: boolean;
}): OpenAPIHono {
  const app = newApi();
  // Each app gets its own counters.
  const perIp = fixedWindow(120, 60_000);
  const booksPerIp = fixedWindow(10, HOUR_MS);
  const booksPerType = fixedWindow(30, HOUR_MS);
  const ipOf = (c: Context): string => clientIp(c, deps?.trustedProxy);
  app.use('/public/booking/*', async (c, next) => {
    if (!perIp(ipOf(c))) throw new TooManyRequestsError();
    await next();
  });
  const db = (): Db => {
    if (!deps) throw new Error('public booking routes ran without a database');
    return deps.db;
  };
  return app
    .openapi(r.info, async (c) => {
      const { username, slug } = c.req.valid('param');
      const { type, ownerName } = await publicType(db(), username, slug);
      return c.json(
        {
          title: type.title,
          description: type.description,
          location: type.location,
          locationLat: type.locationLat,
          locationLng: type.locationLng,
          durationMinutes: type.durationMinutes,
          ownerName,
          requiresApproval: type.requiresApproval,
        },
        200,
      );
    })
    .openapi(r.slots, async (c) => {
      const { username, slug } = c.req.valid('param');
      const out = await publicSlots(db(), username, slug, c.req.valid('query'));
      return c.json(
        { tz: out.tz, days: out.days.map((d) => ({ date: d.date, slots: d.slots.map((s) => s.toISOString()) })) },
        200,
      );
    })
    .openapi(r.book, async (c) => {
      const { username, slug } = c.req.valid('param');
      if (!booksPerIp(ipOf(c)) || !booksPerType(`${username}/${slug}`)) throw new TooManyRequestsError();
      const language = emailLanguage(c.req.raw, (await getInstanceSettings(db())).defaultLanguage);
      const b = await book(db(), username, slug, c.req.valid('json'), { language, mail: bookingMail(deps) });
      return c.json(
        {
          status: b.status === 'pending' ? ('pending' as const) : ('confirmed' as const),
          start: b.startAt.toISOString(),
          end: b.endAt.toISOString(),
        },
        201,
      );
    });
}
