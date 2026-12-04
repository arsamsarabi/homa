// The MCP tools (9b, decision 5). Each one calls Homa's own REST API in-process with the caller's
// key, so validation, access rules and scopes are exactly the REST ones and can't drift apart.
// Write tools also check the `write` scope first, to answer a read-only key with a clear error.
import { freeSlots, mergeBusy } from '@homa/core/availability';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { Scope } from '@/api-keys';

/** One REST call as the key's user: the status and the parsed JSON body (null when empty). */
export type Dispatch = (method: string, path: string, body?: unknown) => Promise<{ status: number; body: unknown }>;

export type ToolContext = { userId: string; scopes: readonly Scope[]; api: Dispatch };

export const READ_ONLY_KEY = 'This API key is read-only. Make a key with the write scope to change things.';

const Instant = z
  .string()
  .datetime({ offset: true })
  .describe('An ISO 8601 date-time with an offset, e.g. 2030-03-04T09:00:00Z');
const Id = z.string().uuid();

const ok = (value: unknown): CallToolResult => ({ content: [{ type: 'text', text: JSON.stringify(value ?? null) }] });
const fail = (message: string): CallToolResult => ({ isError: true, content: [{ type: 'text', text: message }] });

/** A REST answer as a tool result: its JSON on success, its `error` message otherwise. */
function toResult(res: { status: number; body: unknown }): CallToolResult {
  if (res.status < 400) return ok(res.body);
  const error = (res.body as { error?: unknown } | null)?.error;
  return fail(typeof error === 'string' ? error : `Request failed (${res.status})`);
}

const rest = async (ctx: ToolContext, method: string, path: string, body?: unknown): Promise<CallToolResult> =>
  toResult(await ctx.api(method, path, body));

const query = (params: Record<string, string | undefined>): string => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined) q.set(k, v);
  return q.toString();
};

/** The person's home zone from settings, else UTC. */
async function homeTz(ctx: ToolContext): Promise<string> {
  const res = await ctx.api('GET', '/settings');
  const tz = (res.body as { homeTz?: string | null } | null)?.homeTz;
  return res.status === 200 && tz ? tz : 'UTC';
}

/** The first calendar the person owns and can write to. */
async function defaultCalendarId(ctx: ToolContext): Promise<string | undefined> {
  const res = await ctx.api('GET', '/calendars');
  const cals = res.status === 200 ? (res.body as { id: string; access: string; readOnly: boolean }[]) : [];
  return cals.find((c) => c.access === 'owner' && !c.readOnly)?.id;
}

export function registerTools(server: McpServer, ctx: ToolContext): void {
  const canWrite = ctx.scopes.includes('write');
  const read = { readOnlyHint: true, openWorldHint: false };
  const write = { readOnlyHint: false, openWorldHint: false };
  /** A write tool: refused for a read-only key before anything runs. */
  const writer =
    <A>(run: (args: A) => Promise<CallToolResult>) =>
    (args: A): Promise<CallToolResult> =>
      canWrite ? run(args) : Promise.resolve(fail(READ_ONLY_KEY));

  // Calendar
  server.registerTool(
    'list_events',
    {
      description: 'Event occurrences between two instants (at most 400 days), from your calendars and shared ones.',
      inputSchema: { from: Instant, to: Instant },
      annotations: read,
    },
    ({ from, to }) => rest(ctx, 'GET', `/occurrences?${query({ from, to })}`),
  );
  server.registerTool(
    'find_free_time',
    {
      description:
        'Gaps of at least `minutes` between two instants (at most 92 days) when you, and anyone in `people`, are free.',
      inputSchema: {
        from: Instant,
        to: Instant,
        minutes: z.number().int().min(5).max(1440),
        people: z.array(z.string().min(1)).max(49).optional().describe('Other people’s user ids'),
      },
      annotations: read,
    },
    async ({ from, to, minutes, people }) => {
      const res = await ctx.api('POST', '/availability', { from, to, userIds: [ctx.userId, ...(people ?? [])] });
      if (res.status >= 400) return toResult(res);
      const busy = (res.body as { people: { busy: { start: string; end: string }[] }[] }).people
        .flatMap((p) => p.busy)
        .map((b) => ({ start: new Date(b.start), end: new Date(b.end) }));
      const [start, end] = [new Date(from), new Date(to)];
      const free = freeSlots(mergeBusy(busy, start, end), start, end, minutes);
      return ok({ free: free.map((f) => ({ start: f.start.toISOString(), end: f.end.toISOString() })) });
    },
  );
  const EventFields = {
    summary: z.string().min(1).max(500),
    start: Instant,
    end: Instant,
    allDay: z.boolean().optional().describe('For all-day events, start and end are UTC midnights'),
    description: z.string().max(10_000).optional(),
    location: z.string().max(500).optional(),
    rrule: z.string().max(1000).optional().describe('An RRULE value like FREQ=WEEKLY;BYDAY=MO'),
    tz: z.string().optional().describe('IANA time zone; default: your home zone'),
  };
  server.registerTool(
    'create_event',
    {
      description: 'Create an event. Default calendar: your first own calendar.',
      inputSchema: { ...EventFields, calendarId: Id.optional() },
      annotations: write,
    },
    writer(async (args: { calendarId?: string; tz?: string } & Record<string, unknown>) => {
      const calendarId = args.calendarId ?? (await defaultCalendarId(ctx));
      if (!calendarId) return fail('You have no calendar to add events to.');
      return rest(ctx, 'POST', '/events', { ...args, calendarId, tz: args.tz ?? (await homeTz(ctx)) });
    }),
  );
  const Scope = {
    scope: z.enum(['this', 'following', 'all']).optional().describe('For recurring events; default all'),
    recurrenceId: Instant.optional().describe('The occurrence, with scope this or following'),
  };
  server.registerTool(
    'update_event',
    {
      description: 'Change an event (only the fields given).',
      inputSchema: {
        id: Id,
        ...Scope,
        summary: EventFields.summary.optional(),
        start: Instant.optional(),
        end: Instant.optional(),
        description: EventFields.description,
        location: EventFields.location,
        calendarId: Id.optional(),
      },
      annotations: write,
    },
    writer(async ({ id, scope, recurrenceId, ...patch }: { id: string; scope?: string; recurrenceId?: string }) =>
      rest(ctx, 'PATCH', `/events/${id}?${query({ scope, recurrenceId })}`, patch),
    ),
  );
  server.registerTool(
    'delete_event',
    {
      description: 'Delete an event.',
      inputSchema: { id: Id, ...Scope },
      annotations: { ...write, destructiveHint: true },
    },
    writer(({ id, scope, recurrenceId }: { id: string; scope?: string; recurrenceId?: string }) =>
      rest(ctx, 'DELETE', `/events/${id}?${query({ scope, recurrenceId })}`),
    ),
  );

  // Tasks
  server.registerTool(
    'list_tasks',
    {
      description: 'Your open tasks, soonest due first; with completed: true, the most recently completed ones.',
      inputSchema: { completed: z.boolean().optional() },
      annotations: read,
    },
    ({ completed }) =>
      rest(ctx, 'GET', `/tasks?${query({ completed: completed === undefined ? undefined : String(completed) })}`),
  );
  server.registerTool(
    'create_task',
    {
      description: 'Create a task in your Inbox (or a project).',
      inputSchema: {
        title: z.string().min(1).max(500),
        notes: z.string().max(10_000).optional(),
        dueDate: z.string().date().optional().describe('YYYY-MM-DD'),
        dueTime: z
          .string()
          .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
          .optional()
          .describe('HH:MM, with dueDate'),
        priority: z.number().int().min(0).max(3).optional(),
        estimateMinutes: z.number().int().min(1).optional(),
        projectId: Id.optional(),
      },
      annotations: write,
    },
    writer(async (args: Record<string, unknown>) => rest(ctx, 'POST', '/tasks', { ...args, tz: await homeTz(ctx) })),
  );
  server.registerTool(
    'complete_task',
    { description: 'Mark a task done.', inputSchema: { id: Id }, annotations: write },
    writer(({ id }: { id: string }) => rest(ctx, 'POST', `/tasks/${id}/complete`)),
  );

  // Routines
  server.registerTool(
    'list_routines',
    { description: 'Your routines, each with its next open session (nextRun).', annotations: read },
    () => rest(ctx, 'GET', '/routines'),
  );
  server.registerTool(
    'mark_session',
    {
      description: "Mark a routine session (a routine's nextRun id) done or skipped.",
      inputSchema: { id: Id, status: z.enum(['done', 'skipped']) },
      annotations: write,
    },
    writer(({ id, status }: { id: string; status: string }) => rest(ctx, 'PATCH', `/routine-runs/${id}`, { status })),
  );

  // Planning
  server.registerTool(
    'plan_tasks',
    {
      description:
        'Preview a plan: proposed time blocks for your due tasks between two days. Changes nothing; confirm_plan books it.',
      inputSchema: {
        from: z.string().date().describe('First day, YYYY-MM-DD, today or later'),
        to: z.string().date().describe('Last day, YYYY-MM-DD'),
        taskIds: z.array(Id).optional().describe('Default: overdue tasks and those due by the last day'),
      },
      annotations: read,
    },
    async ({ from, to, taskIds }) =>
      rest(ctx, 'POST', '/plan/preview', { range: { from, to }, tz: await homeTz(ctx), taskIds, replanBlocked: false }),
  );
  server.registerTool(
    'confirm_plan',
    {
      description: "Book task blocks (usually plan_tasks' proposal) as events. Default calendar: your first own.",
      inputSchema: {
        blocks: z.array(z.object({ taskId: Id, start: Instant, end: Instant })).min(1),
        calendarId: Id.optional(),
      },
      annotations: write,
    },
    writer(async ({ blocks, calendarId }: { blocks: unknown[]; calendarId?: string }) => {
      const calendar = calendarId ?? (await defaultCalendarId(ctx));
      if (!calendar) return fail('You have no calendar to add blocks to.');
      return rest(ctx, 'POST', '/plan/confirm', { calendarId: calendar, blocks, idempotencyKey: crypto.randomUUID() });
    }),
  );

  // Search
  server.registerTool(
    'search',
    {
      description: 'Find your events, tasks and routines (and event titles shared with you), best first.',
      inputSchema: { q: z.string().min(1).max(200) },
      annotations: read,
    },
    ({ q }) => rest(ctx, 'GET', `/search?${query({ q })}`),
  );
}
