# Trip and window polls (7c) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Two new poll modes. In a trip poll people paint free days; in a window poll they paint free half-hours. Homa ranks the trips or start times that fit the organizer's rules, and the organizer picks one. Spec: `docs/design/phase-7c-poll-modes.md`.

**Architecture:**
- A poll keeps its `mode` (`slots` | `trip` | `window`) and its per-mode rules on `polls`.
- Painted answers are rows in a new `poll_marks` table: one row per (participant, cell instant) with a level.
- Pure functions in `@homa/core` do three things: turn a poll's rules into cells and candidates, decide each person's level for a candidate, and rank the candidates. The server and the web app share them.
- Slot polls don't change, except that finalizing now also fills `final_start`/`final_end`, which every mode reads.

**Tech Stack:**
- Server: Bun, Hono + zod-openapi, Drizzle/Postgres.
- Shared: `Temporal` (global polyfill, as `suggestSlots` uses).
- Web: React 19 + Mantine 9 + react-query, i18next en/fa.
- E2e: Playwright.

**Conventions (read first):**
- Playbooks: the server's is `apps/server/AGENTS.md` (SQL only in `packages/db/src/repo`, typed errors from `@homa/core`, `@/` imports, explicit return types). The web's is `apps/web/AGENTS.md`.
- DB tests: from `apps/server`, run `TEST_DATABASE_URL=postgres://homa:homa@127.0.0.1:55434/postgres bun test`. Without the variable they skip silently.
- Core tests: from `packages/core`, run `bun test src/polls`.
- Web tests: from `apps/web`, run `bun test src/pages/polls src/pages/guest-poll`.
- After route or schema changes, run `bun run openapi` from the repo root and commit `packages/api-client`.
- All-day events are stored as UTC midnights, with the end exclusive (`docs/product/architecture.md`).
- The CHANGELOG entry goes in the same commit as the user-visible change (Task 8).
- Never use `--no-verify`. Run `graphify update .` after code changes (it isn't committed).

---

## File structure

**Core / DB**
- Create `packages/core/src/polls/painted.ts` and `painted.test.ts`: cells, candidates, person levels, ranking.
- Modify `packages/core/src/polls/polls.ts` (`POLL_LIMITS`) and `packages/core/src/polls/index.ts` (exports).
- Modify `packages/db/src/schema/polls.ts`: mode columns and the `pollMarks` table.
- Create `packages/db/drizzle/0027_poll_modes.sql`: generated, then read, plus a hand-written backfill.
- Modify `packages/db/src/repo/polls.ts`: `listMarks`, `replaceMarks`.

**Server**
- Modify `apps/server/src/polls/schemas.ts`, `responses.ts`, `polls-service.ts`, `guests-service.ts`, `routes.ts`, `guest-routes.ts`, `poll-ics.ts`.
- Create `apps/server/src/polls/painted-service.ts`: the mode rules and cell checks, the candidate view, saving marks, prefill cells and the finalize pick.
- Create the test `apps/server/src/polls/painted.test.ts`.

**Web**
- Create `apps/web/src/pages/polls/PaintGrid.tsx`, `PaintGrid.module.css`, `PaintGrid.test.tsx`.
- Create `apps/web/src/pages/polls/PaintBallot.tsx`: the level picker, the grid and Save. Members and guests both use it.
- Create `apps/web/src/pages/polls/ModeFields.tsx`: the trip and window fields for the editor.
- Create `apps/web/src/pages/polls/CandidateResults.tsx`.
- Modify `PollEditor.tsx`, `PollPage.tsx`, `FinalizeModal.tsx`, `MemberBallot.tsx`, `PollsPage.tsx`, `apps/web/src/pages/guest-poll/GuestPollPage.tsx`, `apps/web/src/hooks/polls/usePolls.ts`, `useGuestPoll.ts`, `apps/web/src/services/polls/polls.ts`.
- Modify the locales: `apps/web/src/lib/i18n/locales/en.json` and `fa.json`.

**Docs / e2e**
- Create `e2e/poll-modes.spec.ts` and `docs/qa/phase-7c-poll-modes.md`.
- Modify `docs/CHANGELOG.md` (Task 8), `docs/design/phase-7-polls.md` (7c status) and `docs/product/implementation-plan.md`.

---

### Task 1: Core — cells, candidates, ranking (pure)

**Files:**
- Create `packages/core/src/polls/painted.ts` and `packages/core/src/polls/painted.test.ts`.
- Modify `packages/core/src/polls/polls.ts` and `packages/core/src/polls/index.ts`.

- [ ] **Step 1: Limits.** Add the following to `POLL_LIMITS` in `polls.ts`:

```ts
  /** Trip polls: the longest window, in days, and the most nights. */
  tripDays: 92,
  maxNights: 30,
  /** Window polls: the longest window, in days. */
  windowDays: 31,
  /** Candidates a painted poll's results show at most. */
  candidates: 30,
  /** Marks one person can save (31 days of half-hours). */
  marks: 1_500,
```

- [ ] **Step 2: Write the failing tests** in `painted.test.ts`:

```ts
import { describe, expect, test } from 'bun:test';
import { type PaintDef, type Person, paintCells, paintCandidates, personOn, rankCandidates } from './painted';

const trip = (o: Partial<Extract<PaintDef, { mode: 'trip' }>> = {}): PaintDef => ({
  mode: 'trip', from: '2031-08-01', to: '2031-08-10', tz: 'Europe/London',
  minNights: 2, maxNights: 2, startDays: null, weekend: false, ...o,
});
const win = (o: Partial<Extract<PaintDef, { mode: 'window' }>> = {}): PaintDef => ({
  mode: 'window', from: '2031-03-03', to: '2031-03-03', tz: 'Europe/London',
  dayFrom: 18 * 60, dayTo: 21 * 60, durationMinutes: 120, ...o,
});
const day = (d: string, tz = 'Europe/London'): number =>
  Temporal.PlainDate.from(d).toZonedDateTime({ timeZone: tz }).epochMilliseconds;

describe('paintCells', () => {
  test('a trip has one cell per day, at local midnight', () => {
    const cells = paintCells(trip());
    expect(cells).toHaveLength(10);
    expect(cells[0]?.getTime()).toBe(day('2031-08-01'));
  });
  test('a window has half-hours inside the daily hours', () => {
    expect(paintCells(win()).map((c) => c.toISOString())).toEqual([
      '2031-03-03T18:00:00.000Z', '2031-03-03T18:30:00.000Z', '2031-03-03T19:00:00.000Z',
      '2031-03-03T19:30:00.000Z', '2031-03-03T20:00:00.000Z', '2031-03-03T20:30:00.000Z',
    ]);
  });
  test('a day that loses an hour keeps every local half-hour once', () => {
    const cells = paintCells(win({ from: '2031-03-30', to: '2031-03-30', dayFrom: 0, dayTo: 240, durationMinutes: 30 }));
    expect(new Set(cells.map((c) => c.getTime())).size).toBe(cells.length);
  });
});

describe('paintCandidates', () => {
  test('a trip covers nights + 1 days and stays inside the window', () => {
    const c = paintCandidates(trip());
    expect(c).toHaveLength(8); // starts 1..8 Aug, 2 nights each
    expect(c[0]?.cells).toHaveLength(3);
    expect(c[0]?.nights).toBe(2);
  });
  test('start days limit the first day (bit 0 is Sunday)', () => {
    // 1 Aug 2031 is a Friday: bit 5.
    const c = paintCandidates(trip({ startDays: 1 << 5 }));
    expect(c.map((x) => x.start.getTime())).toEqual([day('2031-08-01'), day('2031-08-08')]);
  });
  test('weekend needs a Saturday night inside the trip', () => {
    const c = paintCandidates(trip({ minNights: 1, maxNights: 1, weekend: true }));
    expect(c.map((x) => x.start.getTime())).toEqual([day('2031-08-02'), day('2031-08-09')]);
  });
  test('a window start must end by the daily end', () => {
    expect(paintCandidates(win()).map((x) => x.start.toISOString())).toEqual([
      '2031-03-03T18:00:00.000Z', '2031-03-03T18:30:00.000Z', '2031-03-03T19:00:00.000Z',
    ]);
    expect(paintCandidates(win())[0]?.cells).toHaveLength(4);
  });
});

describe('personOn', () => {
  const cells = [new Date(1), new Date(2)];
  const m = (a: string | undefined, b: string | undefined): Map<number, 'free' | 'maybe' | 'cannot'> =>
    new Map(
      [[1, a], [2, b]].filter((x): x is [number, 'free' | 'maybe' | 'cannot'] => Boolean(x[1])),
    );
  test.each([
    ['free', 'free', 'free'],
    ['free', 'maybe', 'maybe'],
    ['maybe', 'cannot', 'cannot'],
    ['free', undefined, 'unknown'],
    [undefined, 'cannot', 'cannot'],
  ] as const)('%s + %s = %s', (a, b, want) => expect(personOn(cells, m(a, b))).toBe(want));
});

describe('rankCandidates', () => {
  const c = paintCandidates(win());
  const all = (level: 'free' | 'maybe' | 'cannot'): Map<number, typeof level> =>
    new Map(paintCells(win()).map((x) => [x.getTime(), level]));
  const p = (id: string, marks: Map<number, 'free' | 'maybe' | 'cannot'>, required = false): Person => ({
    participantId: id, required, marks,
  });

  test('a required person who can\'t makes it ineligible', () => {
    const r = rankCandidates(c, [p('a', all('cannot'), true), p('b', all('free'))], 1);
    expect(r.every((x) => !x.eligible)).toBe(true);
    expect(r[0]?.reason).toEqual({ requiredCannot: ['a'] });
  });
  test('maybe counts half a point and toward the quorum', () => {
    const r = rankCandidates(c, [p('a', all('maybe')), p('b', all('free'))], null);
    expect(r[0]).toMatchObject({ points: 1.5, eligible: true, free: ['b'], maybe: ['a'] });
  });
  test('ties go to fewer maybes, then the earlier start', () => {
    const late = new Map(all('free'));
    late.set(paintCells(win())[0]!.getTime(), 'maybe');
    const r = rankCandidates(c, [p('a', late)], null);
    expect(r.map((x) => x.start.toISOString())).toEqual([
      '2031-03-03T18:30:00.000Z', '2031-03-03T19:00:00.000Z', '2031-03-03T18:00:00.000Z',
    ]);
  });
  test('longer trips win a tie, and at most `max` come back', () => {
    const t = trip({ minNights: 1, maxNights: 3 });
    const free = new Map(paintCells(t).map((x) => [x.getTime(), 'free' as const]));
    const r = rankCandidates(paintCandidates(t), [p('a', free)], null, 5);
    expect(r).toHaveLength(5);
    expect(r[0]?.nights).toBe(3);
  });
});
```

- [ ] **Step 3: Run `cd packages/core && bun test src/polls/painted`.** Expected: FAIL, because `./painted` doesn't exist yet.

- [ ] **Step 4: Implement `painted.ts`:**

```ts
// Painted polls (trips and windows): people mark days or half-hours free, maybe or can't, and Homa
// ranks every trip or start time that fits the rules. Pure, so the server and the web app agree.
// See docs/design/phase-7c-poll-modes.md ("Scoring").
import { POLL_LIMITS } from './polls';

export type Level = 'free' | 'maybe' | 'cannot';
export type PersonLevel = Level | 'unknown';

/** A painted poll's rules. Dates are ISO calendar days in `tz`, both ends included. */
export type PaintDef =
  | {
      mode: 'trip';
      from: string;
      to: string;
      tz: string;
      minNights: number;
      maxNights: number;
      /** Allowed start weekdays as bits, bit 0 = Sunday; null = any. */
      startDays: number | null;
      /** The trip must cover a Saturday night. */
      weekend: boolean;
    }
  | {
      mode: 'window';
      from: string;
      to: string;
      tz: string;
      /** Daily hours, minutes after midnight. */
      dayFrom: number;
      dayTo: number;
      durationMinutes: number;
    };

/** A trip or start time: the cells it covers, and for trips the nights. */
export type Candidate = { start: Date; end: Date; nights: number | null; cells: Date[] };

export type Person = { participantId: string; required: boolean; marks: ReadonlyMap<number, Level> };

export type CandidateResult = {
  start: Date;
  end: Date;
  nights: number | null;
  points: number;
  free: string[];
  maybe: string[];
  cannot: string[];
  unknown: string[];
  eligible: boolean;
  reason: { requiredCannot: string[] } | { needed: number; have: number } | null;
};

const HALF_HOUR = 30 * 60_000;

function days(from: string, to: string): Temporal.PlainDate[] {
  const out: Temporal.PlainDate[] = [];
  for (let d = Temporal.PlainDate.from(from); Temporal.PlainDate.compare(d, Temporal.PlainDate.from(to)) <= 0; d = d.add({ days: 1 }))
    out.push(d);
  return out;
}

const midnight = (d: Temporal.PlainDate, tz: string): Date =>
  new Date(d.toZonedDateTime({ timeZone: tz }).epochMilliseconds);

/** The instant `minutes` after local midnight on `d`, or null when that wall time doesn't exist. */
function wallAt(d: Temporal.PlainDate, minutes: number, tz: string): Date | null {
  const wall = d.toPlainDateTime().add({ minutes });
  const z = wall.toZonedDateTime(tz, { disambiguation: 'compatible' });
  // Skip times a clock change jumps over: they come back as a different wall time.
  return Temporal.PlainDateTime.compare(z.toPlainDateTime(), wall) === 0 ? new Date(z.epochMilliseconds) : null;
}

/** Every cell people can paint: each day's midnight (trips), or each half-hour inside the daily hours (windows). */
export function paintCells(def: PaintDef): Date[] {
  if (def.mode === 'trip') return days(def.from, def.to).map((d) => midnight(d, def.tz));
  const out = new Map<number, Date>();
  for (const d of days(def.from, def.to))
    for (let m = def.dayFrom; m < def.dayTo; m += 30) {
      const at = wallAt(d, m, def.tz);
      if (at) out.set(at.getTime(), at);
    }
  return [...out.values()].sort((a, b) => a.getTime() - b.getTime());
}

/** Every trip (start day × nights) or start time that fits the rules, in start order. */
export function paintCandidates(def: PaintDef): Candidate[] {
  const all = days(def.from, def.to);
  const out: Candidate[] = [];
  if (def.mode === 'trip') {
    for (const [i, first] of all.entries()) {
      if (def.startDays !== null && !(def.startDays & (1 << (first.dayOfWeek % 7)))) continue;
      for (let n = def.minNights; n <= def.maxNights && i + n < all.length; n++) {
        const covered = all.slice(i, i + n + 1);
        // A Saturday night: a covered Saturday that isn't the last day.
        if (def.weekend && !covered.slice(0, -1).some((d) => d.dayOfWeek === 6)) continue;
        out.push({
          start: midnight(first, def.tz),
          end: midnight(first.add({ days: n + 1 }), def.tz),
          nights: n,
          cells: covered.map((d) => midnight(d, def.tz)),
        });
      }
    }
    return out;
  }
  const length = def.durationMinutes * 60_000;
  for (const d of all)
    for (let m = def.dayFrom; m + def.durationMinutes <= def.dayTo; m += 30) {
      const start = wallAt(d, m, def.tz);
      if (!start) continue;
      const cells: Date[] = [];
      for (let t = start.getTime(); t < start.getTime() + length; t += HALF_HOUR) cells.push(new Date(t));
      out.push({ start, end: new Date(start.getTime() + length), nights: null, cells });
    }
  return out;
}

/** One person's level for a candidate: can't beats unknown beats maybe beats free. */
export function personOn(cells: readonly Date[], marks: ReadonlyMap<number, Level>): PersonLevel {
  let level: PersonLevel = 'free';
  for (const c of cells) {
    const m = marks.get(c.getTime());
    if (m === 'cannot') return 'cannot';
    if (!m) level = 'unknown';
    else if (m === 'maybe' && level === 'free') level = 'maybe';
  }
  return level;
}

/**
 * The best `max` candidates: eligible ones first (no required person can't, and free + maybe reach
 * the quorum, or everyone when null), then by points (free 1, maybe ½), fewer maybes, more nights,
 * and the earlier start.
 */
export function rankCandidates(
  candidates: readonly Candidate[],
  people: readonly Person[],
  quorum: number | null,
  max: number = POLL_LIMITS.candidates,
): CandidateResult[] {
  const needed = quorum ?? people.length;
  const results = candidates.map((c): CandidateResult => {
    const by: Record<PersonLevel, string[]> = { free: [], maybe: [], cannot: [], unknown: [] };
    for (const p of people) by[personOn(c.cells, p.marks)].push(p.participantId);
    const requiredCannot = people.filter((p) => p.required && by.cannot.includes(p.participantId)).map((p) => p.participantId);
    const have = by.free.length + by.maybe.length;
    const reason = requiredCannot.length ? { requiredCannot } : have < needed ? { needed, have } : null;
    return {
      start: c.start,
      end: c.end,
      nights: c.nights,
      points: by.free.length + by.maybe.length / 2,
      ...by,
      eligible: !reason,
      reason,
    };
  });
  results.sort(
    (a, b) =>
      Number(b.eligible) - Number(a.eligible) ||
      b.points - a.points ||
      a.maybe.length - b.maybe.length ||
      (b.nights ?? 0) - (a.nights ?? 0) ||
      a.start.getTime() - b.start.getTime(),
  );
  return results.slice(0, max);
}
```

- [ ] **Step 5: Export from `index.ts`:**

```ts
export {
  type Candidate,
  type CandidateResult,
  type Level,
  type PaintDef,
  type Person,
  type PersonLevel,
  paintCandidates,
  paintCells,
  personOn,
  rankCandidates,
} from './painted';
```

Check that `packages/core/src/index.ts` re-exports `./polls` (it already exports `rankSlots`). Add these names wherever `rankSlots` is listed.

- [ ] **Step 6: Run the tests.** From `packages/core`, run `bun test src/polls` and `bunx tsc --noEmit -p .`. Expected: PASS. If the daylight-saving test fails, fix `wallAt`, not the test.

- [ ] **Step 7: Commit.** Run `git add packages/core && git commit -m "Score painted polls: cells, candidates and ranking"`.

---

### Task 2: Schema, migration and repo

**Files:**
- Modify `packages/db/src/schema/polls.ts` and `packages/db/src/repo/polls.ts`.
- Create `packages/db/drizzle/0027_poll_modes.sql`.

- [ ] **Step 1: Schema.**
  - In `polls.ts` (schema), set `POLL_MODES = ['slots', 'trip', 'window'] as const` and `export const MARK_LEVELS = ['free', 'maybe', 'cannot'] as const`.
  - Import `date` from `drizzle-orm/pg-core`. Add these columns to `polls`, after `joinVersion`:

```ts
    /** Trip and window polls: the days people paint, inclusive, in the poll's zone. */
    windowFrom: date('window_from', { mode: 'string' }),
    windowTo: date('window_to', { mode: 'string' }),
    minNights: integer('min_nights'),
    maxNights: integer('max_nights'),
    /** Allowed trip start weekdays as bits (bit 0 = Sunday); null = any. */
    startDays: integer('start_days'),
    /** The trip must cover a Saturday night. */
    weekend: boolean('weekend').notNull().default(false),
    /** Window polls: daily hours, minutes after midnight. */
    dayFrom: integer('day_from'),
    dayTo: integer('day_to'),
    /** The chosen time, for every mode (UTC midnights for a trip, like all-day events). */
    finalStart: timestamp('final_start', { withTimezone: true }),
    finalEnd: timestamp('final_end', { withTimezone: true }),
```

  Add these checks:

```ts
    check(
      'polls_mode_fields',
      sql`case ${t.mode}
        when 'slots' then ${t.windowFrom} is null and ${t.minNights} is null and ${t.dayFrom} is null
        when 'trip' then ${t.windowFrom} is not null and ${t.windowTo} >= ${t.windowFrom}
          and ${t.minNights} between 1 and 30 and ${t.maxNights} between ${t.minNights} and 30
        else ${t.windowFrom} is not null and ${t.windowTo} >= ${t.windowFrom}
          and ${t.dayFrom} between 0 and 1410 and ${t.dayTo} between ${t.dayFrom} + 30 and 1440 end`,
    ),
```

  Add the table:

```ts
/** Painted answers: one row per participant and cell (a day's midnight, or a half-hour). A missing row is unknown. */
export const pollMarks = pgTable(
  'poll_marks',
  {
    participantId: uuid('participant_id')
      .notNull()
      .references(() => pollParticipants.id, { onDelete: 'cascade' }),
    at: timestamp('at', { withTimezone: true }).notNull(),
    level: text('level', { enum: MARK_LEVELS }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.participantId, t.at] })],
);
```

  Make sure the schema index (`packages/db/src/schema/index.ts`) exports it the way it exports `pollAnswers`.

- [ ] **Step 2: Generate the migration.** Run `cd packages/db && bun run generate poll_modes`.
  - Read the SQL end to end. It should only add the columns, the check, the `poll_marks` table and its foreign key.
  - If it re-creates anything earlier, trim it, following the `homa-drizzle-migration-snapshot` skill.
  - Then append the backfill:

```sql
--> statement-breakpoint
UPDATE "polls" SET "final_start" = s."start_at", "final_end" = s."end_at"
FROM "poll_slots" s WHERE s."id" = "polls"."final_slot_id";
```

- [ ] **Step 3: Repo.** Add the following to `packages/db/src/repo/polls.ts`, importing `pollMarks`:

```ts
export type PollMarkRow = typeof pollMarks.$inferSelect;

export const listMarks = (db: Executor, pollIds: readonly string[]): Promise<PollMarkRow[]> =>
  pollIds.length
    ? db
        .select({ participantId: pollMarks.participantId, at: pollMarks.at, level: pollMarks.level })
        .from(pollMarks)
        .innerJoin(pollParticipants, eq(pollParticipants.id, pollMarks.participantId))
        .where(inArray(pollParticipants.pollId, [...pollIds]))
        .orderBy(pollMarks.at)
    : Promise.resolve([]);

/** Replaces a participant's marks and stamps them as answered. */
export async function replaceMarks(
  db: Executor,
  participantId: string,
  marks: readonly { at: Date; level: PollMarkRow['level'] }[],
  now: Date,
): Promise<void> {
  await db.delete(pollMarks).where(eq(pollMarks.participantId, participantId));
  if (marks.length) await db.insert(pollMarks).values(marks.map((m) => ({ participantId, ...m })));
  await db.update(pollParticipants).set({ respondedAt: now }).where(eq(pollParticipants.id, participantId));
}
```

  Use the same helpers and imports that `listAnswers` and `replaceAnswers` use. Copy their style if it differs from the code above (`inArray`, `eq`).

- [ ] **Step 4: Apply and check.**
  - Run `cd packages/db && bunx tsc --noEmit -p .`.
  - Run the server DB tests, which apply the migration to a fresh database: `cd apps/server && TEST_DATABASE_URL=... bun test src/polls`. Expected: PASS, and the 7a and 7b tests are unchanged.

- [ ] **Step 5: Commit.** Run `git commit -m "Store poll modes and painted marks (migration 0027_poll_modes)"`.

---

### Task 3: Server — mode fields, create, update and open

**Files:**
- Modify `apps/server/src/polls/schemas.ts` and `polls-service.ts`.
- Create `apps/server/src/polls/painted-service.ts`.
- Test: `apps/server/src/polls/painted.test.ts`, built with the fixtures in `polls.test.ts`.

- [ ] **Step 1: Schemas.** In `schemas.ts`:

```ts
const Day = z.iso.date();
export const PollWindow = z.object({ from: Day, to: Day }).openapi('PollWindow');
export const TripRules = z
  .object({
    minNights: z.int().min(1).max(POLL_LIMITS.maxNights),
    maxNights: z.int().min(1).max(POLL_LIMITS.maxNights),
    startDays: z.int().min(1).max(127).nullable().openapi({ description: 'Allowed start weekdays as bits, bit 0 = Sunday; null = any' }),
    weekend: z.boolean(),
  })
  .refine((r) => r.maxNights >= r.minNights, { message: 'maxNights must be at least minNights', path: ['maxNights'] })
  .openapi('PollTripRules');
export const DayHours = z
  .object({ from: z.int().min(0).max(1410).multipleOf(30), to: z.int().min(30).max(1440).multipleOf(30) })
  .refine((d) => d.to > d.from, { message: 'to must be after from', path: ['to'] })
  .openapi('PollDayHours');
```

  Then:
  - Add these to `PollFields`: `mode: z.enum(POLL_MODES)` (import `POLL_MODES` from `@homa/db`, or re-declare `['slots','trip','window']` if the server doesn't import schema constants), `window: PollWindow.nullable()`, `trip: TripRules.nullable()` and `day: DayHours.nullable()`.
  - In `PollInput.extend`, add the defaults `mode: 'slots'`, `window: null`, `trip: null` and `day: null`.
  - Add the same four fields to the `Poll` response, plus `finalStart` and `finalEnd` (`z.iso.datetime().nullable()`).

- [ ] **Step 2: Write the failing tests** in `painted.test.ts`. Use the user and poll fixtures that `polls.test.ts` uses; copy its `beforeEach` and helpers.
  1. Create a trip poll with `{ mode: 'trip', window: { from: '2031-08-01', to: '2031-08-10' }, trip: { minNights: 2, maxNights: 3, startDays: null, weekend: false }, slots: [] }`. It is stored and read back with those fields.
  2. A trip poll with slots → `ValidationError` "A trip or window poll has no times".
  3. A trip poll whose window is longer than 92 days, or a window poll whose window is longer than 31 days → `ValidationError`.
  4. A trip poll without `trip`, or a window poll without `day` → `ValidationError`.
  5. A window poll whose daily hours are shorter than its length → `ValidationError`.
  6. `holds: true` on a trip poll → `ValidationError` "Holds are for polls with set times".
  7. Changing the mode after `openPoll` → `ValidationError` "The kind of poll can’t change once it’s sent". Changing it while still a draft works, and clears the old mode's fields.
  8. `openPoll` on a trip poll with no slots works when there is another person.

- [ ] **Step 3: Implement `painted-service.ts`** (the mode rules part):

```ts
// Trip and window polls: their rules, painted answers, ranked candidates and the pick. See
// docs/design/phase-7c-poll-modes.md.
import { type PaintDef, POLL_LIMITS, ValidationError } from '@homa/core';
import type { repo } from '@homa/db';

export type ModeInput = {
  mode: repo.PollRow['mode'];
  window: { from: string; to: string } | null;
  trip: { minNights: number; maxNights: number; startDays: number | null; weekend: boolean } | null;
  day: { from: number; to: number } | null;
  durationMinutes: number;
  slots: readonly unknown[];
  holds: boolean;
};

const spanDays = (w: { from: string; to: string }): number =>
  Temporal.PlainDate.from(w.from).until(Temporal.PlainDate.from(w.to)).days + 1;

/** Checks the mode's fields and returns the columns to store (clearing the other modes'). */
export function modeColumns(m: ModeInput): Partial<repo.PollRow> {
  const none = { windowFrom: null, windowTo: null, minNights: null, maxNights: null, startDays: null, weekend: false, dayFrom: null, dayTo: null };
  if (m.mode === 'slots') return { mode: 'slots', ...none };
  if (m.slots.length) throw new ValidationError('A trip or window poll has no times');
  if (m.holds) throw new ValidationError('Holds are for polls with set times');
  if (!m.window) throw new ValidationError('Choose the days');
  if (m.window.to < m.window.from) throw new ValidationError('The last day must be after the first');
  const limit = m.mode === 'trip' ? POLL_LIMITS.tripDays : POLL_LIMITS.windowDays;
  if (spanDays(m.window) > limit) throw new ValidationError(`The days can span at most ${limit} days`);
  const base = { ...none, mode: m.mode, windowFrom: m.window.from, windowTo: m.window.to };
  if (m.mode === 'trip') {
    if (!m.trip) throw new ValidationError('Choose how many nights');
    return { ...base, ...m.trip };
  }
  if (!m.day) throw new ValidationError('Choose the daily hours');
  if (m.day.to - m.day.from < m.durationMinutes) throw new ValidationError('The daily hours are shorter than the length');
  return { ...base, dayFrom: m.day.from, dayTo: m.day.to };
}

/** The poll's painting rules, or null for a slot poll. */
export function paintDef(p: repo.PollRow): PaintDef | null {
  if (p.mode === 'slots' || !p.windowFrom || !p.windowTo) return null;
  if (p.mode === 'trip')
    return {
      mode: 'trip', from: p.windowFrom, to: p.windowTo, tz: p.tz,
      minNights: p.minNights ?? 1, maxNights: p.maxNights ?? 1, startDays: p.startDays, weekend: p.weekend,
    };
  return {
    mode: 'window', from: p.windowFrom, to: p.windowTo, tz: p.tz,
    dayFrom: p.dayFrom ?? 0, dayTo: p.dayTo ?? 1440, durationMinutes: p.durationMinutes,
  };
}
```

  Trip polls store `durationMinutes: 1440`. In `createPoll`, when `f.mode === 'trip'`, pass `durationMinutes: 1440` whatever the input.

- [ ] **Step 4: Wire it into `polls-service.ts`.**
  - **`createPoll`:** call `modeColumns({ ...f, slots: f.slots })` before `insertPoll`, and spread the result into the insert. Skip `setSlots` unless the mode is `slots`.
  - **`updatePoll`:** merge the patch over the row: `mode = f.mode ?? p.mode`. Take `window`, `trip` and `day` from `f` when given, or else rebuild them from the row's columns. If any of `mode`, `window`, `trip`, `day`, `holds` or `durationMinutes` is in the patch:
    - When `p.status !== 'draft'` and `f.mode !== undefined && f.mode !== p.mode`, throw "The kind of poll can’t change once it’s sent".
    - When the poll isn't a draft and `window`, `trip` or `day` changed, throw "The days and rules can’t change once the poll is sent". The marks would stop lining up.
    - Otherwise call `modeColumns` and add the result to the `updatePoll` columns. Use the patch's slots when given, or else the stored slot count for the `slots` check.
    - When the mode moves away from `slots`, call `repo.setSlots(tx, id, [])`.
  - **`openPoll`:** require `slots.length >= 2` only for `p.mode === 'slots'`.

- [ ] **Step 5: Run the tests.** Run `cd apps/server && TEST_DATABASE_URL=... bun test src/polls` and `bunx tsc --noEmit -p .`. Expected: PASS.

- [ ] **Step 6: Commit.** Run `git commit -m "Create and edit trip and window polls"`.

---

### Task 4: Server — marks, view, candidates and prefill

**Files:**
- Modify `painted-service.ts`, `polls-service.ts` (`buildView`, `answerPoll`, `prefill`), `guests-service.ts`, `schemas.ts`, `responses.ts`, `routes.ts` and `guest-routes.ts`.
- Test: `painted.test.ts`.

- [ ] **Step 1: Write the failing tests.**
  1. `markPoll(db, bob, id, { marks })` on an open trip poll saves the marks; `getPoll` shows them under `marks` for Bob. A second save replaces them.
  2. Marks off the poll's cells are dropped: a day outside the window, or for a window poll 12:15 or a time outside the daily hours.
  3. More than `POLL_LIMITS.marks` marks → `ValidationError` (enforced by the schema's `.max`).
  4. Marks on a draft → 404; on a closed poll → "Answers are closed"; on a slot poll → "This poll asks about set times". `answerPoll` on a trip poll → "This poll is painted, not ranked".
  5. `getPoll` on a trip poll returns `candidates`, ranked as `rankCandidates` would. With Ada (the organizer, required) and Bob both free on 1–3 Aug, the first candidate is the 2-night trip starting 1 Aug. `results` is empty.
  6. A guest saves marks with `markAsGuest(db, links, token, { marks })`, and they count in `candidates`.
  7. Prefill on a window poll: Bob has an event 18:00–19:00 on that day, so `cells` holds 18:00 and 18:30. On a trip poll, a day with 5 hours of events is in `cells`, and a day with 3 hours isn't.

- [ ] **Step 2: Schemas.**

```ts
export const MarkLevel = z.enum(['free', 'maybe', 'cannot']);
export const MarksInput = z
  .object({ marks: z.array(z.object({ at: When, level: MarkLevel })).max(POLL_LIMITS.marks) })
  .openapi('PollMarksInput');
export const PollMarks = z
  .object({ participantId: z.uuid(), marks: z.array(z.object({ at: z.iso.datetime(), level: MarkLevel })) })
  .openapi('PollMarks');
export const PollCandidate = z
  .object({
    start: z.iso.datetime(),
    end: z.iso.datetime(),
    nights: z.int().nullable(),
    points: z.number(),
    free: z.array(z.uuid()),
    maybe: z.array(z.uuid()),
    cannot: z.array(z.uuid()),
    unknown: z.array(z.uuid()),
    eligible: z.boolean(),
    requiredCannot: z.array(z.uuid()),
    needed: z.int(),
  })
  .openapi('PollCandidate');
```

  Add `marks: z.array(PollMarks)` and `candidates: z.array(PollCandidate).openapi({ description: 'Trip and window polls: the best first; empty for slot polls' })` to `Poll`. `GuestPoll` extends `Poll`, so it picks them up. Change `Prefill` to `{ cannot: z.array(z.uuid()), cells: z.array(z.iso.datetime()) }`.

- [ ] **Step 3: Service.** Add the following to `painted-service.ts`:

```ts
/** The marks to store: only the poll's own cells, one per cell (the last wins). */
export function cleanMarks(def: PaintDef, marks: readonly { at: Date; level: Level }[]): { at: Date; level: Level }[] {
  const cells = new Set(paintCells(def).map((c) => c.getTime()));
  const out = new Map<number, { at: Date; level: Level }>();
  for (const m of marks) if (cells.has(m.at.getTime())) out.set(m.at.getTime(), m);
  return [...out.values()];
}

/** Ranked candidates for a painted poll's participants and marks. */
export function candidatesFor(
  def: PaintDef,
  participants: readonly Pick<repo.PollParticipantRow, 'id' | 'required'>[],
  marks: readonly repo.PollMarkRow[],
  quorum: number | null,
): CandidateResult[] {
  const people: Person[] = participants.map((x) => ({
    participantId: x.id,
    required: x.required,
    marks: new Map(marks.filter((m) => m.participantId === x.id).map((m) => [m.at.getTime(), m.level])),
  }));
  return rankCandidates(paintCandidates(def), people, quorum);
}

/** Cells busy in `busy`: a half-hour that overlaps it, or a day with more than 4 hours of it. */
export function busyCells(def: PaintDef, busy: readonly { start: Date; end: Date }[]): Date[] {
  const step = def.mode === 'trip' ? null : 30 * 60_000;
  return paintCells(def).filter((c) => {
    const end = step ? c.getTime() + step : midnightAfter(c, def.tz);
    const overlap = busy.reduce(
      (sum, b) => sum + Math.max(0, Math.min(b.end.getTime(), end) - Math.max(b.start.getTime(), c.getTime())),
      0,
    );
    return step ? overlap > 0 : overlap > 4 * 3_600_000;
  });
}

const midnightAfter = (c: Date, tz: string): number =>
  Temporal.Instant.fromEpochMilliseconds(c.getTime()).toZonedDateTimeISO(tz).add({ days: 1 }).epochMilliseconds;
```

  Add `markPoll(db, userId, id, marks, now)`, modelled on `answerPoll`:
  - Lock the poll and find the participant: 404 when there isn't one or the poll is a draft.
  - Throw "Answers are closed" unless the poll is open, and "This poll asks about set times" when `paintDef(p)` is null.
  - Then call `repo.replaceMarks(tx, me.id, cleanMarks(def, marks), now)` and return `getPoll`.

  Add `markAsGuest` to `guests-service.ts`, modelled on `answerAsGuest`, with the same checks. In `answerPoll` and `answerAsGuest`, throw "This poll is painted, not ranked" when `p.mode !== 'slots'`.

- [ ] **Step 4: View.**
  - In `buildView`, add `repo.listMarks(db, [id])` to the `Promise.all`.
  - Add `marks: participants.map((x) => ({ participantId: x.id, marks: rows.filter(...).map(({ at, level }) => ({ at, level })) }))` to `PollView`.
  - Add `candidates: def ? candidatesFor(def, participants, markRows, poll.quorum) : []`, with `const def = paintDef(poll)`.
  - For painted polls, `busy` stays null. Skip the `clashes` call when `def` is set.
  - In `pollOut`, map `mode`, `window`, `trip`, `day`, `finalStart`, `finalEnd`, `marks` (as ISO) and `candidates`. Fill `requiredCannot` and `needed` the way `results` does.
  - For slot polls, `window`, `trip` and `day` are null. For trip polls, `day` is null; for window polls, `trip` is null.

- [ ] **Step 5: Prefill.** `prefill` returns `{ cannot, cells }`. For a slot poll, `cells` is `[]`, as now. For a painted poll, `cannot` is `[]`, and the cells come from:

```ts
const cells = paintCells(def);
const a = await getAvailability(db, userId, {
  from: cells[0], to: new Date(cells.at(-1).getTime() + DAY_MS), userIds: [userId], exceptPollId: id,
});
return busyCells(def, a.people[0]?.busy ?? []);
```

  Guard the empty case. In `routes.ts`, the prefill route returns `c.json(await polls.prefill(...), 200)`.

- [ ] **Step 6: Routes.**
  - In `routes.ts`, add `marks: createRoute({ method: 'put', path: '/polls/{id}/marks', operationId: 'markPoll', request: { params: Id, body: jsonBody(MarksInput) }, responses: { 200: jsonContent(Poll, 'The poll'), ...errors } })`. Wire it to `painted.markPoll(db(), c.var.userId, id(c), c.req.valid('json').marks)`.
  - In `guest-routes.ts`, add `PUT /guest/polls/{token}/marks` (`operationId: 'markAsGuest'`), returning `GuestPoll`. It uses the guest routes' existing rate limit.
  - Match the neighbouring `answer` routes exactly: their tags, summary style and error responses.

- [ ] **Step 7: Run the tests.** Run them plus `bunx tsc --noEmit -p .`. Expected: PASS.

- [ ] **Step 8: Commit.** Run `git commit -m "Paint trip and window polls and rank the candidates"`.

---

### Task 5: Server — finalize painted polls, copies, guest mail and claim

**Files:**
- Modify `polls-service.ts` (`finalizePoll`, `listPolls`, `copyForParticipant`, `eventFields`), `guests-service.ts` (`guestIcs`, `claimGuestSignUp`), `poll-ics.ts`, `schemas.ts` (`FinalizeInput`) and `responses.ts`.
- Test: `painted.test.ts`, plus the existing `polls.test.ts` and `guests.test.ts`.

- [ ] **Step 1: Write the failing tests.**
  1. In a trip poll, Ada and Bob are free 1–3 Aug and Cy can't. `finalizePoll(db, ada, id, { start: <1 Aug midnight London>, nights: 2, calendarId })`:
     - Ada's calendar gets an all-day event with start `2031-08-01T00:00:00Z` and end `2031-08-04T00:00:00Z`, `allDay: true`.
     - Bob gets a copy; Cy gets none.
     - The poll has `finalStart`/`finalEnd` equal to those UTC midnights, and its status is `finalized`.
  2. In a window poll, the start is one of the candidates. A timed event of `durationMinutes` is created, and copies go to free and maybe people only.
  3. A start that isn't among the ranked candidates → `ValidationError` "Pick one of the suggested times". The same goes for a trip whose `nights` don't match.
  4. In a slot poll, `{ slotId }` still works, and `finalStart`/`finalEnd` equal the slot's times.
  5. A guest in a trip poll, with SMTP faked as in `guests.test.ts`, who was free gets the finalized email with an all-day `.ics` (`DTSTART;VALUE=DATE:20310801`). `guestIcs` serves the same.
  6. A guest who painted free registers after finalize (`claimGuestSignUp`) and gets the copy.
  7. `listPolls` `past` shows `finalStart` for a finalized trip poll.

- [ ] **Step 2: Input.**

```ts
export const FinalizeInput = z
  .object({
    calendarId: z.uuid(),
    slotId: z.uuid().optional().openapi({ description: 'Polls with set times' }),
    start: When.optional().openapi({ description: 'Trip and window polls: a candidate’s start' }),
    nights: z.int().min(1).optional().openapi({ description: 'Trip polls: the candidate’s nights' }),
  })
  .refine((v) => Boolean(v.slotId) !== Boolean(v.start), 'give slotId or start')
  .openapi('PollFinalizeInput');
```

- [ ] **Step 3: Generalize the pick.** In `polls-service.ts`, replace the `slot` that `finalizePoll` carries with a `pick`:

```ts
/** The chosen time: a slot's, or a painted candidate's (a trip as UTC midnights, all day). */
type Pick = { start: Date; end: Date; allDay: boolean; coming: Set<string> };
```

  - **Slot polls:** `{ start: slot.startAt, end: slot.endAt, allDay: false, coming: <participants who ranked it> }`.
  - **Painted polls:** use `painted.pickFor(poll, participants, marks, input)`, added to `painted-service.ts`. It:
    - runs `candidatesFor(...)`;
    - finds the candidate where `start.getTime() === input.start.getTime()` and, for trips, `nights === input.nights`, or else throws "Pick one of the suggested times";
    - sets `coming` to `new Set([...c.free, ...c.maybe])`;
    - for trips, converts with `utcMidnight = Temporal.Instant.fromEpochMilliseconds(c.start.getTime()).toZonedDateTimeISO(tz).toPlainDate()`. Then `start = new Date(Date.UTC(d.year, d.month - 1, d.day))`, `end = start + (nights + 1) days`, and `allDay: true`;
    - for windows, uses `{ start: c.start, end: c.end, allDay: false }`.
  - Store `finalStart: pick.start` and `finalEnd: pick.end` (with `finalSlotId` for slot polls) in the same locked update. When `createEvent` fails, the rollback clears them too.
  - `eventFields(poll, pick)` uses `start`, `end` and `allDay`, with `tz: pick.allDay ? 'UTC' : poll.tz`. `copyForParticipant(db, poll, pick, userId)` takes the pick.
  - Copies go to `pick.coming`. Notices use `at: pick.start`. `whenText` gets `{ occurrenceStart: pick.start, allDay: pick.allDay }`. `pollIcs(poll, pick)`.
  - `poll-ics.ts` takes `{ start, end, allDay }` and passes `allDay` and `tz: allDay ? 'UTC' : poll.tz`.

- [ ] **Step 4: The finalized time everywhere.**
  - In `listPolls`, set `finalStart: p.finalStart`, and drop the slot lookup.
  - `guestIcs` reads `poll.finalStart`/`finalEnd`. It is all-day when `poll.mode === 'trip'`.
  - In `claimGuestSignUp`, for a finalized poll, build the pick from the stored final times. Whether the guest is coming is:
    - for slot polls, the same rank check as now;
    - for painted polls, `personOn(<covered cells>, <their marks>)` is free or maybe. Get the covered cells from the candidate in `paintCandidates(def)` with the same zoned start: for trips, the zoned midnight of the `finalStart` UTC date.

  Put that "coming" check in `painted-service.ts` as `comingFor(poll, participantId, marks)`, so finalize and claim share it.

- [ ] **Step 5: Run the tests.** Run the whole `src/polls` suite and `tsc`. Expected: PASS, with the 7a and 7b finalize tests unchanged.

- [ ] **Step 6: Regenerate the client.** Run `bun run openapi` from the repo root, then `cd apps/web && bunx tsc --noEmit -p .`. Fix only type fallout from the new required response fields; the web features come later.

- [ ] **Step 7: Commit.** Run `git commit -m "Finalize trip and window polls into all-day and timed events"`.

---

### Task 6: Web — PaintGrid

**Files:**
- Create `apps/web/src/pages/polls/PaintGrid.tsx`, `PaintGrid.module.css` and `PaintGrid.test.tsx`.
- Modify `apps/web/src/services/polls/polls.ts` and the locales.

- [ ] **Step 1: Write the failing tests** (`PaintGrid.test.tsx`, rendered with the test utilities `PollPage.test.tsx` uses).
  1. **Trip def, 1–10 Aug 2031:** the grid has role `grid`, and its 10 day cells have `gridcell` with names like "Fri 1 Aug: not set".
  2. **Level and click:** with level "Can't" chosen (the parent passes `level='cannot'`), clicking a cell calls `onChange` with that cell set to `cannot`.
  3. **Drag:** pointer down on 1 Aug, pointer enter on 3 Aug, pointer up → 1–3 Aug painted in one `onChange`.
  4. **Keyboard:**
     - ArrowRight moves focus to the next cell.
     - Space paints it.
     - The `2` key calls `onLevel('maybe')`, `3` calls `onLevel('cannot')` and `0` calls `onLevel('clear')`. On a cell, `1` calls `onLevel('free')`.
  5. **Window def** (two days, 18:00–21:00): it shows 6 half-hour rows × 2 day columns, and **◀ ▶** move by a week when the window is longer than 7 days.
  6. A cell in `busy` has the "busy in your calendar" text in its accessible description.

- [ ] **Step 2: Implement.** Props:

```ts
export type PaintLevel = 'free' | 'maybe' | 'cannot' | 'clear';
export type PaintGridProps = {
  def: PaintDef;
  /** Cell time (ms) → level; a missing cell is unknown. */
  value: ReadonlyMap<number, Level>;
  level: PaintLevel;
  onChange: (next: Map<number, Level>) => void;
  onLevel: (level: PaintLevel) => void;
  /** Cells busy in the person's calendar (ms). */
  busy?: ReadonlySet<number>;
  readOnly?: boolean;
};
```

  - Get the cells from `paintCells(def)` in `@homa/core`.
  - **Trip:** group the cells by month and show each month as a 7-column grid. Columns follow the user's week start (as `SlotGrid` uses `startOfWeek`), and empty leading cells pad the first week.
  - **Window:** show columns per day for the shown week (7 at most), rows per half-hour from `dayFrom` to `dayTo`, and week buttons as in `SlotGrid.tsx`. Format labels with `Intl.DateTimeFormat(i18n.language, { timeZone: def.tz, ... })`.
  - **ARIA:** one `role="grid"` per month or week, rows with `role="row"` and buttons with `role="gridcell"`. Use a roving `tabIndex`: only the focused cell gets 0.
  - **Painting:** a click or pointer drag paints the chosen `level` (`clear` deletes). Arrow keys move. Space or Enter paints. 1, 2, 3 and 0 call `onLevel`.
  - **Styles in the CSS module:** free is a solid green tint, maybe is hatched (`repeating-linear-gradient`) amber, and can't is crossed (two gradients) red. Unknown is plain. Busy gets a dotted outline. Use Mantine CSS variables only, so dark mode works.
  - **Labels:** each cell's `aria-label` is `"{date}[ {time}]: {levelText}"`. Busy cells get `aria-description={t('polls.paint.busyCell')}`.

  Add `tripLabel(start: string, end: string, nights: number, lang: string, tz: string)` to `services/polls/polls.ts`. It gives "Fri 8 Aug – Tue 12 Aug · 4 nights", where the end shown is the last covered day (the exclusive end − 1 day). Use the en/fa plural keys `polls.nights_one` and `polls.nights_other`.

- [ ] **Step 3: Run the tests.** Run `cd apps/web && bun test src/pages/polls/PaintGrid` and `bunx biome check src/pages/polls`. Expected: PASS. For lint, follow the `homa-web-biome-a11y-lint` skill.

- [ ] **Step 4: Commit.** Run `git commit -m "Paint grid for trip and window polls"`.

---

### Task 7: Web — editor modes

**Files:**
- Create `apps/web/src/pages/polls/ModeFields.tsx`.
- Modify `PollEditor.tsx`, `PollEditor.test.tsx`, `apps/web/src/hooks/polls/usePolls.ts` (`PollFields` type) and the locales.

- [ ] **Step 1: Write the failing tests** (`PollEditor.test.tsx`).
  1. **New poll:** a segmented control labelled "Kind of poll" shows **Times / Trip / Window**. Choosing **Trip** hides "Add a time", the slot grid and Suggest times. It shows:
     - "First day" and "Last day";
     - "Nights from" and "Nights to";
     - seven weekday chips (all on);
     - a **Must include a weekend** switch.
  2. **Saving a trip poll** sends `{ mode: 'trip', window: { from, to }, trip: { minNights, maxNights, startDays: null, weekend }, slots: [] }`. `startDays` is null when all 7 chips are on, or else the bitmask.
  3. **Window:** shows the days, "Length" (the existing amount picker) and "From"/"To" daily hours (default 07:00–23:00). Saving sends `day: { from: 420, to: 1380 }`.
  4. **Open poll:** the kind control and the trip and window fields are disabled, with the hint "The kind and the days can’t change once the poll is sent".

- [ ] **Step 2: Implement.**
  - **`ModeFields`:** `{ mode, value, onChange, disabled }` for the trip and window parts.
  - **Inputs:** date inputs use `<TextInput type="date">`, as the editor's other date fields do. Check the existing deadline field and reuse its component. Nights use `NumberInput` (1–30). Weekday chips use Mantine `Chip.Group multiple`, labelled with narrow weekday names in the user's language and week start. Daily hours use `<TextInput type="time" step={1800}>`.
  - **`PollEditor`:** add the state `mode`, `window`, `trip` and `day`, initialised from `poll`.
  - **The submit:** build the `mode`, `window`, `trip` and `day` fields. Send `slots: []` and `holds: false` for trips and windows, and `durationMinutes: 1440` for trips.
  - **Holds:** hide the Holds checkbox when the mode isn't Times.
  - **Defaults:** a new trip defaults to the window from today + 7 days to today + 37 days, 2–4 nights, any start day, no weekend rule.

- [ ] **Step 3: Run the tests.** Run `bun test src/pages/polls/PollEditor` and biome. Expected: PASS, and the existing editor tests are unchanged.

- [ ] **Step 4: Commit.** Run `git commit -m "Choose times, trip or window in the poll editor"`.

---

### Task 8: Web — painting, results and pick

**Files:**
- Create `apps/web/src/pages/polls/PaintBallot.tsx` and `CandidateResults.tsx`.
- Modify:
  - `MemberBallot.tsx`, `PollPage.tsx`, `FinalizeModal.tsx` and `PollsPage.tsx`;
  - `apps/web/src/pages/guest-poll/GuestPollPage.tsx`;
  - `apps/web/src/hooks/polls/usePolls.ts` and `useGuestPoll.ts`;
  - the locales.
- Tests: `PollPage.test.tsx`, `GuestPollPage.test.tsx`.

- [ ] **Step 1: Write the failing tests.**
  1. **`PollPage`** for an open trip poll where you are a participant:
     - It shows the level picker (radio group "Paint as": Free, Maybe, Can't, Clear), the grid, **Mark the rest free** and **Save my answer**.
     - Your saved marks show on load. Prefill `cells` show as can't only when you haven't answered.
     - Save calls `PUT /polls/{id}/marks` with every set cell.
  2. **Results:** a table "Best times" with the top 10 candidates and **Show more**, which shows up to 30. Each row shows:
     - the label (`tripLabel`, or `slotLabel` for windows);
     - the points;
     - the names under free, maybe, can't and unknown.
     
     Ineligible rows are dimmed with their reason. Organizers see **Pick** on each row.
  3. **Pick** opens `FinalizeModal`, which shows the label and "{n} other people get it in their calendar." (free + maybe others), and sends `{ start, nights, calendarId }`.
  4. **The finalized trip poll** shows "Set for Fri 1 Aug – Sun 3 Aug · 2 nights", formatted in UTC from `finalStart`/`finalEnd`.
  5. **`GuestPollPage`** for a trip poll shows the paint grid with no prefill, and saves through `PUT /guest/polls/{token}/marks`.

- [ ] **Step 2: Hooks.**
  - In `usePollMutations`, add `mark: useMutation({ mutationFn: ({ id, marks }) => api.markPoll(...) })`. It invalidates like `answer`.
  - Add `mark` to `useGuestMutations` the same way.
  - `usePollPrefill` returns the whole `{ cannot, cells }`. Update `MemberBallot` to read `.cannot`.

- [ ] **Step 3: Components.**
  - **`PaintBallot`:** `{ poll, busy?: string[], saving, onSave(marks) }`.
    - It holds `Map<number, Level>` state, initialised from `poll.marks` for `poll.me.participantId`. Each entry is `{ participantId, levels }`, where `levels` has one character per cell of `paintCells(def)` in order: `f` free, `m` maybe, `c` can't, `-` unknown. When unanswered, `busy` cells are pre-filled as `cannot`.
    - It renders the level `SegmentedControl` (accessible name "Paint as"), the `PaintGrid`, **Mark the rest free** (it sets every unknown cell to free), **Clear** (it empties the map) and **Save my answer**.
    - It builds the def with a `paintDefOf(poll)` helper in `services/polls/polls.ts`, which mirrors the server's `paintDef`.
  - **`MemberBallot`:** render `PaintBallot` when `poll.mode !== 'slots'`, with `busy = prefill.data?.cells`; otherwise render the existing `BallotForm`.
  - **`GuestPollPage`:** the same switch, with no busy.
  - **`CandidateResults`:** `{ poll, tz, onPick?(c) }`. `PollPage` renders it instead of `PollResults` for painted polls. The `Pick` button's accessible name is "Pick {label}" (see the `repeated-row-button-names` skill).
  - **`FinalizeModal`:** take `pick: { slotId } | { start, nights }`, and keep the existing slot path.
  - **`PollPage`:**
    - Keep `picking` as that union.
    - The header meta shows "Trip · 2–4 nights" or "Window · 2 hours" instead of the length for painted polls.
    - Status and final-note labels use `finalStart`/`finalEnd`.
    - Draft note: for painted polls, "Send it and people paint when they're free".
  - **`PollsPage`:** list rows read `finalStart` as now. The "{n} times" count shows "Trip" or "Window" for painted polls.

- [ ] **Step 4: i18n.** Add the en and fa keys under `polls.mode.*`, `polls.paint.*`, `polls.candidates.*` and `polls.nights_*`. The fa text is in plain Persian, as in the existing poll keys.

- [ ] **Step 5: Run the tests.** Run `bun test src/pages/polls src/pages/guest-poll`, `bunx tsc --noEmit -p .` and biome. Expected: PASS.

- [ ] **Step 6: CHANGELOG.** Add one line under `## [Unreleased]` → `### Added`. Read the file first:

  > Polls can ask about a trip ("any 4 nights in August") or a window ("2 hours sometime in March"): people paint the days or half-hours they're free, maybe or can't, and Homa ranks the trips or times that fit (migration `0027_poll_modes`).

- [ ] **Step 7: Commit**, with `docs/CHANGELOG.md` in it. Run `git commit -m "Paint, rank and pick in trip and window polls"`.

---

### Task 9: E2e

**Files:** create `e2e/poll-modes.spec.ts`.

- [ ] **Step 1: Write the spec.** Follow `e2e/polls.spec.ts`: its sign-up helper, the people picker by placeholder, ArrowDown + Enter, and `.first()` on duplicate toasts.
  1. Bob and Ada sign up. Ada opens New poll, picks **Trip**, sets 2030-08-01 to 2030-08-07 and nights 2 to 2, adds Bob, and clicks **Send to people**.
  2. Bob opens the poll, clicks **Mark the rest free**, then **Save my answer**, and waits for "Answer saved".
  3. Ada reloads and does the same. The organizer is required, so she answers too.
  4. Ada clicks the first `Pick …` button, and in the "Set the time" dialog clicks **Set the time**. Then she sees "The time is set".
  5. Bob visits `/?view=agenda&date=2030-08-01` and sees the title.

  Wait for toasts to clear before pointer actions (see the `homa-e2e-overlay-flake` skill). Don't run it locally; e2e makes accounts, so CI runs it.

- [ ] **Step 2: Lint and type-check.** Run `bunx biome check e2e && bunx tsc --noEmit -p e2e` (or the root e2e tsconfig, if that's where it lives).

- [ ] **Step 3: Commit.** Run `git commit -m "E2e: a trip poll from paint to calendar"`.

---

### Task 10: Docs and QA

**Files:**
- Modify `docs/design/phase-7c-poll-modes.md` (status), `docs/design/phase-7-polls.md` and `docs/product/implementation-plan.md`.
- Create `docs/qa/phase-7c-poll-modes.md`.

- [ ] **Step 1: Status.** In the 7c spec, change "designed" to "built, 2026-12-xx" (today's date). Mark 7c done in `phase-7-polls.md` and in `implementation-plan.md`, as 7a and 7b are marked.

- [ ] **Step 2: QA doc.** Follow `docs/qa/phase-7b-poll-guests.md`. Cover:
  - making trip and window polls and the editor rules;
  - painting with mouse, drag, touch and keyboard;
  - Mark the rest free and prefill;
  - guests painting;
  - results ranking with maybe and unknown;
  - picking, the all-day event, the copies and the guest `.ics`;
  - RTL in Farsi and dark mode.

- [ ] **Step 3: Run every suite.**
  - core: `bun test`;
  - server: `bun test` with `TEST_DATABASE_URL`;
  - web: `bun test`;
  - `bunx tsc` per package;
  - `bunx biome check .`.

  Paste the pass counts in the PR body.

- [ ] **Step 4: Commit.** Run `git commit -m "Docs and QA for trip and window polls"`. Then run `graphify update .`.
