// Search (9a): your events, tasks and routines, plus the titles of events on calendars shared with
// you at read or higher (never their descriptions, and nothing from free/busy calendars). Each type
// is ranked in SQL (full-text rank plus trigram similarity); the lists are merged by that rank.
import { accessAtLeast, dueInstant } from '@homa/core';
import { type Db, repo } from '@homa/db';
import { accessibleCalendars } from '@/calendar';
import type { SearchHit, SearchType } from './schemas';

type Ranked = { rank: number; hit: SearchHit };

const taskWhen = (t: repo.TaskHit): Pick<SearchHit, 'when' | 'allDay'> => {
  if (!t.dueDate) return { when: null, allDay: false };
  if (!t.dueTime) return { when: `${t.dueDate}T00:00:00.000Z`, allDay: true };
  return { when: dueInstant({ date: t.dueDate, time: t.dueTime.slice(0, 5), tz: t.tz }).toISOString(), allDay: false };
};

export async function search(
  db: Db,
  userId: string,
  input: { q: string; types: readonly SearchType[]; limit: number },
  now: Date = new Date(),
): Promise<SearchHit[]> {
  const { q, types, limit } = input;
  const ranked = await db.transaction(async (tx): Promise<Ranked[]> => {
    await repo.setTypoThreshold(tx);
    const out: Ranked[] = [];
    if (types.includes('events')) {
      const calendars = await accessibleCalendars(tx, userId);
      const hits = await repo.searchEvents(tx, {
        q,
        fullCalendarIds: calendars.filter((c) => c.access === 'owner').map((c) => c.calendar.id),
        titleCalendarIds: calendars
          .filter((c) => c.access !== 'owner' && accessAtLeast(c.access, 'read'))
          .map((c) => c.calendar.id),
        limit,
        now,
      });
      for (const e of hits)
        out.push({
          rank: e.rank,
          hit: {
            type: 'event',
            id: e.id,
            title: e.title,
            snippet: e.snippet,
            when: e.start.toISOString(),
            allDay: e.allDay,
            calendarId: e.calendarId,
            start: e.start.toISOString(),
          },
        });
    }
    if (types.includes('tasks'))
      for (const t of await repo.searchTasks(tx, { userId, q, limit }))
        out.push({
          rank: t.rank,
          hit: {
            type: 'task',
            id: t.id,
            title: t.title,
            snippet: t.snippet,
            ...taskWhen(t),
            projectId: t.projectId,
            done: t.completedAt !== null,
          },
        });
    if (types.includes('routines'))
      for (const r of await repo.searchRoutines(tx, { userId, q, limit, now }))
        out.push({
          rank: r.rank,
          hit: {
            type: 'routine',
            id: r.id,
            title: r.title,
            snippet: r.snippet,
            when: r.nextStart?.toISOString() ?? null,
            allDay: false,
          },
        });
    return out;
  });
  return ranked
    .sort((a, b) => b.rank - a.rank)
    .slice(0, limit)
    .map((r) => r.hit);
}
