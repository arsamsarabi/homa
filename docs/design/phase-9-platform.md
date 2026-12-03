# Phase 9: platform and integrations

Status: design, 2026-12-03. One PR for the whole phase, as Arsam asked ("as many parts as possible in one PR"), built in four parts that each work on their own.

| Part | What |
|---|---|
| 9a | **Search** across events, tasks and routines |
| 9b | **API keys**, public REST docs and an **MCP server** |
| 9c | **Booking pages**: a public link where others book time with you |
| 9d | **Homa as a CalDAV server**, so phone and desktop calendar apps sync with it |

They go in that order. Each part has its own commits and tests, so if one runs long, the PR can ship without it. In that case, the missing part is named in the PR.

## Decisions

All of these are calls made without Arsam. Any can be overturned.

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
7. **CalDAV serves your own native calendars, read and write.** It serves events only (`VEVENT`). Tasks as `VTODO`, shared calendars and synced (Google, iCloud and so on) calendars stay out of 9d.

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

## Delivery

One PR on `feat/platform`, containing:

- migrations for search indexes, usernames, booking types, bookings and the DAV change log;
- one CHANGELOG paragraph per part;
- QA guides: `docs/qa/phase-9a-search.md`, `docs/qa/phase-9b-api-mcp.md`, `docs/qa/phase-9c-booking.md` and `docs/qa/phase-9d-caldav.md`;
- updated self-hosting docs for `/dav` and `/mcp` behind proxies.

## Open questions

1. Should booking pages need your approval before a booking is final? It's off in 9c; bookings confirm straight away.
2. Should CalDAV also serve tasks as `VTODO`, so Apple Reminders could sync? It's left out of 9d.
