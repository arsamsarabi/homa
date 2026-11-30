// Poll guest links: `{id}.{version}.{sig}`, sig = HMAC-SHA256 over kind, id and version. Nothing is
// stored, so a link can be rebuilt to copy or email again; bumping the version kills it.
import { createHmac, timingSafeEqual } from 'node:crypto';

export type LinkKind = 'guest' | 'join';
const SHAPE = /^([0-9a-f-]{36})\.(\d{1,9})\.([A-Za-z0-9_-]{43})$/;

export type GuestLinks = {
  make: (kind: LinkKind, id: string, version: number) => string;
  /** The id and version a well-signed link names, or null. The caller still compares the version. */
  read: (kind: LinkKind, token: string) => { id: string; version: number } | null;
  check: (kind: LinkKind, token: string, version: number) => boolean;
  looksLike: (token: string) => boolean;
};

export function guestLinks(secret: string): GuestLinks {
  const key = createHmac('sha256', secret).update('homa-poll-links').digest();
  const sig = (kind: LinkKind, id: string, v: number): Buffer =>
    createHmac('sha256', key).update(`${kind}:${id}:${v}`).digest();
  const make = (kind: LinkKind, id: string, v: number): string =>
    `${id}.${v}.${sig(kind, id, v).toString('base64url')}`;
  const read = (kind: LinkKind, token: string): { id: string; version: number } | null => {
    const m = SHAPE.exec(token);
    if (!m?.[1] || !m[2] || !m[3]) return null;
    const version = Number(m[2]);
    const got = Buffer.from(m[3], 'base64url');
    const want = sig(kind, m[1], version);
    return got.length === want.length && timingSafeEqual(got, want) ? { id: m[1], version } : null;
  };
  return {
    make,
    read,
    check: (kind: LinkKind, token: string, version: number): boolean => read(kind, token)?.version === version,
    looksLike: (token: string): boolean => SHAPE.test(token),
  };
}
