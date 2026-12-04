# Phase 9: platform and integrations

Status: built, 2026-12-03, on `feat/platform`; what changed from this design is under [Deviations](#deviations). One PR for the whole phase, as Arsam asked ("as many parts as possible in one PR"), built in four parts that each work on their own.

| Part | What |
|---|---|
| 9-0 | **Calendar overlap fixes** (bugs Arsam reported on 2026-12-03), done first |
| 9a | **Search** across events, tasks and routines |
| 9b | **API keys**, public REST docs and an **MCP server** |
| 9c | **Booking pages**: a public link where others book time with you |
| 9d | **Homa as a CalDAV server**, so phone and desktop calendar apps sync with it |

They go in that order. Each part has its own commits and tests, so if one runs long, the PR can ship without it. In that case, the missing part is named in the PR.

## Decisions

Arsam approved the design on 2026-12-03 and settled 8 and 9. The rest are calls made without him; any can be overturned.

1. **One PR, four parts, in the order above.** Search is the smallest and the most used. API keys come before CalDAV because CalDAV signs in with an app password, which is a key with the `dav` scope. CalDAV comes last because it is the largest and the riskiest.
2. **Search is Postgres full-text, with no new service** (architecture: `tsvector` plus `pg_trgm`). Persian text gets the `simple` configuration and trigram matching, so stemming never drops it.
3. **API keys use Better Auth's `apiKey` plugin.** Keys are hashed, shown once, have a name, an optional expiry and scopes. They are rate-limited per key.
4. **Three scopes:**
   - `read`: every GET.
   - `write`: also POST, PATCH, PUT and DELETE on your own data.
   - `dav`: only `/dav`.

   A key never reaches account, security, admin or key-management routes, and it can't read another person's data beyond what that person shares with you.
5. **MCP over Streamable HTTP at `/mcp`**, using the official TypeScript SDK and authenticated with a `read` or `write` key. The tools wrap the same services as REST, so access rules can't drift apart.
6. **Booking pages are Cal.com-lite.**
   - You make **booking types**, such as "30-min call".
   - Guests pick a free slot, give a name and email, and get a confirmation email with an `.ics` and a cancel link.
   - It's free: no payments, no approval step, no reschedule (cancel and book again).
7. **CalDAV serves your own native calendars, read and write.** Shared calendars and synced (Google, iCloud and so on) calendars stay out of 9d.
8. **Bookings confirm straight away by default, with an optional approval step per booking type.** This is the norm: Calendly confirms instantly, and Cal.com does too but offers "Requires confirmation" per event type. When **Ask me to approve** is on, a booking is **pending**. It holds the slot as a tentative block, emails you with Approve and Decline, and emails the guest "Requested". It confirms or frees the slot when you answer, and frees it automatically after 48 hours with no answer.
9. **Tasks over CalDAV are your choice.** Settings → Developer → Connect a calendar app has **Also sync my tasks** (off by default). When it's on, `/dav` serves a **Tasks** collection of `VTODO`s, so Apple Reminders and Thunderbird tasks can read, add, tick and edit them. Subtasks, projects and tags map to `RELATED-TO` and `CATEGORIES` where clients support them; anything else stays Homa-only.

## 9-0: Calendar overlap fixes

Arsam reported these on 2026-12-03, with screenshots kept outside the repo because they show his own meetings:

1. **Events on top of each other.** In the week view, two events at the same time draw on top of each other with their text overlapping, instead of side by side. One of them is drawn dashed: a tentative block or an optional or unanswered meeting.
2. **Tentative poll holds overlap each other and the events under them.** Two holds of the same poll draw on top of one another. Their text also spills out of the box, and the selected one sits over the other.
3. **Short events crowd together.** Back-to-back short meetings stack with clipped titles, and a block's title can sit over the one below it.

**The fix:**
- Every block in a day column (events, poll holds, task blocks, routine sessions, and the selected or dragged block) goes through one overlap layout, so blocks that overlap in time always get their own lanes.
- Block content is clipped to the block.
- Very short blocks show only the title, on one line.
- There is a minimum visible height that never paints over the next block's start.
- The same rules apply to the day view, the 7f poll calendar's week grid and the 8b preview grid where they share the layout.
- **Tests:** unit tests for the layout (same start, nested, chained, holds plus events, zero-length) and component tests that the blocks get distinct lanes.

## 9a: Search

- **Indexes:**
  - A generated `search` column of type `tsvector` on `events` (summary, location, description), `tasks` (title, notes) and `routines` (title, notes), with a GIN index on each.
  - Trigram indexes on the titles.
- **`GET /api/search?q=&types=&limit=`** returns `[{type, id, title, snippet, when}]`.
  - `when` is the next occurrence for events, the due date for tasks and the next session for routines.
  - Results are ranked by full-text rank plus trigram similarity, and are your own data only.
  - Shared calendars are searched by title only, and only at `read` access or higher.
- **Web:**
  - The command palette searches as you type (debounced) and shows Events, Tasks and Routines groups.
  - Enter opens a **Search** page (`/search?q=`) with filters by type, and opens the event, task or routine you pick.
- **Not in 9a:** searching other people's free/busy (there's nothing to find), and fuzzy dates ("next week").

## 9b: API keys, REST docs, MCP

- **Settings → Developer** (a new tab) lists your keys: name, scopes, last used, expiry. You can **Create key** (shown once, with Copy) and **Revoke**.
- **REST:**
  - `Authorization: Bearer <key>` works on `/api/*` within the key's scopes. Session cookies keep working.
  - The OpenAPI document is served at `/api/openapi.json`, with a docs page at `/api/docs` (Scalar or Swagger UI, whichever Hono's ecosystem has ready). Both are public, since they describe the API, not your data.
- **MCP tools:**
  - **Calendar:**
    - `list_events(from, to)`
    - `find_free_time(from, to, minutes, people?)`
    - `create_event`, `update_event`, `delete_event` (write scope)
  - **Tasks:** `list_tasks(filter)`, `create_task`, `complete_task` (write)
  - **Routines:** `list_routines`, `mark_session(id, done|skipped)` (write)
  - **Planning:** `plan_tasks(range)`, a preview only, which returns the proposal. `confirm_plan` (write).
  - **Search:** `search(q)`.
- **Docs:** `docs/guides/api-and-mcp.md` explains how to make a key and connect Claude Desktop or Claude Code to `/mcp`.

## 9c: Booking pages

- **Booking types** (Settings → Booking, or a Booking page in the navigation):
  - title, slug, duration (15 min to 4 h), description;
  - availability hours (from to, and days, with a default of your planning hours);
  - a buffer before and after, minimum notice (default 4 h) and maximum days ahead (default 30);
  - the calendar bookings go to (one of your own), and an on/off switch.
- **Public page** `/b/{username}/{slug}`:
  - No sign-in.
  - A month picker with the days that have room, then that day's times, in the guest's zone (detected, and changeable).
  - A form for name, email and an optional note.
  - It is rate-limited per IP.
  - Slots come from 6c availability (all your calendars, routine sessions and holds), the type's hours, the buffers and the notice, plus existing bookings.
- **Booking:**
  - Booking re-checks the slot in a transaction (409 if it's taken) and creates the event in the target calendar, with the guest's name in the title ("30-min call with Sara") and their email as an attendee.
  - Both sides get an email with an `.ics`, using the 7a invite code. The guest's email has a signed cancel link.
  - Cancelling deletes the event and emails both sides.
- **Owner view:** a list of upcoming bookings with Cancel.
- **Usernames:** each user gets a `username` (unique, editable in Settings → Account; the default comes from the name). It is needed for the public URL.
- **Data (migration):**
  - `users.username`
  - `booking_types`
  - `bookings` (type, event_id, guest name, email, note, cancel token hash, status)

## 9c addition: approval

- The booking type switch **Ask me to approve** is off by default.
- A pending booking is a tentative block, listed under Bookings with **Approve** and **Decline**. The one-tap email links are signed, as for 8a nudges.
- Pending bookings expire after 48 hours, and the `bookings.expire` job frees the slot and emails the guest.
- Bookings go through these statuses: `pending`, `confirmed`, `declined`, `cancelled` and `expired`.

## 9d: CalDAV server

- **`/dav`, served from a new `packages/dav`:**
  - The `/.well-known/caldav` redirect.
  - Principal discovery: current-user-principal, then calendar-home-set.
  - `PROPFIND` (depth 0 and 1).
  - `REPORT`: `calendar-query` with a time-range filter, `calendar-multiget` and `sync-collection` (sync tokens).
  - `GET`, `PUT` and `DELETE` with ETags and `If-Match` / `If-None-Match`.
  - `MKCALENDAR` is refused. Make calendars in Homa.
- **Auth:** HTTP Basic with your email and an **app password**, which is an API key with only the `dav` scope. Settings → Developer → **Connect a calendar app** makes one and shows the server URL and steps for Apple Calendar, Thunderbird and DAVx⁵ (Android).
- **What it serves:**
  - Your own native calendars.
  - Read-only calendars are served read-only.
  - Events include recurrences and overrides (`RECURRENCE-ID`), written with the same `ical.js` code as export.
  - A `PUT` goes through the event service, so reminders, routine-session hooks and access rules apply. A `PUT` that adds a repeat rule to a routine session is refused.
- **Tasks (when Also sync my tasks is on):**
  - It serves a `tasks` collection with `supported-calendar-component-set` VTODO.
  - Fields map as follows:
    - title → SUMMARY
    - notes → DESCRIPTION
    - due → DUE
    - done → STATUS COMPLETED and COMPLETED
    - priority → PRIORITY (Homa 3, 2, 1 → iCal 1, 5, 9)
    - parent → RELATED-TO
    - project and tags → CATEGORIES
    - repeat → RRULE
  - A PUT from the client goes through the tasks service.
- **Sync tokens:** each calendar gets a `ctag` and change log (`dav_changes(calendar_id, seq, uid, deleted)`), written by the event service on every create, update and delete.
- **Conformance:**
  - Integration tests run against our own server with a small CalDAV client: the one in `packages/sync`, already used against Radicale, pointed at Homa.
  - Hand checks with Apple Calendar, Thunderbird and DAVx⁵ are in the QA guide.

## Tests

- **Unit and DB:** each part has unit tests and DB tests, as for earlier phases.
- **E2e (`@smoke`), one per part:**
  - Search finds a new event from the palette.
  - Make an API key, then `GET /api/events` with it, then revoke it and get a 401.
  - A guest books a slot on a booking page, and the owner sees the booking.
  - The CalDAV test uses PROPFIND on `/dav` with an app password, then PUT and GET of an event.
  - A booking type with approval goes to pending, and approving it gives a confirmed event.

## Delivery

One PR on `feat/platform`, containing:

- migrations for search indexes, usernames, booking types, bookings and the DAV change log;
- one CHANGELOG paragraph per part;
- QA guides: `docs/qa/phase-9-0-calendar-lanes.md`, `docs/qa/phase-9a-search.md`, `docs/qa/phase-9b-api-mcp.md`, `docs/qa/phase-9c-booking.md` and `docs/qa/phase-9d-caldav.md`;
- updated self-hosting docs for `/dav` and `/mcp` behind proxies.

## Deviations

What the build changed from the design above, by part.

**9-0, calendar overlap fixes**
- The open event's dashed draft takes a lane of its own in the layout, so its neighbour keeps its half. The event being edited used to leave the layout and a full-width draft was drawn over everything.

**9a, search**
- Shared calendars are searched by title only at every access level, `edit` included, not only at `read`.
- Opening a task from search needed its drawer in the URL: the open task is now `?task=` on `/tasks`. Events open through `?event=&at=` on the calendar, dropped once used.

**9b, API keys, REST docs, MCP**
- Keys come from Better Auth's `@better-auth/api-key` plugin (its own `apikeys` table, migration `0032_api_keys`), with Homa's scopes kept in the key's permissions. The plugin's own HTTP endpoints are off; keys are managed through `/api/api-keys` with a session only.
- "Last used" is updated on every request, not sampled.
- MCP tools aren't generated from the zod schemas: each tool calls the REST API in-process with the caller's key, so validation, access rules and scopes are exactly the REST ones.
- Read keys may also `POST /api/availability` and `POST /api/plan/preview`, which only read.

**9c, booking pages**
- Booking re-checks the slot under a per-owner advisory lock (not per type), so two types of one owner can't double-book the same time.
- The username is set in Settings → General, not Settings → Account.
- Extra columns beyond the list above: `booking_types.tz`, and on `bookings` `guest_tz`, `guest_language`, `start_at`, `end_at` and `decided_at`. A pending booking has no event (`event_id` is null until it's approved).
- Pending bookings are tentative holds, like poll holds: busy for availability, drawn dashed on the calendar, and opening the Booking page.

**9d, CalDAV server**
- The change log (`dav_changes`, and `dav_task_changes` for tasks) is written by Postgres triggers on events, overrides, event reminders, tasks, task tags and project and tag names, not by the event service, so every write path logs inside its transaction.
- An object's ETag is its change-log sequence number; a collection's ctag and sync-token are its highest.
- Events are served with `TZID`s and no `VTIMEZONE` blocks.
- Paths use the user's id (`/dav/calendars/<user id>/<calendar id>/<uid>.ics`), not the email or username. A PUT may use any file name: Homa keeps the name the app chose and serves the object under it (a name already holding another UID gets 400; a UID already under another name gets 403, `no-uid-conflict`).
- PROPPATCH is refused property by property (207 with 403s): names and colours are set in Homa.
- Only native calendars are served; connected and subscribed ones are left out.

## Open questions

None.
