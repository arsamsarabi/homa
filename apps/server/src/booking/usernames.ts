// Default usernames for new accounts (9c): from the name or email, numbered when taken, as the
// migration 0033 backfill does for existing accounts.
import { RESERVED_USERNAMES, usernameBase } from '@homa/core';
import { type Executor, repo } from '@homa/db';

const TRIES = 50;

/** Gives the user a username when they have none. A race lost to another sign-up tries the next number. */
export async function assignUsername(db: Executor, userId: string, name: string, email: string): Promise<void> {
  const base = usernameBase(name, email);
  for (let n = 1; n <= TRIES; n++) {
    const candidate = n === 1 ? base : `${base}-${n}`;
    if (RESERVED_USERNAMES.has(candidate) || (await repo.usernameTaken(db, candidate))) continue;
    try {
      await repo.setUsernameIfUnset(db, userId, candidate);
      return;
    } catch {
      // The unique index: someone took it between the check and the update.
    }
  }
  throw new Error('no free username');
}
