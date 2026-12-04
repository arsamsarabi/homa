// Deleting an account (phase 10). The database cascades take the person's own data: calendars,
// events, tasks, routines, polls they organize, booking types, API keys and shares. Two things need
// work first, because they reach other people:
//
// - upcoming bookings are cancelled, so each guest gets the usual cancellation email;
// - their answers in other people's polls stay, under a nameless guest row ("Deleted account").
//
// Better Auth deletes sessions and sign-in accounts before its user delete hook runs, so the checks
// that may refuse (last admin, password) run before that, in the /delete-user hook.
import { type Db, repo } from '@homa/db';
import { APIError } from 'better-auth/api';
import { type BookingMail, cancelBooking } from '@/booking/bookings-service';
import { errorFields, log } from '@/log';

export const LAST_ADMIN =
  "You're the only admin of this Homa. Make someone else an admin before you delete your account.";
export const PASSWORD_NEEDED = 'Enter your password to delete your account.';
export const SIGN_IN_AGAIN = 'Sign in again, then delete your account within 10 minutes.';

/** Without a password, a sign-in this recent proves it's the account holder (passkey or OIDC). */
export const FRESH_SIGN_IN_MS = 10 * 60_000;

/**
 * Refuses a self-deletion that would leave the instance without an admin, or that doesn't prove
 * who's asking: a password for accounts that have one, else a sign-in from the last 10 minutes.
 */
export async function checkSelfDeletion(
  db: Db,
  user: { id: string; role?: string | null },
  session: { createdAt: Date },
  proof: { password?: unknown; hasPassword: boolean },
  now: Date = new Date(),
): Promise<void> {
  if (user.role === 'admin' && (await repo.countOtherAdmins(db, user.id)) === 0)
    throw new APIError('BAD_REQUEST', { message: LAST_ADMIN });
  if (proof.hasPassword) {
    if (typeof proof.password !== 'string' || proof.password === '')
      throw new APIError('BAD_REQUEST', { message: PASSWORD_NEEDED });
    return; // Better Auth checks the password itself.
  }
  if (now.getTime() - new Date(session.createdAt).getTime() > FRESH_SIGN_IN_MS)
    throw new APIError('BAD_REQUEST', { message: SIGN_IN_AGAIN });
}

/** The work before the rows go: cancel upcoming bookings (emailing guests), keep poll answers. */
export async function prepareAccountDeletion(
  db: Db,
  userId: string,
  mail?: BookingMail,
  now: Date = new Date(),
): Promise<void> {
  // listBookings returns at most 200 a time; cancelled ones drop out of it.
  for (let page = await repo.listUpcomingBookings(db, userId, now); page.length > 0; ) {
    for (const { booking } of page)
      await cancelBooking(db, userId, booking.id, mail, now).catch((err: unknown) =>
        // Already over or cancelled meanwhile: nothing to tell the guest.
        log.warn('cancelling a booking for a deleted account failed', { bookingId: booking.id, ...errorFields(err) }),
      );
    const next = await repo.listUpcomingBookings(db, userId, now);
    if (next.length >= page.length && next[0]?.booking.id === page[0]?.booking.id) break; // no progress
    page = next;
  }
  await repo.detachParticipations(db, userId);
}
