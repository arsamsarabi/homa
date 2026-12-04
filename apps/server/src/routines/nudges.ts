// After-session nudges (8a, "Runs and done"): when an open run has ended, its owner gets "Did you do
// {title}?" as a notification on their event-reminder channels, with Done and Skip links. One per
// run: the dedupe key and `nudged_at` are written in one transaction. Delivery then retries as any
// reminder does (backoff, up to MAX_DELIVERY_ATTEMPTS). Runs that ended over a day ago are left
// alone, so a long outage doesn't send a pile of stale questions.
import { type Db, repo } from '@homa/db';
import { notify } from '@/reminders';
import { readRunToken } from './links';

const DAY_MS = 86_400_000;
const BATCH = 200;

const ASK = {
  en: (title: string): string => `Did you do ${title}?`,
  fa: (title: string): string => `آیا ${title} را انجام دادید؟`,
};

/** Nudges the runs that ended since the last sweep. Returns how many. Safe to run twice at once. */
export function nudgeEndedRuns(db: Db, now: Date = new Date()): Promise<number> {
  return db.transaction(async (tx) => {
    const runs = await repo.claimRunsToNudge(tx, now, new Date(now.getTime() - DAY_MS), BATCH);
    const rows: repo.NewNotification[] = [];
    for (const run of runs) {
      const to = await repo.findRecipient(tx, run.userId);
      if (!to) continue;
      rows.push({
        ownerUserId: run.userId,
        eventId: run.eventId,
        recurrenceId: run.startsAt,
        routineRunId: run.id,
        title: ASK[to.language === 'fa' ? 'fa' : 'en'](run.title),
        occurrenceStart: run.startsAt,
        fireAt: now,
        dedupeKey: `routine-run:${run.id}`,
      });
    }
    await repo.setNudged(
      tx,
      runs.map((r) => r.id),
      now,
    );
    return notify(tx, rows, now);
  });
}

export type LinkAnswer =
  | { result: 'invalid' }
  | { result: 'expired' | 'used' | 'confirm' | 'answered'; title: string; language: string };

/**
 * What a one-tap link does. `apply` false only checks it (the page that asks to confirm); true
 * answers the run, once: a done or skipped run is `used`.
 */
export async function answerFromLink(
  db: Db,
  secret: string,
  token: string,
  status: 'done' | 'skipped',
  apply: boolean,
  now: Date = new Date(),
): Promise<LinkAnswer> {
  const link = readRunToken(secret, token);
  const run = link && (await repo.findRunWithRoutine(db, link.runId));
  if (!link || !run) return { result: 'invalid' };
  const about = { title: run.title, language: (await repo.findRecipient(db, run.userId))?.language ?? 'en' };
  if (link.expiresAt <= now) return { result: 'expired', ...about };
  // shortcut: "used" is the run no longer being open, so a run reopened in the app takes the link
  // again until it expires; store a used marker if that matters.
  if (run.status !== 'open' || !run.eventId) return { result: 'used', ...about };
  if (!apply) return { result: 'confirm', ...about };
  return { result: (await repo.answerOpenRun(db, run.id, status, now)) ? 'answered' : 'used', ...about };
}
