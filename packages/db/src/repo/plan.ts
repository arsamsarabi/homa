// Plan confirmations (8b): the stored result of each confirm, so a retry with the same key replays it.
import { and, eq, lt, sql } from 'drizzle-orm';
import type { Executor } from '../client';
import { planConfirmations } from '../schema';

/** Makes two plan confirms by one user wait for each other, till the end of the transaction. */
export async function lockUserPlan(tx: Executor, userId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`plan:${userId}`}))`);
}

export async function findPlanConfirmation(db: Executor, userId: string, key: string): Promise<unknown> {
  const [row] = await db
    .select({ result: planConfirmations.result })
    .from(planConfirmations)
    .where(and(eq(planConfirmations.userId, userId), eq(planConfirmations.key, key)));
  return row?.result;
}

export async function insertPlanConfirmation(
  db: Executor,
  userId: string,
  key: string,
  result: unknown,
): Promise<void> {
  await db.insert(planConfirmations).values({ userId, key, result });
}

/** Deletes confirmations made before `before`; returns how many. */
export async function deletePlanConfirmations(db: Executor, before: Date): Promise<number> {
  const rows = await db
    .delete(planConfirmations)
    .where(lt(planConfirmations.createdAt, before))
    .returning({ key: planConfirmations.key });
  return rows.length;
}
