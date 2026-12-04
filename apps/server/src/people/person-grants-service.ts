// An owner's per-person sharing level across all their calendars (7g). The level is step 3 of
// access resolution in accessibleCalendars; see docs/design/phase-7g-follow-availability.md.
import { NotFoundError, type PersonSharingLevel, ValidationError } from '@homa/core';
import { type Db, repo } from '@homa/db';

export const listPersonGrants = (db: Db, userId: string): Promise<repo.PersonGrantView[]> =>
  repo.listPersonGrants(db, userId);

export async function setPersonGrant(
  db: Db,
  userId: string,
  personId: string,
  level: PersonSharingLevel,
): Promise<repo.PersonGrantView> {
  if (personId === userId) throw new ValidationError("You can't set a level for yourself");
  if (!(await repo.existingUserIds(db, [personId])).has(personId)) throw new ValidationError('Unknown person');
  const name = (await repo.userNames(db, [personId])).get(personId) ?? '';
  await repo.setPersonGrant(db, userId, personId, level);
  return { person: { id: personId, name }, level };
}

export async function deletePersonGrant(db: Db, userId: string, personId: string): Promise<void> {
  if (!(await repo.deletePersonGrant(db, userId, personId))) throw new NotFoundError();
}
