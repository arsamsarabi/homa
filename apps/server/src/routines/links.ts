// One-tap links in a run's "Did you do it?" nudge (8a): `/r/{runId}.{expires}.{sig}/done|skip`, sig =
// HMAC-SHA256 over the run id and expiry (seconds), keyed from the server secret as the 7b guest
// links are. One token serves both answers; it works while the run is open and until it expires.
import { createHmac, timingSafeEqual } from 'node:crypto';

/** How long a nudge's links work. */
export const LINK_TTL_MS: number = 7 * 86_400_000;
const SHAPE = /^([0-9a-f-]{36})\.(\d{1,12})\.([A-Za-z0-9_-]{43})$/;

const sig = (secret: string, id: string, expires: number): Buffer => {
  const key = createHmac('sha256', secret).update('homa-routine-links').digest();
  return createHmac('sha256', key).update(`run:${id}:${expires}`).digest();
};

export function makeRunToken(secret: string, runId: string, expiresAt: Date): string {
  const expires = Math.floor(expiresAt.getTime() / 1000);
  return `${runId}.${expires}.${sig(secret, runId, expires).toString('base64url')}`;
}

/** The run id and expiry a well-signed token names, or null. The caller checks the expiry. */
export function readRunToken(secret: string, token: string): { runId: string; expiresAt: Date } | null {
  const m = SHAPE.exec(token);
  if (!m?.[1] || !m[2] || !m[3]) return null;
  const expires = Number(m[2]);
  const got = Buffer.from(m[3], 'base64url');
  const want = sig(secret, m[1], expires);
  return got.length === want.length && timingSafeEqual(got, want)
    ? { runId: m[1], expiresAt: new Date(expires * 1000) }
    : null;
}

/** The Done and Skip links of a nudge sent at `sentAt`. */
export function nudgeLinks(
  secret: string,
  appUrl: string,
  runId: string,
  sentAt: Date,
): { done: string; skip: string } {
  const base = `${appUrl.replace(/\/+$/, '')}/r/${makeRunToken(secret, runId, new Date(sentAt.getTime() + LINK_TTL_MS))}`;
  return { done: `${base}/done`, skip: `${base}/skip` };
}
