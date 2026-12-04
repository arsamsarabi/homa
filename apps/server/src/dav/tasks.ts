// The CalDAV Tasks collection (9d), served when Also sync my tasks is on: each task as a VTODO
// (mapping in @homa/core's todo.ts), written through the tasks service. A client that leaves out
// CATEGORIES or RELATED-TO (Apple Reminders has neither) keeps the task's project, tags and parent.
import { instantOf, NotFoundError, parseTodo, serializeTodo, TASK_LIMITS } from '@homa/core';
import {
  checkPreconditions,
  type DavChange,
  type DavCollection,
  type DavEtag,
  type DavObject,
  type DavStore,
  overlaps,
  type Preconditions,
  type TimeRange,
} from '@homa/dav';
import { type Db, type Executor, repo } from '@homa/db';
import { completeTask, createTask, deleteTask, reopenTask, type TaskFields, updateTask } from '@/tasks/tasks-service';
import { claimName, etagOf } from './etag';

export const TASKS_COLLECTION = 'tasks';
const DAY_MS = 86_400_000;

/** When a task is due, as [start, end): a whole day for a date-only due. */
function dueSpan(t: repo.TaskRow): { start: Date; end: Date } | null {
  if (!t.dueDate) return null;
  const wall = new Date(`${t.dueDate}T${t.dueTime ?? '00:00:00'}Z`);
  const start = instantOf(wall, t.tz);
  return { start, end: t.dueTime ? start : instantOf(new Date(wall.getTime() + DAY_MS), t.tz) };
}

/** Project and tags from CATEGORIES: the current project if still named, else the first that names one. */
function fromCategories(
  categories: readonly string[],
  projects: readonly repo.ProjectRow[],
  currentProjectId: string | null,
): { projectId: string | null; tags: string[] } {
  const named = (n: string): repo.ProjectRow | undefined =>
    projects.find((p) => p.name.toLowerCase() === n.toLowerCase());
  const current = projects.find((p) => p.id === currentProjectId);
  const project =
    current && categories.some((c) => c.toLowerCase() === current.name.toLowerCase())
      ? current
      : categories.map(named).find(Boolean);
  const tags = categories
    .filter((c) => !project || c.toLowerCase() !== project.name.toLowerCase())
    .map((c) => c.slice(0, TASK_LIMITS.tagName))
    .slice(0, TASK_LIMITS.tagsPerTask);
  return { projectId: project?.id ?? null, tags };
}

export function taskObjects(db: Db, userId: string): Omit<DavStore, 'user' | 'collections'> {
  const scope: repo.DavScope = { userId };

  async function serialize(ex: Executor, uids: readonly string[]): Promise<DavObject[]> {
    // shortcut: reads all the person's tasks to name parents and projects; fine at personal scale.
    const [all, projects, etags] = await Promise.all([
      repo.listOwnerTasks(ex, userId),
      repo.listProjects(ex, userId),
      repo.davEtags(ex, scope, uids),
    ]);
    const byId = new Map(all.map((t) => [t.id, t]));
    const projectName = new Map(projects.map((p) => [p.id, p.name]));
    const wanted = new Set(uids);
    return all.flatMap((t): DavObject[] => {
      const known = etags.get(t.uid);
      if (!wanted.has(t.uid) || !known) return [];
      const project = t.projectId ? projectName.get(t.projectId) : undefined;
      const ics = serializeTodo({
        ...t,
        parentUid: t.parentId ? (byId.get(t.parentId)?.uid ?? null) : null,
        categories: [...(project ? [project] : []), ...t.tags],
      });
      return [{ name: known.name, etag: etagOf(known.seq) ?? '', ics }];
    });
  }

  return {
    async list(_c: DavCollection, range: TimeRange | null): Promise<DavEtag[]> {
      const etags = await repo.davEtags(db, scope);
      let uids = [...etags.keys()];
      if (range) {
        const due = new Map((await repo.listOwnerTasks(db, userId)).map((t) => [t.uid, dueSpan(t)]));
        // A task without a due matches every range (RFC 4791 9.9).
        uids = uids.filter((u) => {
          const span = due.get(u);
          return !span || overlaps(range, span.start, span.end);
        });
      }
      return uids.flatMap((uid): DavEtag[] => {
        const known = etags.get(uid);
        return known ? [{ name: known.name, etag: etagOf(known.seq) ?? '' }] : [];
      });
    },

    get: async (_c: DavCollection, names: readonly string[]): Promise<DavObject[]> =>
      serialize(db, [...(await repo.davUidsByName(db, scope, names)).values()]),

    changes: (_c: DavCollection, since: number): Promise<DavChange[]> => repo.davChangesSince(db, scope, since),

    async put(
      _c: DavCollection,
      name: string,
      ics: string,
      pre: Preconditions,
    ): Promise<{ etag: string; created: boolean }> {
      const floatingTz = (await repo.findSettings(db, userId))?.homeTz ?? 'UTC';
      const todo = parseTodo(ics, { floatingTz });
      const { uid } = todo;
      const created = await db.transaction(async (tx) => {
        await claimName(tx, scope, name, uid, pre);
        const [existing] = await repo.listOwnerTasksByUid(tx, userId, [uid]);
        const fields: Partial<TaskFields> & Pick<TaskFields, 'title' | 'tz'> = {
          title: todo.title,
          notes: todo.notes,
          priority: todo.priority,
          dueDate: todo.dueDate,
          dueTime: todo.dueTime,
          tz: todo.tz,
          rrule: todo.rrule,
        };
        if (todo.categories)
          Object.assign(
            fields,
            fromCategories(todo.categories, await repo.listProjects(tx, userId), existing?.projectId ?? null),
          );
        if (todo.parentUid !== undefined) {
          const [parent] = todo.parentUid ? await repo.listOwnerTasksByUid(tx, userId, [todo.parentUid]) : [];
          fields.parentId = parent?.id ?? null;
        }
        const t = existing
          ? await updateTask(tx, userId, existing.id, fields)
          : await createTask(tx, userId, fields, uid);
        if (todo.completed && !t.completedAt) await completeTask(tx, userId, t.id);
        if (!todo.completed && t.completedAt) await reopenTask(tx, userId, t.id);
        return !existing;
      });
      const etag = etagOf((await repo.davEtags(db, scope, [uid])).get(uid)?.seq);
      if (!etag) throw new NotFoundError();
      return { etag, created };
    },

    async remove(_c: DavCollection, name: string, pre: Preconditions): Promise<void> {
      await db.transaction(async (tx) => {
        const at = await repo.lockDavObject(tx, scope, name);
        const [t] = at ? await repo.listOwnerTasksByUid(tx, userId, [at.uid]) : [];
        if (!at || !t) throw new NotFoundError();
        checkPreconditions(etagOf(at.seq), pre);
        await deleteTask(tx, userId, t.id);
      });
    },
  };
}
