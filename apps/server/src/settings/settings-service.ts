// A user's settings.
import { ConflictError, NotFoundError, RESERVED_USERNAMES, ValidationError } from '@homa/core';
import { type Db, repo } from '@homa/db';

export async function getSettings(db: Db, userId: string): Promise<repo.SettingsRow> {
  const row = await repo.findSettings(db, userId);
  if (!row) throw new NotFoundError();
  return row;
}

/** Applies a partial change; an empty one changes nothing and returns the settings. */
export async function updateSettings(
  db: Db,
  userId: string,
  patch: Partial<repo.SettingsRow>,
): Promise<repo.SettingsRow> {
  if (Object.keys(patch).length === 0) return getSettings(db, userId);
  if (patch.username) {
    if (RESERVED_USERNAMES.has(patch.username)) throw new ValidationError('That username is reserved');
    if (await repo.usernameTaken(db, patch.username, userId)) throw new ConflictError('That username is taken');
  }
  const row = await repo.updateSettings(db, userId, patch);
  if (!row) throw new NotFoundError();
  return row;
}
