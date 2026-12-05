// Queries on the auth tables that Better Auth doesn't run itself.
import { and, count, eq, lt, ne, sql } from 'drizzle-orm';
import type { Db, Executor } from '../client';
import { sessions, users, verifications } from '../schema';

export async function countUsers(db: Executor): Promise<number> {
  const [row] = await db.select({ n: count() }).from(users);
  return row?.n ?? 0;
}

/** Deletes sessions and verification tokens that expired before `now`. Returns how many rows went. */
export async function deleteExpiredAuth(db: Executor, now: Date): Promise<{ sessions: number; verifications: number }> {
  const s = await db.delete(sessions).where(lt(sessions.expiresAt, now)).returning({ id: sessions.id });
  const v = await db.delete(verifications).where(lt(verifications.expiresAt, now)).returning({ id: verifications.id });
  return { sessions: s.length, verifications: v.length };
}

/** The user's role (`admin` or `user`), or undefined for an unknown id. */
export async function findUserRole(db: Executor, id: string): Promise<string | undefined> {
  const [row] = await db.select({ role: users.role }).from(users).where(eq(users.id, id));
  return row?.role;
}

/** How many admins there are besides `exceptId`. */
export async function countOtherAdmins(db: Executor, exceptId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(users)
    .where(and(eq(users.role, 'admin'), ne(users.id, exceptId)));
  return row?.n ?? 0;
}

/**
 * Keeps one admin when two sign-ups on an empty instance both became admin: checks run one at a
 * time, and an admin who finds another admin already there becomes a user. True if demoted.
 */
export async function demoteIfAdminTaken(db: Db, userId: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('first-admin'))`);
    if ((await countOtherAdmins(tx, userId)) === 0) return false;
    await tx
      .update(users)
      .set({ role: 'user' })
      .where(and(eq(users.id, userId), eq(users.role, 'admin')));
    return true;
  });
}
