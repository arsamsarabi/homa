// The owner's booking routes (9c): booking types, and upcoming bookings with Approve, Decline and
// Cancel. Every route needs a signed-in user and touches only their own rows.
import type { Db } from '@homa/db';
import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi';
import { type Auth, requireUser, type UserVars } from '@/auth';
import { errorResponses as errors, jsonBody, jsonContent, newApi } from '@/http/openapi';
import type { NotifySettings } from '@/reminders';
import {
  createBookingType,
  deleteBookingType,
  listBookingTypes,
  servedTypeIds,
  updateBookingType,
} from './booking-types-service';
import { answerBooking, type BookingMail, cancelBooking, listBookings } from './bookings-service';
import { bookingOut, bookingTypeOut } from './responses';
import { Booking, BookingType, BookingTypeInput, BookingTypePatch, Id } from './schemas';

const tags = ['Booking'];

const r = {
  listTypes: createRoute({
    method: 'get',
    path: '/booking-types',
    operationId: 'listBookingTypes',
    tags,
    summary: 'Your booking types',
    responses: { 200: jsonContent(z.array(BookingType), 'Oldest first'), 401: errors[401] },
  }),
  createType: createRoute({
    method: 'post',
    path: '/booking-types',
    operationId: 'createBookingType',
    tags,
    summary: 'Make a booking type, bookable at /b/{username}/{slug}',
    request: jsonBody(BookingTypeInput),
    responses: {
      402: errors[402],
      201: jsonContent(BookingType, 'Made'),
      400: errors[400],
      401: errors[401],
      409: errors[409],
    },
  }),
  updateType: createRoute({
    method: 'patch',
    path: '/booking-types/{id}',
    operationId: 'updateBookingType',
    tags,
    summary: 'Change a booking type',
    request: { params: Id, ...jsonBody(BookingTypePatch) },
    responses: {
      402: errors[402],
      200: jsonContent(BookingType, 'Changed'),
      400: errors[400],
      401: errors[401],
      404: errors[404],
      409: errors[409],
    },
  }),
  deleteType: createRoute({
    method: 'delete',
    path: '/booking-types/{id}',
    operationId: 'deleteBookingType',
    tags,
    summary: 'Delete a booking type and its bookings (their events stay)',
    request: { params: Id },
    responses: { 204: { description: 'Deleted' }, 401: errors[401], 404: errors[404], 409: errors[409] },
  }),
  list: createRoute({
    method: 'get',
    path: '/bookings',
    operationId: 'listBookings',
    tags,
    summary: 'Your pending and confirmed bookings that have not ended, soonest first',
    responses: { 200: jsonContent(z.array(Booking), 'Upcoming bookings'), 401: errors[401] },
  }),
  approve: createRoute({
    method: 'post',
    path: '/bookings/{id}/approve',
    operationId: 'approveBooking',
    tags,
    summary: 'Approve a pending booking: it goes in your calendar and the guest is emailed',
    request: { params: Id },
    responses: { 200: jsonContent(Booking, 'Confirmed'), 401: errors[401], 404: errors[404], 409: errors[409] },
  }),
  decline: createRoute({
    method: 'post',
    path: '/bookings/{id}/decline',
    operationId: 'declineBooking',
    tags,
    summary: 'Decline a pending booking: the time is free again and the guest is emailed',
    request: { params: Id },
    responses: { 200: jsonContent(Booking, 'Declined'), 401: errors[401], 404: errors[404], 409: errors[409] },
  }),
  cancel: createRoute({
    method: 'post',
    path: '/bookings/{id}/cancel',
    operationId: 'cancelBooking',
    tags,
    summary: 'Cancel a booking: its event is deleted and the guest is emailed',
    request: { params: Id },
    responses: { 200: jsonContent(Booking, 'Cancelled'), 401: errors[401], 404: errors[404], 409: errors[409] },
  }),
};

/** The emails' settings, when SMTP is set up. */
export function bookingMail(deps?: { notify?: NotifySettings; secret?: string }): BookingMail | undefined {
  const send = deps?.notify?.sendMail;
  if (!send || !deps?.notify) return undefined;
  return { send, appUrl: deps.notify.appUrl, ...(deps.secret && { secret: deps.secret }) };
}

/** Owner routes. Without `deps` (the OpenAPI dump) they're described but answer 401. */
export function bookingApi(deps?: {
  db: Db;
  auth: Auth;
  notify?: NotifySettings;
  secret?: string;
}): OpenAPIHono<UserVars> {
  const app = newApi<UserVars>();
  for (const path of ['/booking-types', '/booking-types/*', '/bookings', '/bookings/*'])
    app.use(path, requireUser(deps?.auth));
  const db = (): Db => {
    if (!deps) throw new Error('booking routes ran without a database');
    return deps.db;
  };
  const mail = (): BookingMail | undefined => bookingMail(deps);
  return app
    .openapi(r.listTypes, async (c) => {
      const types = await listBookingTypes(db(), c.var.userId);
      const served = await servedTypeIds(db(), c.var.userId);
      return c.json(
        types.map((t) => bookingTypeOut(t, served)),
        200,
      );
    })
    .openapi(r.createType, async (c) => {
      const row = await createBookingType(db(), c.var.userId, c.req.valid('json'));
      return c.json(bookingTypeOut(row, await servedTypeIds(db(), c.var.userId)), 201);
    })
    .openapi(r.updateType, async (c) => {
      const row = await updateBookingType(db(), c.var.userId, c.req.valid('param').id, c.req.valid('json'));
      return c.json(bookingTypeOut(row, await servedTypeIds(db(), c.var.userId)), 200);
    })
    .openapi(r.deleteType, async (c) => {
      await deleteBookingType(db(), c.var.userId, c.req.valid('param').id);
      return c.body(null, 204);
    })
    .openapi(r.list, async (c) => c.json((await listBookings(db(), c.var.userId)).map(bookingOut), 200))
    .openapi(r.approve, async (c) =>
      c.json(bookingOut(await answerBooking(db(), c.var.userId, c.req.valid('param').id, 'approve', mail())), 200),
    )
    .openapi(r.decline, async (c) =>
      c.json(bookingOut(await answerBooking(db(), c.var.userId, c.req.valid('param').id, 'decline', mail())), 200),
    )
    .openapi(r.cancel, async (c) =>
      c.json(bookingOut(await cancelBooking(db(), c.var.userId, c.req.valid('param').id, mail())), 200),
    );
}
