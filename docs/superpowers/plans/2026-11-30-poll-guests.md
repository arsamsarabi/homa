# Poll guests (7b) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** People without a Homa account answer a poll from a personal emailed link or a poll's share link, then may register and keep the poll. Spec: `docs/design/phase-7b-poll-guests.md`.

**Architecture:** Guests are rows in `poll_participants` with a null `user_id` and a `link_version`. Links are signed (HMAC of id + version keyed from `BETTER_AUTH_SECRET`), so they can be rebuilt to copy or re-email and killed by bumping the version. Public guest routes take the link as the credential. Sign-up reuses the existing invite header and lookup: a poll link is recognized by its `{uuid}.{sig}` shape.

**Tech Stack:** Bun, Hono + zod-openapi, Drizzle/Postgres, Better Auth hooks, nodemailer (`Mail`), `@homa/core` ICS serializer, React 19 + Mantine 9 + TanStack Router + react-query, i18next en/fa, Playwright.

**Conventions (read first):**
- Server playbook: `apps/server/AGENTS.md` (SQL only in `packages/db/src/repo`, typed errors from `@homa/core`, `@/` imports, explicit return types).
- Web playbook: `apps/web/AGENTS.md`.
- DB tests: from `apps/server`, `TEST_DATABASE_URL=postgres://homa:homa@127.0.0.1:55434/postgres bun test`.
- After route/schema changes: `bun run openapi` (root) and commit `packages/api-client`.
- After adding web route files: `cd apps/web && bun run routes:gen`.
- CHANGELOG entry goes in the same commit as the user-visible change (Task 12).
- Never `--no-verify`.

---

## File structure

**Server / packages**
- Modify `packages/db/src/schema/polls.ts`: guest columns, `join_version`.
- Create `packages/db/drizzle/0026_poll_guests.sql` (generated, then read).
- Modify `packages/db/src/repo/polls.ts`: participants left-join users, guest fields, guest repo functions.
- Create `apps/server/src/polls/guest-links.ts`: sign/verify links (pure, unit tested).
- Create `apps/server/src/polls/guest-email.ts`: the four guest emails (en/fa).
- Create `apps/server/src/polls/guests-service.ts`: guest view, name, answers, join, links, ics, register checks, claim.
- Create `apps/server/src/polls/guest-routes.ts`: public guest routes + rate limit.
- Create `apps/server/src/polls/rate-limit.ts`: tiny in-memory fixed window.
- Modify `apps/server/src/polls/schemas.ts`, `responses.ts`, `routes.ts`, `polls-service.ts`, `index.ts`.
- Modify `apps/server/src/reminders/channels/settings.ts`: `Mail.attachments`.
- Modify `apps/server/src/people/invites-service.ts` + `apps/server/src/auth/auth.ts`: poll links as invites.
- Modify `apps/server/src/http/app.ts`: mount guest routes; pass `notify` to polls.
- Tests: `apps/server/src/polls/guest-links.test.ts`, `apps/server/src/polls/guests.test.ts`.

**Web**
- Modify `apps/web/src/pages/polls/BallotForm.tsx`: props for tz, prefill, holds, save.
- Create `apps/web/src/pages/polls/MemberBallot.tsx`: member wrapper with hooks.
- Create `apps/web/src/pages/guest-poll/GuestPollPage.tsx`, `JoinPollPage.tsx`, `index.ts`, tests.
- Create `apps/web/src/routes/p.$token.tsx`, `apps/web/src/routes/p.join.$token.tsx`.
- Create `apps/web/src/hooks/polls/useGuestPoll.ts`.
- Modify `apps/web/src/pages/polls/PollEditor.tsx`: invite by email, guest rows, share link.
- Modify `apps/web/src/pages/polls/PollResults.tsx`: guest tag.
- Modify `apps/web/src/lib/i18n/locales/en.json`, `fa.json`.
- Create `e2e/poll-guests.spec.ts`, `docs/qa/phase-7b-poll-guests.md`; modify `docs/CHANGELOG.md`.

---

### Task 1: Schema and migration

**Files:** Modify `packages/db/src/schema/polls.ts`; create `packages/db/drizzle/0026_poll_guests.sql`.

- [ ] **Step 1: Edit `pollParticipants`**

```ts
export const pollParticipants = pgTable(
  'poll_participants',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    pollId: uuid('poll_id')
      .notNull()
      .references(() => polls.id, { onDelete: 'cascade' }),
    /** Null for a guest. */
    userId: text('user_id').references(() => users.id, { onDelete: 'cascade' }),
    /** A guest's address, lower-cased; null for members and share-link guests who gave none. */
    guestEmail: text('guest_email'),
    /** The name a guest typed; null until they do. */
    guestName: text('guest_name'),
    /** Signed into a guest's link; bumping it kills the old link. Null for members. */
    linkVersion: integer('link_version'),
    required: boolean('required').notNull().default(false),
    holds: boolean('holds').notNull().default(false),
    respondedAt: timestamp('responded_at', { withTimezone: true }),
  },
  (t) => [
    unique('poll_participants_poll_user_key').on(t.pollId, t.userId),
    unique('poll_participants_poll_email_key').on(t.pollId, t.guestEmail),
    index('poll_participants_user_idx').on(t.userId),
    check('poll_participants_member_or_guest', sql`(${t.userId} is not null) <> (${t.linkVersion} is not null)`),
  ],
);
```

And in `polls` add `joinVersion: integer('join_version'), // the share link; null means off`.

- [ ] **Step 2: Generate** — `cd packages/db && bun run generate poll_guests`.
- [ ] **Step 3: Read the SQL end to end.** Expect only: `ALTER COLUMN user_id DROP NOT NULL`, three `ADD COLUMN`s on participants, one on polls, the unique and check constraints. Trim anything else (stale snapshot).
- [ ] **Step 4: Apply on test DB** — run the server polls tests (Task 3 runs them); `bun run typecheck` at root shows every place that assumed `userId: string`.
- [ ] **Step 5: Commit** `Add poll guest columns (0026_poll_guests)`.

### Task 2: Signed links (pure)

**Files:** Create `apps/server/src/polls/guest-links.ts`, `apps/server/src/polls/guest-links.test.ts`.

- [ ] **Step 1: Failing test**

```ts
import { describe, expect, test } from 'bun:test';
import { guestLinks } from './guest-links';

const links = guestLinks('s'.repeat(32));
const id = '7f9c0a62-3c1e-4d7b-9a43-2f1e0d5c6b7a';

describe('guest links', () => {
  test('round trip', () => {
    expect(links.read('guest', links.make('guest', id, 1))).toEqual({ id, version: 1 });
  });
  test('wrong version, kind, tamper or junk are null', () => {
    const t = links.make('guest', id, 1);
    expect(links.check('guest', t, 2)).toBe(false);
    expect(links.check('guest', t, 1)).toBe(true);
    expect(links.read('join', t)).toBeNull();
    expect(links.read('guest', `${t}x`)).toBeNull();
    expect(links.read('guest', 'nope')).toBeNull();
  });
  test('shape check', () => {
    expect(links.looksLike(links.make('join', id, 3))).toBe(true);
    expect(links.looksLike('abc')).toBe(false);
  });
});
```

- [ ] **Step 2: Run** `bun test src/polls/guest-links.test.ts` → FAIL (module missing).
- [ ] **Step 3: Implement**

```ts
// Poll guest links: `{id}.{version}.{sig}`, sig = HMAC-SHA256 over kind, id and version. Nothing is
// stored, so a link can be rebuilt to copy or email again; bumping the version kills it.
import { createHmac, timingSafeEqual } from 'node:crypto';

export type LinkKind = 'guest' | 'join';
const SHAPE = /^([0-9a-f-]{36})\.(\d{1,9})\.([A-Za-z0-9_-]{43})$/;

export type GuestLinks = {
  make: (kind: LinkKind, id: string, version: number) => string;
  /** The id and version a well-signed link names, or null. The caller still compares the version. */
  read: (kind: LinkKind, token: string) => { id: string; version: number } | null;
  check: (kind: LinkKind, token: string, version: number) => boolean;
  looksLike: (token: string) => boolean;
};

export function guestLinks(secret: string): GuestLinks {
  const key = createHmac('sha256', secret).update('homa-poll-links').digest();
  const sig = (kind: LinkKind, id: string, v: number): Buffer =>
    createHmac('sha256', key).update(`${kind}:${id}:${v}`).digest();
  const make = (kind: LinkKind, id: string, v: number): string => `${id}.${v}.${sig(kind, id, v).toString('base64url')}`;
  const read = (kind: LinkKind, token: string): { id: string; version: number } | null => {
    const m = SHAPE.exec(token);
    if (!m?.[1] || !m[2] || !m[3]) return null;
    const version = Number(m[2]);
    const got = Buffer.from(m[3], 'base64url');
    const want = sig(kind, m[1], version);
    return got.length === want.length && timingSafeEqual(got, want) ? { id: m[1], version } : null;
  };
  return {
    make,
    read,
    check: (kind, token, version) => read(kind, token)?.version === version,
    looksLike: (token) => SHAPE.test(token),
  };
}
```

(The version is in the link so `read` needs no DB; the service compares it to the row.)

- [ ] **Step 4: Run** → PASS. **Step 5: Commit** `Sign poll guest links`.

### Task 3: Repo — guests in participants

**Files:** Modify `packages/db/src/repo/polls.ts`.

- [ ] **Step 1:** `PollParticipantRow` becomes `typeof pollParticipants.$inferSelect & { name: string; email: string | null }`. `listParticipants` selects all participant columns plus `name: sql<string>\`coalesce(${users.name}, ${pollParticipants.guestName}, split_part(${pollParticipants.guestEmail}, '@', 1), '')\``, `email: sql<string | null>\`coalesce(${users.email}, ${pollParticipants.guestEmail})\``, with `leftJoin(users, …)`.
- [ ] **Step 2:** `setParticipants` deletes only members: add `isNotNull(pollParticipants.userId)` to the delete's `and(...)`.
- [ ] **Step 3:** Add:

```ts
/** Makes the poll's guests exactly `keep` (existing ids) plus `add` (new emails); returns the new rows. */
export async function setGuests(
  db: Executor,
  pollId: string,
  keep: readonly { id: string; required: boolean }[],
  add: readonly { email: string; required: boolean }[],
): Promise<(typeof pollParticipants.$inferSelect)[]> {
  const ids = keep.map((k) => k.id);
  await db
    .delete(pollParticipants)
    .where(and(eq(pollParticipants.pollId, pollId), isNull(pollParticipants.userId), ids.length ? notInArray(pollParticipants.id, ids) : undefined));
  for (const k of keep)
    await db.update(pollParticipants).set({ required: k.required }).where(and(eq(pollParticipants.id, k.id), eq(pollParticipants.pollId, pollId)));
  return add.length
    ? db.insert(pollParticipants).values(add.map((a) => ({ pollId, guestEmail: a.email, required: a.required, linkVersion: 1 }))).onConflictDoNothing().returning()
    : [];
}
export async function insertGuest(db: Executor, v: { pollId: string; guestName: string; guestEmail: string | null }): Promise<typeof pollParticipants.$inferSelect> { /* insert … linkVersion 1, returning */ }
export async function findParticipantById(db: Executor, id: string): Promise<typeof pollParticipants.$inferSelect | undefined> { /* select where id */ }
export async function updateGuest(db: Executor, id: string, set: { guestName?: string; linkVersion?: number }): Promise<void> { /* update */ }
export const countParticipants = (db: Executor, pollId: string): Promise<number> => db.$count(pollParticipants, eq(pollParticipants.pollId, pollId));
/** Turns guest rows into the user's member rows: `ids`, and with `email` every guest row with that address. */
export async function claimGuests(db: Executor, userId: string, ids: readonly string[], email: string | null): Promise<string[]> {
  const where = or(ids.length ? inArray(pollParticipants.id, [...ids]) : undefined, email ? eq(pollParticipants.guestEmail, email) : undefined);
  if (!where) return [];
  const rows = await db.update(pollParticipants)
    .set({ userId, guestEmail: null, guestName: null, linkVersion: null })
    .where(and(isNull(pollParticipants.userId), where,
      // Skip polls the user is already in.
      sql`not exists (select 1 from poll_participants p2 where p2.poll_id = ${pollParticipants.pollId} and p2.user_id = ${userId})`))
    .returning({ id: pollParticipants.id });
  return rows.map((r) => r.id);
}
```

- [ ] **Step 4:** `bun run typecheck` → fix each server caller that treats `x.userId` as `string`:
  - `polls-service.ts`: `openPoll` (notify `others.flatMap((x) => x.userId ? [x.userId] : [])`), `updatePoll` (`before`/`had`), `deletePoll`, `getPoll` (`waiting` members only), `finalizePoll` (skip `!x.userId`), `closeDuePolls`, `listPolls`.
  - `apps/server/src/polls/schemas.ts`: `PollParticipant.userId` → `z.string().nullable()`; add `guest: z.boolean()`, `email: z.string().nullable()` (organizer only).
  - `responses.ts`: `guest: x.userId === null`, `email: v.me.organizer && x.userId === null ? x.email : null`.
- [ ] **Step 5:** Run server DB tests → existing polls tests PASS. Commit `Let poll participants be guests`.

### Task 4: Mail attachments and guest emails

**Files:** Modify `apps/server/src/reminders/channels/settings.ts`; create `apps/server/src/polls/guest-email.ts` (+ cases in `guests.test.ts`).

- [ ] **Step 1:** `export type Mail = { to: string; subject: string; text: string; html?: string; attachments?: { filename: string; content: string; contentType: string }[] };` (nodemailer takes it as is; `sendMail({ from, ...m })` already spreads it).
- [ ] **Step 2:** `guest-email.ts`, modelled on `apps/server/src/people/invite-email.ts` (same `emailHtml` layout, `TEXT.en`/`TEXT.fa`):

```ts
export type GuestMailKind = 'invite' | 'joined' | 'finalized' | 'cancelled';
export function guestEmail(
  language: EmailLanguage,
  kind: GuestMailKind,
  to: string,
  v: { organizer: string; title: string; when?: string; url: string; ics?: string },
  appUrl: string,
): Mail
```

Subjects (en): `invite` "{organizer} asks: when can you do {title}?"; `joined` "Your link for {title}"; `finalized` "{title} is set: {when}"; `cancelled` "{title} was cancelled". Body says who sent it and why ("{organizer} uses Homa to find a time. You don't need an account to answer."), button "Answer" / "Open the poll". `finalized` with `ics` adds `attachments: [{ filename: 'invite.ics', content: ics, contentType: 'text/calendar; method=PUBLISH' }]`. Farsi strings written alongside, same keys.
- [ ] **Step 3:** Commit `Add poll guest emails`.

### Task 5: Organizer side — people with emails, guest ids, links, emails

**Files:** Modify `apps/server/src/polls/schemas.ts`, `polls-service.ts`, `routes.ts`, `apps/server/src/http/app.ts`; tests in `apps/server/src/polls/guests.test.ts`.

- [ ] **Step 1: Schema.** `PersonInput` becomes a union (no defaults inside `PollFields`, see the comment there):

```ts
const PersonInput = z.union([
  z.object({ userId: z.string().min(1), required: z.boolean().default(false) }),
  z.object({ email: z.email().max(254).transform((e) => e.toLowerCase()), required: z.boolean().default(false) }),
  z.object({ guestId: z.uuid(), required: z.boolean().default(false) }),
]);
export const GuestLink = z.object({ url: z.url() }).openapi('PollGuestLink');
export const ParticipantParam = z.object({ id: z.uuid(), pid: z.uuid() });
```

- [ ] **Step 2: Failing DB tests** in `guests.test.ts` (use the helpers in `apps/server/src/testing/`, as `polls.test.ts` does; build the app with a fake `sendMail` that pushes into an array):
  - creating a poll with `{ email: 'Sam@Example.com' }` makes a guest named "sam", `guest: true`, `email` visible to the organizer only;
  - an email that belongs to a member adds the member instead;
  - opening sends one `invite` mail to sam whose URL contains a link that `GET /api/guest/polls/{token}` accepts (Task 6);
  - PATCH adding a guest to an open poll mails only the new guest;
  - `GET /polls/{id}/participants/{pid}/link` returns the same URL twice; `POST` returns a new one and the old 404s on the guest route;
  - share link: `POST /polls/{id}/share-link` returns a URL; `DELETE` turns it off; a second `POST` kills the first;
  - a participant (not organizer) gets 403 on the link routes; a stranger 404.
- [ ] **Step 3: Service.** In `checkPeople`, split input into members (`userId`), new guests (`email`), kept guests (`guestId`). For `email`, look up `repo.findUserIdByEmail` (add to `packages/db/src/repo/people.ts` if missing) → member if found. Dedupe emails. Count members + guests + organizer against `POLL_LIMITS.participants`. Return `{ members, keep, add }`; call `repo.setParticipants(members)` then `repo.setGuests(keep, add)` in create and update. `guestId`s must belong to the poll (else `ValidationError('Unknown person')`).
  - Add a `PollMail` dep: `{ send: (m: Mail) => Promise<void>; appUrl: string; language: EmailLanguage; links: GuestLinks }` passed into `createPoll/updatePoll/openPoll/deletePoll/finalizePoll` as an optional last argument. Emails go out **after** the transaction commits, each in its own try/catch, logged with `log.warn('poll guest email failed', { pollId })` and never failing the request.
  - `openPoll`: mail `invite` to every guest with an email. `updatePoll` while open: to guests just added. `deletePoll` (cancel): `cancelled` to guests with an email. `finalizePoll`: `finalized` to guests with an email; attach `ics` (Task 6's `pollIcs`) only to guests who ranked the slot.
  - URL: `new URL(\`/p/${links.make('guest', x.id, x.linkVersion)}\`, appUrl).href`; share link `/p/join/${links.make('join', poll.id, joinVersion)}`.
  - `guestLink(db, userId, pollId, pid, links)` (organizer only, guest must be in the poll), `newGuestLink` (bumps `linkVersion`, mails `invite` again if it has an email and the poll is open), `shareLink(on | off | get)` (bumps or nulls `polls.joinVersion`; `get` 404s when off).
- [ ] **Step 4: Routes** in `routes.ts`: `GET/POST /polls/{id}/participants/{pid}/link`, `GET/POST/DELETE /polls/{id}/share-link`, all behind the existing `requireUser` on `/polls/*`. `pollsApi(deps?: { db; auth; notify?: NotifySettings; secret?: string })`; build `mail` per request like `peopleApi` does (`emailLanguage(c.req.raw, defaultLanguage)`), and `links = guestLinks(secret)`. In `http/app.ts`, pass `config.BETTER_AUTH_SECRET` (check how `deps` is assembled there and add it next to `notify`).
- [ ] **Step 5:** `bun run openapi`. Run the tests → PASS. Commit `Invite poll guests by email and share link`.

### Task 6: Public guest routes

**Files:** Create `apps/server/src/polls/guests-service.ts`, `guest-routes.ts`, `rate-limit.ts`; modify `schemas.ts`, `responses.ts`, `index.ts`, `http/app.ts`; extend `guests.test.ts`.

- [ ] **Step 1: Failing tests:**
  - `GET /api/guest/polls/{token}` (no cookie) → 200 with the poll, `me.participantId` = the guest, `guest: { name: null, email: 'sam@example.com', canRegister, needsName: true }`; `busy` null, `calendarId` null, other guests' `email` null.
  - Tampered token, old version, deleted poll, or 31 days after finalize → 404.
  - `PUT …/name { name: 'Sam' }` → results show "Sam". Empty or 81 chars → 400.
  - `PUT …/answers` while open counts in `results` (with Ada also answering, Sam's rank decides the recommendation); while closed → 400 "Answers are closed".
  - `GET …/event.ics` before finalize → 404; after → `text/calendar` containing the title.
  - `POST /api/guest/join/{joinToken} { name: 'Lee' }` → `{ token }`; with `email` → mails `joined` to it. Off or replaced join link → 404; closed poll → 400; poll at the participant cap → 400.
  - `canRegister`: true with sign-ups open; with sign-ups closed, true if the organizer is an admin or invites are `everyone`, else false.
- [ ] **Step 2: Rate limit** (`rate-limit.ts`):

```ts
// shortcut: per-process memory, so several API replicas each count separately; move to Postgres if Homa runs more than one.
export function fixedWindow(limit: number, windowMs: number): (key: string, now?: number) => boolean {
  const hits = new Map<string, { n: number; until: number }>();
  return (key, now = Date.now()) => {
    const h = hits.get(key);
    if (!h || h.until <= now) {
      if (hits.size > 10_000) hits.clear();
      hits.set(key, { n: 1, until: now + windowMs });
      return true;
    }
    return ++h.n <= limit;
  };
}
```

Guest routes: 120 requests per IP per minute; join: 20 per IP per hour per poll. Over the limit → throw a `TooManyRequestsError` if `@homa/core` has one, else add it there and map it to 429 in `apps/server/src/http/` (check `errors` there first). IP: first entry of `x-forwarded-for`, else `'local'`.
- [ ] **Step 3: Service** (`guests-service.ts`):
  - `guestByToken(db, links, token, now)`: `links.read('guest', token)` → `repo.findParticipantById` → must be a guest with matching `linkVersion`; poll must not be draft; finalized/cancelled more than 30 days ago (`finalizedAt ?? closedAt`) → `NotFoundError`.
  - `guestPoll(...)`: reuse `getPoll`'s assembly. Extract the body of `getPoll` after `visiblePoll` into `buildView(db, poll, viewer: { userId: string | null; participantId: string | null })` in `polls-service.ts` and call it from both.
  - `setGuestName`, `answerAsGuest` (same rules as `answerPoll`, `holds: false`), `joinPoll` (`links.read('join')`, version = `poll.joinVersion`, status open, cap, `repo.insertGuest`, mail `joined`).
  - `canRegister(db, organizerId)`: `(await getInstanceSettings(db)).signUpsOpen || (await mayInvite(db, organizerId))`. Add `mayInvite(db, userId): Promise<boolean>` to `invites-service.ts` and have `requireCanInvite` use it.
  - `pollIcs(poll, slot)`: `serializeEvent` from `@homa/core` with `uid: \`poll-${poll.id}@homa\``, summary/description/location, start/end, `tz`.
- [ ] **Step 4: Schemas.** `GuestPoll = Poll.extend({ guest: z.object({ name: z.string().nullable(), email: z.string().nullable(), canRegister: z.boolean() }) }).openapi('GuestPoll')`; `GuestName`, `GuestAnswer` (`AnswerInput` without `holds`), `JoinInput { name: 1..80, email?: z.email() }`, `JoinResult { token }`.
- [ ] **Step 5: Routes** (`guest-routes.ts`, `guestPollsApi(deps)`), no `requireUser`. Mount in `http/app.ts` beside `pollsApi`. `bun run openapi`.
- [ ] **Step 6:** Tests PASS. Commit `Let guests open, name themselves and answer a poll`.

### Task 7: Registering from a guest link

**Files:** Modify `apps/server/src/people/invites-service.ts`, `apps/server/src/auth/auth.ts`, `apps/server/src/polls/guests-service.ts`; extend `guests.test.ts` (sign up through `/api/auth/sign-up/email` as `apps/server/src/auth/email-flows.test.ts` does).

- [ ] **Step 1: Failing tests:**
  - sign-ups closed, inviting organizer: sign-up with header `x-homa-invite: <personal link>` and the guest's email → 200, `emailVerified` true; the participant row now has the user id; `GET /api/polls/{id}` as the new user works; the old guest link 404s.
  - another email with a personal link → 400 "This invite is for another email address."
  - sign-ups closed, organizer may not invite → 400 with `SIGN_UPS_CLOSED`.
  - share-link guest (no email) signs up with any email → row claimed, not verified.
  - a finalized poll where the guest ranked the chosen slot → the new user has the event copy in "Personal" and a `poll_events` row.
  - other guest rows with the same proven email (another poll) are claimed too.
  - `GET /api/invite-lookup?token=<personal link>` → `{ instanceName, invitedBy: organizer, email }`.
- [ ] **Step 2: Implement.** In `invites-service.ts`, give `lookupInvite` and `claimInviteForSignUp` an optional `polls?: { links: GuestLinks }` argument; when `links.looksLike(token)`, delegate to `guests-service.ts`:
  - `lookupGuestInvite` → organizer name, guest email; 404 unless `canRegister`.
  - `checkGuestSignUp(db, links, token, email)` → `ValidationError(INVITE_UNUSABLE)` for a bad link or `!canRegister`; `INVITE_OTHER_EMAIL` when the guest has an email that differs; returns `{ emailProven: guestEmail === email }`. No claim yet (the user doesn't exist).
  - In `auth.ts` `after` hook: when the header is a poll link, call `claimGuestSignUp(db, links, token, user)` instead of `recordInviteUse`, **after** `createCalendar` (the copy needs it). It runs `repo.claimGuests(userId, [participantId], emailProven ? email : null)` and, for each claimed row in a finalized poll whose answer ranked the final slot, creates the copy exactly as `finalizePoll` does — extract that loop body into `copyForParticipant(db, poll, slot, userId)` in `polls-service.ts` and reuse it. `admitNewUser(db, selfSignUp && !inviteToken)` stays as is: the header counts as an invite only after `checkGuestSignUp` passes, so call it before `admitNewUser` for poll links.
  - Pass `links` into `authConfig` through `AuthOptions` (built from `BETTER_AUTH_SECRET` where `createAuth` is called).
- [ ] **Step 3:** Tests PASS; run the whole server suite. Commit `Let poll guests register from their link`.

### Task 8: Ballot split for members and guests

**Files:** Modify `apps/web/src/pages/polls/BallotForm.tsx`, `PollPage.tsx`; create `MemberBallot.tsx`; update `PollPage.test.tsx` if queries change.

- [ ] **Step 1:** `BallotForm` props become:

```ts
type Props = {
  poll: Poll;
  tz: string;
  /** Slots that clash with your calendar (members only). */
  clashes?: readonly string[];
  /** Show the "Hold my ranked times" switch (members only). */
  withHolds: boolean;
  saving: boolean;
  onSave: (b: { ranked: string[]; cannot: string[]; holds: boolean }) => Promise<void>;
};
```

Remove `useHomeZone`, `usePollPrefill`, `usePollMutations` from it; `save` awaits `onSave`, then `setDirty(false)` and announces `polls.answerSaved`; on throw announces `polls.actionFailed`.
- [ ] **Step 2:** `MemberBallot({ poll })` holds the removed hooks and renders `<BallotForm poll tz={useHomeZone()} clashes={prefill.data} withHolds saving={answer.isPending} onSave={(b) => answer.mutateAsync({ id: poll.id, ...b }).then(() => undefined)} />`. `PollPage` renders `MemberBallot`.
- [ ] **Step 3:** `bun test src/pages/polls` → PASS (behaviour unchanged). Commit `Split the ballot from its member hooks`.

### Task 9: Guest pages

**Files:** Create `apps/web/src/hooks/polls/useGuestPoll.ts`, `apps/web/src/pages/guest-poll/{GuestPollPage,JoinPollPage}.tsx`, `index.ts`, `GuestPollPage.test.tsx`; routes `apps/web/src/routes/p.$token.tsx`, `apps/web/src/routes/p.join.$token.tsx`; i18n.

- [ ] **Step 1: Hooks** — `useGuestPoll(token)` (GET `/guest/polls/{token}`, parse with the `GuestPoll` zod schema added to `apps/web/src/schemas`), `useGuestMutations(token)` (`name`, `answer`; invalidate the query), `useJoinPoll(joinToken)`. Use `homaClient` + `unwrap` like `usePolls.ts`.
- [ ] **Step 2: Failing tests** (`renderApp('/p/tok', fakeApi)` as in `PollPage.test.tsx`):
  - needs-name: shows "What's your name?" and **Continue**; after it, the ballot.
  - saving calls `PUT /api/guest/polls/tok/answers` and, with `canRegister`, shows "Keep this poll and its event in your own calendar" and a **Create an account** link to `/sign-up?invite=tok`; without `canRegister`, no card.
  - finalized: "{title} is set for …" and **Add to my calendar** linking `/api/guest/polls/tok/event.ics`.
  - 404 → "This link doesn't work any more. Ask {organizer?} for a new one." (generic, no name).
  - join page: name + optional email → navigates to `/p/{token}`.
- [ ] **Step 3: Implement.** Pages sit outside `_app` (no sidebar), inside a small header with the Homa mark, language switch and theme toggle (reuse what `sign-in.tsx` renders around `AuthPage`). Ballot: `<BallotForm poll tz={browserTimeZone()} withHolds={false} saving onSave={(b) => m.answer.mutateAsync(b)} />`. Routes:

```tsx
export const Route = createFileRoute('/p/$token')({ component: GuestPollPage });
export const Route = createFileRoute('/p/join/$token')({ component: JoinPollPage });
```

Then `bun run routes:gen`.
- [ ] **Step 4: i18n** en + fa under `guestPoll.*`: `namePrompt` "What's your name?", `nameHint` "People in the poll see it next to your answer.", `continue` "Continue", `from` "{{organizer}} asks when you can do this", `saved` "Answer saved", `keepTitle` "Keep this poll and its event in your own calendar", `createAccount` "Create an account", `setFor` "{{title}} is set for {{when}}", `addToCalendar` "Add to my calendar", `dead` "This link doesn't work any more. Ask the person who sent it for a new one.", `joinTitle` "Join {{title}}", `emailOptional` "Email (optional)", `emailHint` "We'll email you your link, so you can come back to it.", `bookmark` "Bookmark this page to change your answer later."
- [ ] **Step 5:** Tests PASS. Commit `Add the guest poll and join pages`.

### Task 10: Editor — guests and share link

**Files:** Modify `apps/web/src/pages/polls/PollEditor.tsx`, `PollResults.tsx`, `apps/web/src/hooks/polls/usePolls.ts`, i18n; tests in `PollPage.test.tsx` or a new `PollEditor.test.tsx`.

- [ ] **Step 1: Failing tests:**
  - typing `sam@example.com` offers "Invite sam@example.com by email"; picking it adds a row with an envelope icon and that email; saving sends `{ email: 'sam@example.com', required: false }`.
  - an existing guest is sent back as `{ guestId, required }`.
  - **Copy link** on a guest row calls `GET …/participants/{pid}/link` and writes to the clipboard (stub `navigator.clipboard.writeText`).
  - Share link switch on → `POST …/share-link`, shows the URL and **Copy** / **New link**; off → `DELETE`.
  - with `/api/notification-channels` answering `email: false`, the note "Email isn't set up on this Homa. Copy each link and send it yourself." shows.
- [ ] **Step 2: Implement.** In the `MultiSelect`, when the search is a valid email (`z.email().safeParse`) with no matching person, append `{ value: \`email:${search}\`, label: t('polls.inviteEmail', { email }) }` (track the search with `searchValue`/`onSearchChange`). `chosen` gains a discriminated type `{ kind: 'member'; userId; required } | { kind: 'guest'; id?: string; email: string | null; name: string; required }`. Guest rows: `IconMail`, name, email, required switch, **Copy link** (only for saved guests), remove. Share link section shows only for a saved poll that's open. Email note from `useChannels().data?.email === false`. `PollResults` adds a `Badge` "guest" after guest names.
- [ ] **Step 3:** i18n: `polls.inviteEmail` "Invite {{email}} by email", `polls.guest` "guest", `polls.copyLink` "Copy link", `polls.linkCopied` "Link copied", `polls.newLink` "New link", `polls.shareLink` "Share link", `polls.shareHint` "Anyone with this link can join as a guest.", `polls.noEmail` (above). Farsi alongside.
- [ ] **Step 4:** Tests PASS; `bun run typecheck && bun run lint`. Commit `Invite guests and share a link from the poll editor`.

### Task 11: E2e

**Files:** Create `e2e/poll-guests.spec.ts`.

- [ ] **Step 1:** Follow `e2e/polls.spec.ts` (sign up Ada; `New poll` `.first()`; people picker by placeholder; toasts appear twice → `.first()`; the organizer must answer too). Ada creates a poll with two times and no people? `open` needs one other participant, so add a guest email `guest-${stamp}@example.com`, send, answer her own ballot, then turn on **Share link** and read the URL from the page. In a new context: open the share URL, type "Lee", Continue, Rank the first time, Save, see "Keep this poll…", click **Create an account**, sign up (sign-ups are open in CI), then `/polls?tab=answer` lists the poll title.
- [ ] **Step 2:** Run in CI (local e2e creates accounts; don't run it locally without Arsam's OK). Commit `Add the poll guests e2e test`.

### Task 12: Docs, changelog, QA

**Files:** `docs/CHANGELOG.md`, `docs/qa/phase-7b-poll-guests.md`, `docs/design/phase-7b-poll-guests.md` (status line → built), `docs/product/implementation-plan.md` (7b built).

- [ ] **Step 1:** CHANGELOG under `## [Unreleased]`: one sentence — "Polls can include people without an account: add them by email or turn on a share link, they answer from the link, and can then make an account to keep the poll (migration `0026_poll_guests`)."
- [ ] **Step 2:** QA doc in the style of `docs/qa/phase-7a-polls.md`: setup (Ada + a guest mailbox; SMTP via the dev fake or Mailpit if set up, else copy links), invite by email, share link join, name step, answering, results with guest tag, register with sign-ups open, closed + admin organizer, closed + non-admin organizer (no card), finalize emails with `.ics`, cancel email, new link kills old, Farsi/RTL/dark/phone.
- [ ] **Step 3:** Fold the CHANGELOG line into the commit of Task 10 (user-visible) if not yet pushed; otherwise commit docs with the last feature commit. Push, open the PR, watch CI, `graphify update .`.

---

## Self-review notes

- Spec coverage: decisions 1–10 → Tasks 5–7, 9, 10; data model → 1, 3; API → 5, 6, 7; web → 8–10; emails → 4, 5; limits → 5 (cap), 6 (rate); tests → each task + 11.
- Deviation from spec, to note in the PR: links carry the version (`{id}.{version}.{sig}`) so they verify without a lookup; the spec's `{id}.{sig}` would need the row first. Same security.
- Open risk: Better Auth's `before` hook runs before the user exists, so the claim happens in `after`; a crash between them leaves an account with the guest row unclaimed. The guest link then still works and the next sign-in path can't claim it. Acceptable for 7b; note in the PR.
