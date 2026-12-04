// Who follows whom (7g). Access to follow is checked in the service with the access resolver.
import { and, asc, eq, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { Executor } from '../client';
import { users } from '../schema/auth';
import { follows } from '../schema/follows';

export type FollowView = { person: { id: string; name: string }; hasFeed: boolean; createdAt: Date };
export type FollowerView = { person: { id: string; name: string }; createdAt: Date };

/** Follows a person; following again keeps the first follow (and its feed). */
export async function insertFollow(db: Executor, followerId: string, followeeId: string): Promise<void> {
  await db.insert(follows).values({ followerId, followeeId }).onConflictDoNothing();
}

/** Ends a follow (and its feed). Returns false when there was none. */
export async function deleteFollow(db: Executor, followerId: string, followeeId: string): Promise<boolean> {
  const rows = await db
    .delete(follows)
    .where(and(eq(follows.followerId, followerId), eq(follows.followeeId, followeeId)))
    .returning({ followerId: follows.followerId });
  return rows.length > 0;
}

/** The people one user follows, by name. `followeeId` narrows it to one person. */
export function listFollows(db: Executor, followerId: string, followeeId?: string): Promise<FollowView[]> {
  return db
    .select({
      person: { id: users.id, name: users.name },
      hasFeed: sql<boolean>`${follows.feedTokenHash} is not null`,
      createdAt: follows.createdAt,
    })
    .from(follows)
    .innerJoin(users, eq(users.id, follows.followeeId))
    .where(and(eq(follows.followerId, followerId), followeeId ? eq(follows.followeeId, followeeId) : undefined))
    .orderBy(sql`lower(${users.name})`, asc(users.id));
}

/** The people who follow one user, by name. */
export function listFollowers(db: Executor, followeeId: string): Promise<FollowerView[]> {
  return db
    .select({ person: { id: users.id, name: users.name }, createdAt: follows.createdAt })
    .from(follows)
    .innerJoin(users, eq(users.id, follows.followerId))
    .where(eq(follows.followeeId, followeeId))
    .orderBy(sql`lower(${users.name})`, asc(users.id));
}

/** Ids of the people one user follows. */
export async function followeeIds(db: Executor, followerId: string): Promise<Set<string>> {
  const rows = await db.select({ id: follows.followeeId }).from(follows).where(eq(follows.followerId, followerId));
  return new Set(rows.map((r) => r.id));
}

/** Sets or clears the follow's feed token hash. Returns false when there is no such follow. */
export async function setFeedTokenHash(
  db: Executor,
  followerId: string,
  followeeId: string,
  hash: string | null,
): Promise<boolean> {
  const rows = await db
    .update(follows)
    .set({ feedTokenHash: hash })
    .where(and(eq(follows.followerId, followerId), eq(follows.followeeId, followeeId)))
    .returning({ followerId: follows.followerId });
  return rows.length > 0;
}

/** The follow a feed token hash belongs to, with the followed person's name; none when either person is banned. */
export async function findFollowByFeedHash(
  db: Executor,
  hash: string,
): Promise<{ followerId: string; followee: { id: string; name: string } } | undefined> {
  const follower = alias(users, 'follower');
  const [row] = await db
    .select({ followerId: follows.followerId, followee: { id: users.id, name: users.name } })
    .from(follows)
    .innerJoin(users, eq(users.id, follows.followeeId))
    .innerJoin(follower, eq(follower.id, follows.followerId))
    .where(and(eq(follows.feedTokenHash, hash), eq(users.banned, false), eq(follower.banned, false)));
  return row;
}

/** Whether the user is banned (a missing user counts as banned). */
export async function isBanned(db: Executor, userId: string): Promise<boolean> {
  const [row] = await db.select({ banned: users.banned }).from(users).where(eq(users.id, userId));
  return row?.banned !== false;
}
