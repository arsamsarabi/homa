// Following a person's availability (7g). You can follow anyone whose calendars you can see at
// free/busy or more; anyone else is a 404, so following can't probe what people share.
// See docs/design/phase-7g-follow-availability.md.
import { type GrantLevel, maxGrantLevel, NotFoundError, ValidationError } from '@homa/core';
import { type Db, repo } from '@homa/db';
import { accessibleCalendars } from '@/calendar';
import { newFeedToken } from './feed';

export type FollowerOut = repo.FollowerView & { level: GrantLevel };

export const listFollows = (db: Db, userId: string): Promise<repo.FollowView[]> => repo.listFollows(db, userId);

export async function follow(db: Db, userId: string, personId: string): Promise<repo.FollowView> {
  if (personId === userId) throw new ValidationError("You can't follow yourself");
  const visible = await accessibleCalendars(db, userId);
  if (!visible.some((c) => c.owner.id === personId)) throw new NotFoundError();
  if (await repo.isBanned(db, personId)) throw new NotFoundError();
  await repo.insertFollow(db, userId, personId);
  const [row] = await repo.listFollows(db, userId, personId);
  if (!row) throw new NotFoundError();
  return row;
}

export async function unfollow(db: Db, userId: string, personId: string): Promise<void> {
  if (!(await repo.deleteFollow(db, userId, personId))) throw new NotFoundError();
}

/**
 * Your followers, each with their effective level: the highest the resolver gives them across your
 * calendars, or `none` when they can no longer see any.
 */
export async function listFollowers(db: Db, userId: string): Promise<FollowerOut[]> {
  const [followers, own] = await Promise.all([repo.listFollowers(db, userId), repo.listCalendars(db, userId)]);
  const ownIds = own.map((c) => c.id);
  // shortcut: one resolver run per follower (a few queries each); batch it if follower lists grow large.
  return Promise.all(
    followers.map(async (f) => {
      const seen = await accessibleCalendars(db, f.person.id, ownIds);
      const levels = seen.flatMap((c) => (c.access === 'owner' ? [] : [c.access]));
      return { ...f, level: maxGrantLevel(levels) ?? 'none' };
    }),
  );
}

export async function removeFollower(db: Db, userId: string, personId: string): Promise<void> {
  if (!(await repo.deleteFollow(db, personId, userId))) throw new NotFoundError();
}

/** Makes (or replaces) the follow's feed link and returns its URL; the old link stops working. */
export async function makeFeed(db: Db, userId: string, personId: string, appUrl: string): Promise<string> {
  const { token, hash } = newFeedToken();
  if (!(await repo.setFeedTokenHash(db, userId, personId, hash))) throw new NotFoundError();
  return `${appUrl.replace(/\/$/, '')}/feeds/${token}.ics`;
}

/** Turns the follow's feed link off. */
export async function dropFeed(db: Db, userId: string, personId: string): Promise<void> {
  if (!(await repo.setFeedTokenHash(db, userId, personId, null))) throw new NotFoundError();
}
