// Search (9a): full-text on the generated `search` columns (migration 0031) plus trigram word
// similarity on titles for typos. The query text is only ever a bound parameter: Postgres splits it
// with the same `simple` parser that built the index, and each word becomes a quoted prefix term.
import { and, eq, inArray, isNull, or, type SQL, sql } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import type { Executor } from '../client';
// Subqueries spell out qualified names: Drizzle leaves columns unqualified in a one-table select.
import { events, routineRuns, routines, tasks } from '../schema';

/** Trigram word similarity a title needs to count as a typo match ("dentst" ~ "Dentist" is 0.57). */
const TYPO_THRESHOLD = 0.5;

/** The words of `q` as an AND of prefix terms (`'dent':* & 'tomorrow':*`); null when it has no words. */
const tsquery = (q: string): SQL =>
  sql`(select to_tsquery('simple', string_agg(quote_literal(lexeme) || ':*', ' & ')) from unnest(to_tsvector('simple', ${q}::text)))`;
const headline = (text: SQL, q: string): SQL<string | null> =>
  sql<
    string | null
  >`nullif(ts_headline('simple', ${text}, ${tsquery(q)}, 'StartSel="", StopSel="", MaxWords=18, MinWords=6'), '')`;
/** A full-text match on `vector`, or a title within a typo of the query. */
const matches = (vector: SQL, title: AnyPgColumn, q: string): SQL =>
  sql`(${vector} @@ ${tsquery(q)} or ${q}::text <% ${title})`;
const rank = (vector: SQL, title: AnyPgColumn, q: string): SQL.Aliased<number> =>
  sql<number>`(coalesce(ts_rank(${vector}, ${tsquery(q)}), 0) + word_similarity(${q}::text, ${title}))`
    .mapWith(Number)
    .as('rank');
const byRank: SQL = sql`"rank" desc`;

/** Lets `<%` match at TYPO_THRESHOLD for the rest of the transaction (the default, 0.6, misses one-letter typos). */
export async function setTypoThreshold(tx: Executor): Promise<void> {
  await tx.execute(sql`select set_config('pg_trgm.word_similarity_threshold', ${String(TYPO_THRESHOLD)}, true)`);
}

export type EventHit = {
  id: string;
  calendarId: string;
  title: string;
  snippet: string | null;
  allDay: boolean;
  /** The next occurrence that hasn't ended, else the last one. */
  start: Date;
  rank: number;
};

/**
 * Events on `fullCalendarIds` (the viewer's own: summary, location and description) and on
 * `titleCalendarIds` (shared with them: the summary only, and no snippet). Routine sessions and
 * task blocks on the viewer's own calendars are left out; the routine or task is the hit.
 */
export function searchEvents(
  db: Executor,
  input: {
    q: string;
    fullCalendarIds: readonly string[];
    titleCalendarIds: readonly string[];
    limit: number;
    now: Date;
  },
): Promise<EventHit[]> {
  const { q, now } = input;
  const own = inArray(events.calendarId, [...input.fullCalendarIds]);
  const full = sql`"events"."search"`;
  const titleOnly = sql`setweight(to_tsvector('simple', ${events.summary}), 'A')`;
  const vector = sql`case when ${own} then ${full} else ${titleOnly} end`;
  const block = sql`exists (select 1 from tasks t where t.scheduled_event_id = "events"."id")`;
  const occurrence = (pick: 'min' | 'max', where: SQL): SQL =>
    sql`(select ${sql.raw(pick)}(lower(i.during)) from event_instances i where i.event_id = "events"."id" ${where})`;
  return db
    .select({
      id: events.id,
      calendarId: events.calendarId,
      title: events.summary,
      snippet: sql<string | null>`case when ${own} then ${headline(
        sql`concat_ws(' ', ${events.location}, ${events.description})`,
        q,
      )} end`,
      allDay: events.allDay,
      start:
        sql<Date>`coalesce(${occurrence('min', sql`and upper(i.during) > ${now}`)}, ${occurrence('max', sql``)}, ${events.startAt})`.mapWith(
          events.startAt,
        ),
      rank: rank(vector, events.summary, q),
    })
    .from(events)
    .where(
      or(
        and(own, isNull(events.routineId), sql`not ${block}`, matches(full, events.summary, q)),
        and(inArray(events.calendarId, [...input.titleCalendarIds]), matches(titleOnly, events.summary, q)),
      ),
    )
    .orderBy(byRank)
    .limit(input.limit);
}

export type TaskHit = Pick<
  typeof tasks.$inferSelect,
  'id' | 'title' | 'projectId' | 'dueDate' | 'dueTime' | 'tz' | 'completedAt'
> & { snippet: string | null; rank: number };

/** The owner's tasks (open and done) by title and notes. */
export function searchTasks(db: Executor, input: { userId: string; q: string; limit: number }): Promise<TaskHit[]> {
  const { q } = input;
  const vector = sql`"tasks"."search"`;
  return db
    .select({
      id: tasks.id,
      title: tasks.title,
      projectId: tasks.projectId,
      dueDate: tasks.dueDate,
      dueTime: tasks.dueTime,
      tz: tasks.tz,
      completedAt: tasks.completedAt,
      snippet: headline(sql`coalesce(${tasks.notes}, '')`, q),
      rank: rank(vector, tasks.title, q),
    })
    .from(tasks)
    .where(and(eq(tasks.ownerUserId, input.userId), matches(vector, tasks.title, q)))
    .orderBy(byRank)
    .limit(input.limit);
}

export type RoutineHit = { id: string; title: string; snippet: string | null; nextStart: Date | null; rank: number };

/** The owner's routines by title and notes, with the start of their next open session. */
export function searchRoutines(
  db: Executor,
  input: { userId: string; q: string; limit: number; now: Date },
): Promise<RoutineHit[]> {
  const { q } = input;
  const vector = sql`"routines"."search"`;
  return db
    .select({
      id: routines.id,
      title: routines.title,
      snippet: headline(sql`coalesce(${routines.notes}, '')`, q),
      nextStart:
        sql<Date | null>`(select min(rr.starts_at) from routine_runs rr where rr.routine_id = "routines"."id" and rr.status = 'open' and rr.ends_at > ${input.now})`.mapWith(
          routineRuns.startsAt,
        ),
      rank: rank(vector, routines.title, q),
    })
    .from(routines)
    .where(and(eq(routines.userId, input.userId), matches(vector, routines.title, q)))
    .orderBy(byRank)
    .limit(input.limit);
}
