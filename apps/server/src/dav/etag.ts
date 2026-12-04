// ETags and object names for the CalDAV stores (9d).
import { ForbiddenError, ValidationError } from '@homa/core';
import { checkPreconditions, type Preconditions } from '@homa/dav';
import { type Executor, repo } from '@homa/db';

/** An ETag from a change number (null when the object doesn't exist). */
export const etagOf = (n: number | null | undefined): string | null => (n == null ? null : `"${n}"`);

/**
 * The start of a PUT of `uid` to `<name>.ics`, inside the write's transaction: locks the collection,
 * checks If-Match / If-None-Match, and gives a new object its name. A name already holding another
 * UID is a 400; a UID already at another name is a 403 (RFC 4791 no-uid-conflict).
 */
export async function claimName(
  tx: Executor,
  scope: repo.DavScope,
  name: string,
  uid: string,
  pre: Preconditions,
): Promise<void> {
  const at = await repo.lockDavObject(tx, scope, name);
  if (at && at.uid !== uid) throw new ValidationError('The UID does not match the object at this URL');
  checkPreconditions(etagOf(at?.seq), pre);
  if (at) return;
  if ((await repo.davEtags(tx, scope, [uid])).has(uid))
    throw new ForbiddenError('An object with this UID is already in the calendar');
  await repo.nameDavObject(tx, scope, uid, name);
}
