// The links in booking emails (9c). The guest's cancel link carries a random token whose sha256 is
// stored on the booking: it works while the booking is pending or confirmed, once, and never again
// after the booking ends any other way. The owner's Approve and Decline links are signed like the 8a
// nudge links: HMAC-SHA256 over the booking id and expiry, keyed from the server secret, working
// while the booking is pending and until it would expire.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/** How long a pending booking waits for the owner before the job expires it. */
export const PENDING_TTL_MS: number = 48 * 3_600_000;
const SHAPE = /^([0-9a-f-]{36})\.(\d{1,12})\.([A-Za-z0-9_-]{43})$/;
const CANCEL_SHAPE = /^[A-Za-z0-9_-]{43}$/;

export const hashCancelToken = (token: string): string => createHash('sha256').update(token).digest('hex');

/** A new cancel token and the hash to store. */
export function newCancelToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashCancelToken(token) };
}

/** Whether a string could be a cancel token (cheap check before the lookup). */
export const looksLikeCancelToken = (token: string): boolean => CANCEL_SHAPE.test(token);

const sig = (secret: string, id: string, expires: number): Buffer => {
  const key = createHmac('sha256', secret).update('homa-booking-links').digest();
  return createHmac('sha256', key).update(`booking:${id}:${expires}`).digest();
};

export function makeAnswerToken(secret: string, bookingId: string, expiresAt: Date): string {
  const expires = Math.floor(expiresAt.getTime() / 1000);
  return `${bookingId}.${expires}.${sig(secret, bookingId, expires).toString('base64url')}`;
}

/** The booking id and expiry a well-signed answer token names, or null. The caller checks the expiry. */
export function readAnswerToken(secret: string, token: string): { bookingId: string; expiresAt: Date } | null {
  const m = SHAPE.exec(token);
  if (!m?.[1] || !m[2] || !m[3]) return null;
  const expires = Number(m[2]);
  const got = Buffer.from(m[3], 'base64url');
  const want = sig(secret, m[1], expires);
  return got.length === want.length && timingSafeEqual(got, want)
    ? { bookingId: m[1], expiresAt: new Date(expires * 1000) }
    : null;
}

const base = (appUrl: string): string => appUrl.replace(/\/+$/, '');

export const cancelUrl = (appUrl: string, token: string): string => `${base(appUrl)}/b/cancel/${token}`;

/** The Approve and Decline links for a booking made at `createdAt`. */
export function answerUrls(
  secret: string,
  appUrl: string,
  bookingId: string,
  createdAt: Date,
): { approve: string; decline: string } {
  const token = makeAnswerToken(secret, bookingId, new Date(createdAt.getTime() + PENDING_TTL_MS));
  return { approve: `${base(appUrl)}/b/approve/${token}`, decline: `${base(appUrl)}/b/decline/${token}` };
}

export const bookingPageUrl = (appUrl: string, username: string, slug: string): string =>
  `${base(appUrl)}/b/${encodeURIComponent(username)}/${encodeURIComponent(slug)}`;
