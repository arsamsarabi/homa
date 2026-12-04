// What the CalDAV handler needs from Homa, for one signed-in person. The server implements it over
// its services; the handler stays pure, so it's tested with an in-memory store.

/** A calendar collection: a native calendar (VEVENT) or the tasks list (VTODO). */
export type DavCollection = {
  /** The path segment: the calendar id, or `tasks`. */
  id: string;
  name: string;
  /** `#rrggbb`, or null. */
  color: string | null;
  readOnly: boolean;
  component: 'VEVENT' | 'VTODO';
  /** The highest change number in the collection, 0 for none: the ctag and the sync-token. */
  ctag: number;
};

/**
 * A calendar object resource: one UID (a series with its overrides, or one task), at `<name>.ics`.
 * The name is the UID unless the client chose another when it made the object.
 */
export type DavObject = { name: string; etag: string; ics: string };
export type DavEtag = { name: string; etag: string };
/** A time-range filter; an open end is null. */
export type TimeRange = { start: Date | null; end: Date | null };
/** A change after a sync-token: the name, whether it's gone, and its change number. */
export type DavChange = { name: string; deleted: boolean; seq: number };
/** If-Match (an ETag list or `*`) and If-None-Match (`*`) as sent. */
export type Preconditions = { ifMatch: string | null; ifNoneMatch: string | null };

export interface DavStore {
  /** The signed-in person; `id` is the principal's path segment. */
  readonly user: { id: string; name: string; email: string };
  collections(): Promise<DavCollection[]>;
  /** The ETag of every object, or of those with an occurrence (or due) in `range`. */
  list(c: DavCollection, range: TimeRange | null): Promise<DavEtag[]>;
  /** The objects with these names that exist. */
  get(c: DavCollection, names: readonly string[]): Promise<DavObject[]>;
  /** Objects changed or deleted after change number `since`. */
  changes(c: DavCollection, since: number): Promise<DavChange[]>;
  /**
   * Creates or replaces the object. Calls checkPreconditions with the current ETag inside its
   * transaction. Throws ValidationError (400), ForbiddenError (403) or PreconditionFailed (412).
   */
  put(c: DavCollection, name: string, ics: string, pre: Preconditions): Promise<{ etag: string; created: boolean }>;
  /** Deletes the object; NotFoundError if it isn't there. Checks preconditions like put. */
  remove(c: DavCollection, name: string, pre: Preconditions): Promise<void>;
}

/** The current version isn't the one the client named (HTTP 412). */
export class PreconditionFailed extends Error {
  override name = 'PreconditionFailed';
}

/**
 * Throws PreconditionFailed unless If-Match / If-None-Match hold for an object whose ETag is
 * `current` (null when it doesn't exist).
 */
export function checkPreconditions(current: string | null, pre: Preconditions): void {
  if (pre.ifNoneMatch !== null) {
    const tags = pre.ifNoneMatch.split(',').map((t) => t.trim());
    if (current !== null && (tags.includes('*') || tags.includes(current))) throw new PreconditionFailed();
  }
  if (pre.ifMatch !== null) {
    const tags = pre.ifMatch.split(',').map((t) => t.trim().replace(/^W\//, ''));
    if (current === null || !(tags.includes('*') || tags.includes(current))) throw new PreconditionFailed();
  }
}

/** Whether [start, end) overlaps the range (RFC 4791 9.9; an instant event counts at its start). */
export function overlaps(range: TimeRange, start: Date, end: Date): boolean {
  const s = start.getTime();
  const e = Math.max(end.getTime(), s);
  if (range.end && s >= range.end.getTime()) return false;
  if (range.start && (e === s ? s < range.start.getTime() : e <= range.start.getTime())) return false;
  return true;
}
