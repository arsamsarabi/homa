# Homa: architecture

Status: draft, 2026-11-18. Source: architecture interview with Arsam Sarabi (tech lead).

## Stack

| Layer | Choice | Why |
| --- | --- | --- |
| Runtime | Bun | Fast installs, built-in test runner and TypeScript. The phase 1 spike found no blockers for the recurrence and XML libraries |
| API | Hono + `@hono/zod-openapi` | REST with an OpenAPI spec generated from zod schemas. One spec feeds the web client, the future Expo app, API-key users and MCP tools |
| DB | Postgres + Drizzle (drizzle-kit migrations) | SQL-shaped schema; raw SQL stays easy for range queries (`tstzrange`, GiST indexes) |
| Jobs | pg-boss | Postgres-backed queue and cron. No Redis, so self-host stays app + Postgres |
| Auth | Better Auth (Drizzle adapter) | Password, OIDC, passkeys, 2FA, sessions and API keys. Homa adds its own policies on top: email verification, rate limits, first user is admin |
| Search | Postgres full-text (`tsvector`, `pg_trgm`) | No extra service; Meilisearch can come later if needed |
| Web | Vite, React 19, TypeScript, TanStack Router and Query, Mantine, Zustand, `vite-plugin-pwa` | A plain SPA: the app sits behind sign-in, so it needs no server rendering. Mantine gives accessible components with RTL support, and the PWA plugin makes it installable with web push |
| Calendar views | Custom, on headless libraries | `@dnd-kit` for drag, TanStack Virtual for long ranges, Temporal polyfill for date math in the browser. No FullCalendar: its timeline views are paid |
| Recurrence | `ical.js` for parsing, expansion and serialization; `Temporal` for date math (native in Bun, polyfilled in the browser) | Chosen in the phase 1 spike (below). `rrule` was dropped |
| Tests | `bun test` (unit and integration on a throwaway Postgres) + Playwright (e2e, `@smoke` subset) | CalDAV conformance runs against a Radicale container |
| Monorepo | Bun workspaces | |
| Tooling | Biome (lint and format), TypeScript 6, `openapi-typescript` + `openapi-fetch` for the client | Biome is one fast tool for both jobs. TypeScript stays on 6.x: TypeScript 7 (the native port) has no JavaScript compiler API yet, which `openapi-typescript` needs |
| License | PolyForm Noncommercial 1.0.0 | Anyone can read, run and self-host the code; commercial hosting of it by others is not allowed |

## Repo layout

```
homa/
  apps/web/            # SPA (PWA)
  apps/server/         # Hono app: REST, CalDAV, MCP; also the worker entrypoint
  packages/core/       # domain types, recurrence, wall times and Jalali dates, availability engine, NL quick add
  packages/db/         # Drizzle schema, migrations, repositories
  packages/sync/       # provider adapters: ics, caldav, google, microsoft
  packages/dav/        # CalDAV server (WebDAV + CalDAV handlers, XML)
  packages/notify/     # reminder channels: web push, email, ntfy, gotify, webhook
  packages/api-client/ # client generated from the OpenAPI spec (web now, Expo later)
  deploy/docker/       # Dockerfile + compose for self-hosting
  docs/                # product/, self-hosting/, guides/
```

`homa-infra` (private) holds what only the hosted instance needs: `apps/site` (Astro marketing site), `apps/docs` (docs site fed from `homa/docs`), `brand/`, `deploy/` and `docs/ops/`.

## Runtime shape

```text
Browser / PWA / CalDAV clients / MCP clients / API-key scripts
                    │
                    ▼
        homa (role=api)  ── serves SPA, /api (REST), /dav (CalDAV), /mcp
                    │
                    ├── Postgres  ◄── pg-boss queues
                    │
        homa (role=worker)
                    ├── sync: ICS, CalDAV, Google, Microsoft
                    ├── reminders: web push, SMTP, ntfy, Gotify, webhooks
                    ├── poll deadlines, tentative holds, expansion cache refresh
                    └── maintenance (token purge, account deletion)
```

One image, two roles chosen by command. Compose runs `api`, `worker` and `postgres`. A tiny install can run both roles in one container (`role=all`).

## Domain model (first cut)

All rows carry `owner_user_id` unless noted. Times are stored as `timestamptz` (UTC) plus the IANA zone they were authored in.

| Table | Notes |
| --- | --- |
| `users`, `sessions`, `accounts`, `api_keys` | Better Auth tables plus `is_admin`, `onboarding_completed`, `default_sharing_preset`, `home_tz`, `locale`, `secondary_calendar` (`jalali`) |
| `instance_settings` | Not per user: one row (a check keeps it at `id = 1`, its migration inserts it) with `instance_name`, `sign_ups` (`open`, `closed`), `default_language` (`en`, `fa`) and what new accounts start with: `default_home_tz` (null: the browser's) and `default_secondary_calendar` |
| `connections` | `provider` (`ics`, `caldav`, `google`, `microsoft`), `credentials` (AES-256-GCM ciphertext: the feed URL, the CalDAV server, user name and app password, or Google's or Microsoft's access token, refresh token and expiry), `label` (the account, such as `ada on caldav.fastmail.com` or a Google or Microsoft email), `status` (`pending`, `syncing`, `ok`, `error`), `last_error`, `last_synced_at` (the last attempt), `sync_started_at` (the running sync's claim), `notice` and `notice_at` (a conflict or refused change the user should see) |
| `outbox` | Local changes waiting for a two-way calendar: one row per remote resource (`calendar_id`, `uid`, unique), `kind` (`put` an event's current state, or `delete` an `href` at its `etag`), `version` (bumped when a later change replaces it), `attempts`, `next_attempt_at`, `last_error` |
| `calendars` | `connection_id` null for native (deleting a connection deletes its calendars); `read_only` (subscriptions, and CalDAV, Google or Microsoft calendars the account can't write); `hidden` (left out of the views by the calendar filter, still synced); `remote_missing` (the last pull found it gone at the source); color (the suggested swatches keep at least 3:1 contrast on the light and dark backgrounds), `remote_id` (the CalDAV collection URL, or the Google or Microsoft calendar id), `sync_token` (CalDAV, Google), and for ICS feeds `remote_etag`, `remote_last_modified` and `content_hash` |
| `events` | Master record: summary, description, location, start/end, all-day, tz, `rrule`, `exdates`, `rdates`, iCalendar `uid` (unique per calendar), `remote_href` and `remote_etag` (the CalDAV resource holding the event, as last seen), `source` (`native`, `routine`, `task_block`, `poll`, `hold`) |
| `event_overrides` | Per-occurrence changes keyed by `recurrence_id` |
| `event_instances` | Expansion cache: one row per occurrence inside a rolling window (for example 18 months ahead), `tstzrange` with GiST index. Rebuilt per event on change |
| `attendees` | Per event: email or user, role, RSVP |
| `tasks`, `projects`, `tags`, `task_tags` | Tasks (`uid`, `title`, `notes`, `priority`, `due_date` and optional `due_time` in `tz`, `rrule`, `completed_at`), `project_id` (null for the Inbox) and `parent_id` for one level of subtasks; projects and tags are per user, names unique ignoring case. Phase 5b adds `scheduled_event_id` for a time block. See `docs/design/phase-5-tasks.md` |
| `routines`, `routine_runs` | Routine metadata; each run is a planned slot (linked event) with a done flag for streaks |
| `reminders` | An event's reminder (`event_id`, `minutes_before`, `action` `display` or `email`) or a standalone one (`title`, `starts_at`, `tz`, `rrule`, `next_fire_at`, `done_at`). Tasks and routine runs come later |
| `notifications`, `notification_deliveries` | A fired reminder occurrence (`dedupe_key` unique, `read_at`, `snoozed_until`, `done_at`), and its send on each channel (`status`, `attempts`, `next_attempt_at`, `last_error`) |
| `push_subscriptions` | A browser's web push subscription (`endpoint` unique, `p256dh`, `auth`) |
| `notification_channels` | A user's email, ntfy, Gotify or webhook channel: `kind`, `name`, `enabled`, `reminder_kinds`, `config` (AES-256-GCM ciphertext: server, topic, URL, tokens, webhook secret; null for email), `consecutive_failures`, `last_error`, `last_sent_at` |
| `invites` | Single-use invite links: `token_hash` (SHA-256 of the token, which is never stored), optional `email`, `created_by`, `expires_at`, `emailed`, `used_at`, `used_by`. See `docs/design/phase-6-sharing.md` |
| `circles`, `circle_members` | A user's private, named groups of other users on the instance (email-only contacts come with polls) |
| `calendar_grants` | Calendar → user or circle, level `freebusy`, `read`, `edit` |
| `polls`, `poll_options`, `poll_participants`, `poll_votes` | Mode (`slots`, `ranges`, `window`), constraints JSON, deadline, quorum, required flags, guest tokens (stored hashed) |
| `booking_pages` | Slug, durations, rules, target calendar |

## Key designs

### Recurrence and the expansion cache

RRULE, RDATE, EXDATE and overrides are the source of truth, because they round-trip with CalDAV, Google and Microsoft. Every write to an event re-expands that event into `event_instances` up to about 18 months ahead (`expanded_until` on the event); the nightly `calendar.extend-horizon` job moves that window forward, and range reads past it expand the series on the fly. Expansion walks the RRULE in local wall-clock time with `ical.js` and places each occurrence in the event's zone with `Temporal`, so no `VTIMEZONE` is needed. RDATEs are stored as instants and added to the RRULE's occurrences (once each, with the series' duration); EXDATEs remove either. Series edits move the RDATEs with the series, and a "this and following" split divides them at the cut. An occurrence whose time was never changed follows the series when the series moves. Rules that step a fixed wall-clock amount (minutely, hourly, daily and weekly ones with no BY* parts) start expanding near the range asked for rather than at the series' start, so the 10,000-occurrence limit per call applies to the range. A rule with more than 5,000 occurrences up to the horizon (hourly, minutely, or daily for decades) caches only 5,000 from a day ago: `expanded_from` marks where that window starts, and reads before it expand on the fly as reads past `expanded_until` do. The nightly job moves such windows forward. Event reminders read the cache, so a reminder more than the window ahead of a dense rule's occurrence (about three days for every minute) doesn't fire. Reads for views, free/busy and polls query `event_instances` by range. Edits of "this and following" split the series into two masters, as RFC 5545 clients do.

A yearly event can keep `events.repeat_calendar` (`jalali`, `hebrew`, `dangi` or `indian`). Expansion then walks that calendar with Intl: each year lands on the same month and day, or on the last valid day of that month when the day is missing. The RRULE stays `FREQ=YEARLY` in Homa. Sync writes coming occurrences as RDATEs (plus `X-HOMA-REPEAT-CALENDAR` and `X-HOMA-RRULE`) and the nightly horizon job re-uploads them. A pull that drops those X- properties keeps the stored calendar.

The web app shows the calendar in the user's home zone (`home_tz`, or the browser's when unset), set under Settings. It converts each instant to "wall time" in that zone, a `Date` whose UTC fields are that zone's clock, so day and week math has no clock changes and never depends on the browser's own zone (`wallOf` and `instantOf` in `@homa/core/time`); drags and the event form convert back to instants (a skipped time moves forward by the gap, a repeated one takes the earlier, as Temporal's `compatible`). New timed events take the home zone; the event form can change an event's zone. With `secondary_calendar = jalali`, views add Solar Hijri dates (Intl's `persian` calendar) and Persian occasions: Nowruz, Sizdah Bedar, Chaharshanbe Suri and Yalda.

### Quick add

One line becomes an event: "Dentist tue 3pm 45m", "Holiday 3-7 Dec", "Team sync every Monday 10am", "جلسه فردا ساعت ۳ عصر", "تولد ۱۵ آذر". `parseQuickAdd` in `@homa/core` (`src/quick-add/`, also exported as `@homa/core/quick-add`) is a small rule-based parser with no dependencies and no network, so the web app and a future mobile app share it. It takes the text, "now", the user's home zone (else the browser's) and the week start, and returns the leftover text as the title, a start and end (instants, or UTC midnights for all-day events), an optional RRULE, whether the slot was a default (nothing said when: the next whole hour), and whether the line began with "remind me" (the hook for reminders). Rules match a normalized copy of the text (Persian and Arabic-Indic digits, Arabic yeh and kaf, the non-joiner) and take a match only if it fits, so text they can't use stays in the title. Wall times become instants with the shared `wallOf` and `instantOf` (`@homa/core/time`, which the web app's views use too), and Jalali dates go through `fromJalali`, the inverse of the views' `jalaliDate`. With `secondCalendar` set to Hebrew, Indian national or Korean, rules for that calendar run first (`second-calendar.ts`). The grammar, defaults and limits are in `docs/design/phase-4c-quick-add.md`.

The calendar page shows it as a field under the toolbar ("Q" focuses it) with a live preview as the field's description; Enter creates the event in the calendar last created in (kept per browser), else the first writable one, and Shift+Enter, Alt+Enter or "More options" open the event editor filled in.

### First user and instance settings

The first account on an instance becomes its admin (`users.role = 'admin'`, set in Better Auth's user-create hook). Until it exists, `GET /api/instance` answers `needsSetup: true` and the web app sends signed-out visitors to `/setup` instead of sign-in: a stepper that creates the admin account, reviews the instance settings (name, sign-ups, default language, default home zone and second calendar), then the admin's own settings, then the calendar. Everyone after that signs up and onboards as usual.

With email set up (`HOMA_SMTP_URL`), Better Auth's own flows send account emails through the same nodemailer transport as email reminders (`apps/server/src/auth/emails.ts`, text and branded HTML, English or Farsi from the request's `Accept-Language`, which the web app sets to its own language, else the instance default). New accounts must confirm their address (`requireEmailVerification`, on by default with email, `HOMA_REQUIRE_EMAIL_VERIFICATION` to override): sign-up then doesn't sign in, sign-in answers `EMAIL_NOT_VERIFIED` and resends the link, and the link (`/api/auth/verify-email`, a 1-hour JWT) signs in and lands on `/verify-email`. The admin is marked confirmed in the user-create hook, since the setup code already proves they run the server. Password reset links (`/api/auth/reset-password/{token}`, single use, 1 hour, stored in `verifications`) land on `/reset-password`, and a reset revokes every session. The send callbacks don't wait for the mail server, so the answer takes as long, and says the same, whether or not an address has an account; Better Auth's default rate limits cover these routes (3 a minute per address). The sign-up hook refuses with 400, not 403: with confirmation on, Better Auth turns a 403 from that hook into its generic "check your email" reply.

The admin sign-up is gated by a 4-digit setup code, so whoever reaches a fresh instance first can't take it over. The API makes the code at start (when there are no users), prints it to the log (`first-run setup code: 1234`), and keeps it in memory. The setup page sends it in the `x-homa-setup-code` header with the sign-up, and the user-create hook rejects the first account without it (403). Five wrong codes replace it with a new one, printed again. `HOMA_SETUP_CODE` pins the code for automated tests. The code lives in one API process, so with several API replicas the first sign-up must reach the one whose log you read.

The admin changes the instance settings later at `/admin` (tabs: General, Sign-ups and invites, Single sign-on), linked from the account menu for admins only; `GET`/`PATCH /api/admin/instance` check the role on the server (401 signed out, 403 for non-admins). The same hook turns self sign-ups away with a 403 while `sign_ups = closed` (accounts the admin creates still work), and gives every new account the default home zone and second calendar. The web app uses `default_language` when the browser has no saved language choice; the sign-in page hides the sign-up link while sign-ups are closed.

### ICS import and JSON export

`POST /api/calendars/{id}/import` takes an `.ics` file (`text/calendar`) into one of the caller's calendars; anyone else's calendar is a 404. `@homa/core` (`src/ics/`) parses it before the transaction; then one transaction inserts or replaces each event, writes its overrides and re-expands it into `event_instances`. The response counts imported, updated and skipped events, with up to 50 warnings.

The file is treated as hostile:

| Limit | Value |
| --- | --- |
| Size | 5 MB (checked on the request body before it is read whole) |
| Components (`BEGIN:` lines) | 5,000 |
| EXDATEs and RDATEs per event | 1,000 each |
| Occurrences one import adds to the cache | 200,000; past that the whole import rolls back |
| Strings | summary 500, location 500, description 10,000 characters, UID 255; control characters are dropped |

Nothing in the file is fetched. VALARM, ATTACH and X- properties are ignored (X-LIC-LOCATION inside a VTIMEZONE is read only to name its zone). A file that isn't iCalendar, or breaks a limit, is a 400 with the reason; one unusable event is skipped with a warning.

Mapping, per VEVENT:

- SUMMARY, DESCRIPTION, LOCATION as text; DTSTART with DTEND or DURATION. An all-day event without an end lasts a day; a timed event without a length is skipped.
- `VALUE=DATE` gives an all-day event at UTC midnights with `tz = 'UTC'`.
- A DATE-TIME is read as wall-clock fields and placed with `Temporal`, never with the file's VTIMEZONE rules. Its TZID becomes an IANA zone: an IANA name (also behind a prefix such as `/mozilla.org/…/Europe/London`), a Windows name from CLDR's table (Outlook and Exchange often send no VTIMEZONE), or the X-LIC-LOCATION of the file's VTIMEZONE for that TZID. Otherwise the times are read as UTC and a warning names the TZID. `Z` times are UTC; floating times use the user's home zone (UTC when unset).
- RRULE, EXDATE and RDATE as stored. An RDATE `PERIOD` keeps only its start.
- A component with RECURRENCE-ID becomes an override in `event_overrides`, keeping only the fields that differ from the series; a cancelled one (`STATUS:CANCELLED`) becomes an EXDATE. One without its series in the file is skipped.
- The UID matches events within the calendar (`events_calendar_uid_key`), so importing the same file twice updates the events and replaces their overrides instead of adding copies. Events without a UID, with a UID used twice, or cancelled masters are skipped.

Golden fixtures in the shape of Google, Outlook and iCloud exports (`packages/core/src/ics/fixtures/`) cover DST-crossing weekly series with moved and cancelled occurrences, Windows zone names and RDATEs.

`GET /api/export` downloads everything the user owns as one JSON document (`Content-Disposition: attachment`):

```json
{
  "version": 1,
  "exportedAt": "2026-11-19T12:00:00.000Z",
  "settings": { "homeTz": "Europe/London", "secondaryCalendar": "none" },
  "calendars": [{ "id": "…", "name": "Personal", "color": "#7d7fa3", "createdAt": "…", "updatedAt": "…" }],
  "events": [{ "id": "…", "calendarId": "…", "uid": "…", "summary": "…", "start": "…", "end": "…", "allDay": false,
    "tz": "Europe/London", "rrule": "FREQ=WEEKLY;BYDAY=MO", "exdates": [], "rdates": [],
    "overrides": [{ "recurrenceId": "…", "start": "…", "end": "…", "summary": null, "description": null, "location": null }] }]
}
```

Events have the same fields as `GET /api/events/{id}`. `version` goes up when a field changes meaning or goes away; added fields keep it.

### Availability engine

One function in `packages/core` answers "when is this set of people busy between A and B?". It merges each person's `event_instances` (only calendars they share at `freebusy` or higher with the asker), routine blocks they marked busy, and tentative holds. Auto-suggest, polls, the planning wizard and booking pages all call it. It returns busy intervals only, never titles, unless the grant allows details.

### Polls

`apps/server/src/polls` runs a poll from draft to a set time ([phase-7-polls.md](../design/phase-7-polls.md)). Scoring is pure (`@homa/core/polls`: Borda points, required people and quorum decide what's eligible; `suggestSlots` walks the availability engine's busy time). Finalizing makes the organizer's event and a copy in each participant's first Homa calendar, linked through `poll_events`; the events service refuses time or place changes on them and passes the organizer's title and description to the copies. Holds are never stored as events: `repo.listHolds` derives them from open polls' slots, and availability counts them as busy. Poll notices are worded once per reader at insert, so the bell, push and channels show them unchanged. The `polls.close-due` job closes polls at their deadline.

### Sync

Each provider implements one adapter interface in `packages/sync`: `listCalendars`, `pullChanges(calendar, since)`, `pushChange(op)`. Pulls are incremental (Google `syncToken`, CalDAV `sync-collection` with ETag fallback, ICS conditional GET with a content hash) or, for Microsoft, a full listing that only reads events whose `changeKey` changed. Local writes to a connected calendar go to an outbox processed by the worker, with ETag or `If-Match` conflict detection; on conflict the remote wins and the user sees a notice. ICS calendars are read-only and have no outbox.

**Provider adaptors.** A provider's own iCalendar fields (its `X-` properties) go through an adaptor in `packages/sync/src/providers/`, one file per provider, never into the shared parser or serializer. Each implements `IcsExtension` from `@homa/core`: `read` on a series' `VEVENT` during a pull, `write` on the outgoing one during a push, and `carries` for the fields it has. The CalDAV adapter picks one by server host (`caldavProvider`) and hands it to `parseIcs`; the outbox gets it from `SyncAdapter.extension` for `serializeEvent`. The only adaptor so far is iCloud's, for travel time (`X-APPLE-TRAVEL-DURATION`; see [travel-time.md](../design/travel-time.md)).

**ICS subscriptions (phase 3a).** `POST /api/connections/ics` takes a feed URL (`http`, `https`, or `webcal`, read as `https`) or a holiday catalog id. It fetches and parses the feed first, so a bad URL is a 400 and never a broken connection, then in one transaction creates the connection, one read-only calendar (named by the request, else the feed's `X-WR-CALNAME`) and its events. Renaming and recoloring use `PATCH /api/calendars/{id}`; `DELETE /api/connections/{id}` removes the connection, its calendar and the events. `DELETE /api/calendars/{id}` on a subscribed calendar is a 400.

A pull sends `If-None-Match` and `If-Modified-Since` from the last fetch. A 304, or a body whose SHA-256 matches the last one, is "unchanged": nothing is parsed or written. Otherwise the feed is parsed with the `.ics` import parser and its limits (5 MB, 5,000 components, 200,000 cached occurrences) and applied as a snapshot in one transaction: events are upserted by UID within the calendar and re-expanded, as in an import, and events whose UID is no longer in the feed are deleted. The network call never runs inside a transaction.

Read-only calendars: creating, changing, moving into, deleting or importing into one is a `ReadOnlyError` from `@homa/core`, a 403. The web app opens their events as details, without a form, doesn't drag them, and leaves them out of the calendar pickers.

**CalDAV (phase 3b).** Two-way, with Basic auth and an app password (iCloud, Fastmail, Nextcloud, Radicale and other servers all offer them). `POST /api/connections/caldav` takes the server URL, user name and app password. Discovery asks the URL for `current-user-principal` (`PROPFIND`, depth 0), falls back to `/.well-known/caldav` on the same host, then reads the principal's `calendar-home-set`; a failure is a 400 with the reason, so nothing is saved. The connection is stored with its home URL and no calendars. `GET /api/connections/{id}/remote-calendars` lists the collections in the home (`PROPFIND`, depth 1) that are calendars and hold `VEVENT`s (by `supported-calendar-component-set`), with `displayname`, Apple's `calendar-color` and `current-user-privilege-set`: a calendar without `write`, `write-content`, `bind` or `all` is read-only in Homa. `PUT /api/connections/{id}/calendars` sets exactly which ones sync: each new one becomes a local calendar with `remote_id` set to its URL and is pulled at once; one left out loses its local calendar and events, never anything on the server. Presets in the web app fill `https://caldav.icloud.com`, `https://caldav.fastmail.com` and `https://<host>/remote.php/dav` (Nextcloud).

Requests reuse the feed fetch rules: the private-network check on every hop, a 30-second timeout, 5 MB per answer, and redirects followed by hand with the same method and body (at most 5, and never from https to http, so the password isn't sent in clear text). Credentials are sent to whatever host the server points to (iCloud moves accounts to `pNN-caldav.icloud.com`). XML is read with `@xmldom/xmldom`, by namespace, so prefixes and default namespaces don't matter.

Pulls use `sync-collection` (RFC 6578, depth 0) with the calendar's stored `sync_token`. A 403 or 409 (or any answer with the `valid-sync-token` precondition) means the token expired: the pull starts again with an empty token, a full listing. A server without `sync-collection` (400, 403, 405, 409, 415 or 501 to the first one) falls back to a `calendar-query` for every `VEVENT`'s ETag, compared with the hrefs and ETags Homa holds. A full listing also deletes what Homa holds and the server no longer lists. Changed hrefs (an ETag that differs from the stored one) are downloaded with `calendar-multiget`, 50 at a time, and each resource is parsed with the `.ics` import parser and its limits; one Homa can't read is skipped with a warning, and a resource without a `VEVENT` (a to-do) counts as gone. Each resource's events are upserted by UID, with the resource's href and ETag on the event. A sync of a connection pushes its outbox first, then pulls each of its calendars, each in its own transaction; one calendar failing doesn't stop the others, and the first error becomes the connection's `last_error`. Paged sync-collection answers (507) aren't followed yet.

**Outbox.** Creating, changing or deleting an event in a writable CalDAV or Google calendar writes an `outbox` row in the same transaction as the change. Each event is one remote resource holding the series and its overrides, so `@homa/core` (`opsForCreate`, `opsForChange`, `opsForDelete`) maps every change to "upload this event" or "delete this resource": a "this" or "all" edit, and deleting one or following occurrences, upload the event; a "this and following" split uploads the shortened series and creates the new series as a new resource with its own UID; moving an event to another calendar deletes the old resource and creates one in the new calendar; deleting the whole event deletes its resource with the ETag it had. A later change to the same event replaces the pending op and bumps its `version`, and an event that was never uploaded just cancels its pending upload when deleted. `.ics` imports into a CalDAV calendar upload every imported event.

The `sync.outbox` job runs every minute and pushes each connection with due ops under a push-only claim (it doesn't touch the status), skipping connections that are syncing; "sync now" and the scheduled sync push too. An upload serializes the event as it is when pushed (`serializeEvent` in `@homa/core`: `DTSTART`/`DTEND`, `RRULE`, `EXDATE` and `RDATE` with the event's IANA zone as `TZID`, UTC events as `Z` times, all-day ones as dates, and one `VEVENT` per override with its `RECURRENCE-ID`; no `VTIMEZONE`, which Radicale, Nextcloud and Fastmail don't need) and `PUT`s it with `If-Match: <etag>`, or `If-None-Match: *` at `<calendar>/<uid>.ics` when it's new. A delete is a `DELETE` with `If-Match`; without a known ETag nothing is deleted, and a 404 counts as done. The new ETag is stored on the event (read back with a multiget if the server sends none), and the op is removed only if its version is still the one pushed. Ops are independent: a network error, a 5xx, 408 or 429 waits 1, 2, 4 … minutes (at most 6 hours) and the rest go on; after 12 tries, or at once for any other refusal (a 403, say), the op is dropped and the connection gets a notice naming the event. Our own uploads come back in the next pull with the ETag Homa already holds, so they aren't downloaded again.

**Conflicts.** The remote wins. A 412 on a push (or a 404 on an update) means the server's copy changed: Homa fetches it again and writes it over the local event, or deletes the local event if it's gone, drops the op and sets the connection's notice ("Your change to "Stand-up" conflicted with a change on the server, so the server's version was kept."). A pull that brings a remote change or delete for an event with a pending op does the same. Remote data is only deleted with `If-Match` at the ETag Homa last saw, so a delete never removes a version the user hasn't seen. The web app shows the notice on the connection until it is dismissed (`DELETE /api/connections/{id}/notice`).

Conformance runs against a real Radicale in CI (`TEST_CALDAV_URL`; `apps/server/src/connections/caldav.test.ts`): discovery, pulls, incremental pulls, remote deletes, local creates, edits and deletes, a "this and following" split, a 412 conflict and another user's access. A fake server in `packages/sync` covers what Radicale doesn't do: no `sync-collection`, an expired token and `.well-known` redirects. Nextcloud, iCloud and Fastmail are still to be checked by hand.

**Google (phase 3c).** Two-way over Calendar API v3 with plain `fetch` (no SDK), with the instance's own OAuth client (`HOMA_GOOGLE_CLIENT_ID` and `HOMA_GOOGLE_CLIENT_SECRET`, both optional; `GET /api/instance` says `googleCalendar: true` when they and `HOMA_ENCRYPTION_KEY` are set, and the web app shows "Connect Google" only then). It is a calendar connection, not a sign-in, so Better Auth isn't involved. `GET /api/connections/google/start` (signed in) makes a random `state` and a PKCE verifier, stores them in an `HttpOnly`, `SameSite=Lax` cookie on `/api/connections/google` for 10 minutes, encrypted with the app key and the user id as associated data, and redirects to Google with the `calendar`, `openid` and `email` scopes, `access_type=offline`, `prompt=consent` and the S256 challenge. Google sends the browser to `${HOMA_URL}/api/connections/google/callback`; it only goes on if the cookie decrypts for the signed-in user, hasn't expired and its state matches (so a forged callback, or another user's, is refused), then trades the code for tokens (with the verifier), checks the calendar scope was granted, reads the email from the ID token (straight from the token endpoint over TLS) for the label, and saves the connection without calendars. It redirects to `/settings?google={id}`, which opens the calendar picker, or to `/settings?googleError=denied|state|failed`. Tokens are refreshed a minute before they expire, or once after a 401, and stored again; `invalid_grant` (revoked, or 7 days old while the OAuth app is in Testing) sets the connection to error with a message to connect again.

The calendar picker and `PUT /api/connections/{id}/calendars` work as for CalDAV, from `calendarList`: `owner` and `writer` calendars are writable, `reader` and `freeBusyReader` ones read-only. Pulls use `events.list` with `singleEvents=false`, so a series is its master (with `recurrence`: RRULE, EXDATE and RDATE lines) plus one event per changed or cancelled occurrence (`recurringEventId`, `originalStartTime`), paged with `nextPageToken`. Without a `syncToken` everything is listed and what Homa holds that isn't is deleted; with one only changes come, and a 410 starts a full listing again. A change to an occurrence refetches its whole series (`events.list?iCalUID=…&showDeleted=true`); a master that comes back with the ETag Homa holds (its own upload) is skipped. Each series is written out as one iCalendar object (all-day `date`s as `VALUE=DATE`, `dateTime`s in their `timeZone`, else the calendar's, cancelled occurrences as `STATUS:CANCELLED`) and read with the `.ics` import parser, so the limits and recurrence checks are the same as an import; one resource per series, its href the master's URL and its ETag the master's. `workingLocation` events are left out. Pushes go through the same outbox: a new event is inserted with an id derived from its UID (SHA-256 in hex, valid base32hex), so a retried insert can't duplicate it (a 409 becomes a patch); a changed one is a `PATCH` with `If-Match`, which leaves guests, reminders and meeting links alone; each override patches its instance (`{series id}_{original start}`, Google's id convention); a delete is a `DELETE` with `If-Match`. A 412 (or 404/410 on a patch) is a conflict and the remote wins, as for CalDAV. Every call has a 30-second timeout and a 5 MB answer cap; tokens are never logged. `apps/server/src/connections/google.test.ts` and `packages/sync/src/google/` test against a fake Google (`@homa/sync/testing`). Known limits: turning a series back into a single event, and removing an override, aren't pushed; an echo of an override push can still drop a newer local edit to the same series made within the same minute.

**Microsoft (phase 3d).** Two-way with Outlook.com and Microsoft 365 over Microsoft Graph v1.0 with plain `fetch`, with the instance's own Entra ID app (`HOMA_MICROSOFT_CLIENT_ID` and `HOMA_MICROSOFT_CLIENT_SECRET`, both optional; `GET /api/instance` says `microsoftCalendar: true` when they and `HOMA_ENCRYPTION_KEY` are set, and the web app shows "Connect Outlook" only then). The connect flow is Google's (`apps/server/src/connections/oauth-service.ts` serves both): `GET /api/connections/microsoft/start` keeps the state and PKCE verifier in an encrypted `HttpOnly` cookie on `/api/connections/microsoft`, bound to the user and the provider, and redirects to the v2.0 `common` endpoint (personal, work and school accounts) with `offline_access openid email User.Read Calendars.ReadWrite`, `prompt=select_account` and the S256 challenge. The callback (`${HOMA_URL}/api/connections/microsoft/callback`) checks the cookie and state, redeems the code with the verifier and the client secret, checks `Calendars.ReadWrite` was granted, labels the connection with the ID token's `email` (else `preferred_username`) and redirects to `/settings?microsoft={id}` or `?microsoftError=denied|state|failed`. Microsoft rotates refresh tokens, so every refresh stores the new pair; `invalid_grant` or `interaction_required` sets the connection to error with a message to connect again.

Calendars come from `GET /me/calendars` (`canEdit` false is read-only, `hexColor` the color). Graph v1.0 tracks changes (`calendarView/delta`) only for the primary calendar, and per-calendar delta is beta, so a pull lists `/me/calendars/{id}/events` (single events and series masters, paged with `@odata.nextLink`, 100 per page) with Homa's UID property expanded, and skips every event whose `changeKey` is the one Homa holds (unchanged, or its own upload). A changed series master is fetched again with `cancelledOccurrences` and `exceptionOccurrences`; this relies on Exchange giving the master a new `changeKey` when one of its occurrences changes. What Homa holds that isn't listed is deleted; `sync_token` stays empty. Requests send `Prefer: outlook.timezone="UTC", outlook.body-content-type="text"`. Each series is written out as one iCalendar object and read with the `.ics` import parser, as for Google: the event's zone is `originalStartTimeZone` (a Windows name mapped to IANA with CLDR's table, or an IANA name; the owner's home zone if neither works), the pattern becomes an RRULE (`daily`; `weekly` with `BYDAY` and `WKST`; `absoluteMonthly`/`absoluteYearly` as `BYMONTHDAY`/`BYMONTH`; `relativeMonthly`/`relativeYearly` as `BYDAY=2TU`, or `BYDAY=MO,FR;BYSETPOS=-1` for several days; `numbered` as `COUNT`, `endDate` as `UNTIL` at the end of that day), exceptions become overrides at their `originalStart`, and cancelled occurrences EXDATEs at the date in their id (`OID.{master}.{date}`, Graph's documented example) and the series' start time. HTML bodies are stripped to text.

Pushes go through the outbox. Graph documents no `If-Match` for events, so a change or delete first reads the event's `changeKey` and a mismatch is a conflict (the remote wins, as for CalDAV); a change that lands between that read and the write isn't caught. A new event is `POST`ed with a `transactionId` derived from its UID (a retried create returns the same event) and Homa's UID in a private named property (`String {4f1a8c52-7d36-4e0b-9a1f-6c2b3d8e5a71} Name homaUid`), which pulls read back instead of Graph's own `iCalUId`; Graph picks the id, so `pushChange` returns the href and the outbox stores it (other adapters return none and keep the planned href). Times are sent as wall times in the event's zone with its Windows name (CLDR), or the IANA name when CLDR has none; all-day events as midnights in UTC. RRULEs become a `patternedRecurrence`; rules Graph can't hold (`FREQ` below daily, `BYHOUR`, `BYWEEKNO`, `BYSETPOS` without days, several `BYMONTHDAY`s, negative days, the fifth week, RDATEs) are refused with a notice that says why. After the master, each override `PATCH`es its occurrence (found among the exceptions, or with `/instances` over the minute it was first at) and each EXDATE deletes its occurrence. A 429 or 503 is a retriable push error that waits at least the `Retry-After` it gives (the outbox's backoff otherwise), and a 404 on a calendar's listing is `CalendarGoneError`. `apps/server/src/connections/microsoft.test.ts` and `packages/sync/src/microsoft/` test against a fake Graph (`@homa/sync/testing`) that enforces the documented rules. Known limits: every sync downloads the calendar's listing; turning a series back into a single event, and removing an override, aren't pushed.

**Calendars gone at the source.** A Google calendar deleted on Google (or no longer shared with the account) answers 404 to `events.list`; a CalDAV collection answers 404 or 410 to its `REPORT`. The adapters throw `CalendarGoneError` (a `SyncError` in `@homa/sync`), and the sync marks that calendar `remote_missing` instead of failing the connection: the others keep syncing and the status stays `ok`. A later pull that works clears the mark. The API returns it as `remoteMissing` on the calendar; `GET /api/connections/{id}/remote-calendars` lists such calendars after the account's own, with `missing: true`, and `PUT /api/connections/{id}/calendars` accepts them, so the picker keeps them until they're unticked. `DELETE /api/calendars/{id}` deletes a connected calendar only while it's marked; its events, their occurrences and its outbox ops cascade. Settings → Connected calendars says which calendar went and offers **Remove from Homa**, after a confirmation.

**Worker.** `sync.connections` runs every 5 minutes and syncs, one at a time, up to 50 connections whose last attempt is older than `HOMA_SYNC_INTERVAL_MINUTES` (default 30). Each sync first claims its connection (`sync_started_at`; a claim older than 10 minutes is taken over), so overlapping runs and "sync now" never sync one connection twice at once. A failure sets `status = error` and `last_error` to a message safe to show, which never contains the URL, and the run goes on; the job logs counts only. "Sync now" (`POST /api/connections/{id}/sync`) runs the same sync in the API request and answers with the result, so it needs no queue in the `api` role.

**Outbound fetches (SSRF).** Feed URLs are user input fetched by the server, so `packages/sync` only allows `http` and `https` without user info, resolves the host and refuses loopback, private (RFC 1918, unique local), link-local (including `169.254.169.254` metadata), CGNAT, multicast, documentation and reserved addresses, also as IPv4-mapped IPv6; every redirect (at most 5) is checked again. Fetches time out after 30 seconds (`AbortSignal.timeout`) and stop reading past 5 MB. `HOMA_SYNC_ALLOW_PRIVATE_NETWORKS=true` lifts the address check for self-hosters with a calendar server on their own network (and in tests, which talk to loopback servers). Known gap: the address is checked at lookup and `fetch` resolves the name again, so a DNS-rebinding server could still answer with a private address on the second lookup.

**Credentials.** A connection's secrets are stored as AES-256-GCM ciphertext (`v1.<iv>.<ciphertext and tag>`) under `HOMA_ENCRYPTION_KEY` (32 bytes, base64), with the connection id as associated data, so a ciphertext copied onto another row doesn't decrypt. ICS feed URLs count as secrets, since private links (iCloud, Google "secret address") carry a token; they and CalDAV app passwords are never logged or returned by the API. The key is optional until the first connection: without it, subscribing answers 503 with the reason, and a server that has connections refuses to start. Nothing is derived from `BETTER_AUTH_SECRET`, so rotating that secret doesn't lose connections. Losing or changing the key means adding each connection again (the sync reports that the key changed).

**Holiday catalog.** A small list of public-holiday feeds in `packages/sync/src/holidays/catalog.ts` (a data file, not a table): the three UK bank-holiday feeds from GOV.UK (Open Government Licence v3.0) and Iran's public holidays in English and Persian from Google Calendar's public holiday calendars (Google's terms; no open license). `GET /api/holiday-calendars` lists them; subscribing with `holidayId` uses the stored URL.

### Reminders

Design: `docs/design/phase-4a-reminders.md`. Event reminders are offsets before the start, stored per series, so every occurrence gets them; the delivery job reads due occurrences from `event_instances` rather than storing a fire time per reminder. Standalone reminders keep `next_fire_at`. A pg-boss cron job (`reminders.deliver`, every minute, in the worker) creates notifications with `ON CONFLICT (dedupe_key) DO NOTHING` (key: event, occurrence and fire time), so restarts and parallel workers can't remind twice; brings back snoozed ones; then claims pending deliveries (`FOR UPDATE SKIP LOCKED`, a 5-minute lease) and sends them, retrying with backoff. Whole-day offsets are wall-clock days in the event's zone; a reminder more than an hour late is skipped. The bell polls `GET /api/notifications` every 30 seconds. Web push signs with VAPID keys from the environment or generated once into `instance_settings`; the PWA's service worker imports `apps/web/public/push-sw.js` (plain JavaScript, the one exception to TypeScript in the web app, since it is loaded by `importScripts`). Channels (`docs/design/phase-4b-channels.md`) add a delivery per channel (`channel:{id}`), so each retries on its own; email uses `HOMA_SMTP_URL`, and ntfy, Gotify and webhook addresses must be public https unless `HOMA_NOTIFY_ALLOW_PRIVATE_NETWORKS` is set. Sync maps reminders to `VALARM`, Google `reminders.overrides` and Outlook's single `reminderMinutesBeforeStart`; reminders on read-only calendars stay local.

### Routines

Design: [phase-8a-routines.md](../design/phase-8a-routines.md). `routines` holds the habit (target per week, days, time of day, duration, calendar, its own IANA zone, `paused_at`, `archived_at`, `last_placed_on`); `routine_runs` holds each session with its status (`open`, `done`, `skipped`), times and `event_id`. A session is an ordinary event with `source = 'routine'` and `events.routine_id`, made through the events service, so reminders, the occurrence cache, free/busy and sync-out all apply; only calendars the routine's owner owns are allowed, and such events can't repeat. Placing is a pure function (`@homa/core/routines` `placeRuns`) fed by the availability service; `apps/server/src/routines/placing.ts` fills this week and next up to the target, inside a transaction holding `pg_advisory_xact_lock` on the routine, so concurrent placements can't overfill. Weeks start on the user's setting, else the instance language's (`weekStartOf`). Multi-step writes (re-place, an edit that moves or renames sessions, archive, delete) run in one transaction, passing it to the events service. Moving a session's event, in Homa or by a sync pull, updates the run's times; deleting it (an event, its calendar or its connection) marks an open run skipped. The `routines.place-daily` job runs hourly and places each active routine once a local day from 03:00 in its zone (a failure is logged and waits for the next day). `routines.nudge` runs every minute and, once per run, writes a "Did you do it?" notification that goes out on the user's channels like a reminder, with signed one-tap links `/r/{token}/done|skip`. A GET on a link shows a page that submits itself as a POST, which does the work once, and the pages send `Referrer-Policy: no-referrer` and `Cache-Control: no-store`.

### Planning

Design: [phase-8b-plan-wizard.md](../design/phase-8b-plan-wizard.md). The wizard places tasks with a pure function in `@homa/core` (`planTasks`): ordered by overdue, due date and priority, each task goes in the earliest free gap inside the user's planning hours (`users.planning_hours`), before its due date, with a 10-minute gap; whatever doesn't fit is returned unplaced. Busy time comes from the availability service, so events and routine sessions count. `POST /api/plan/preview` computes a proposal and writes nothing; the browser holds and edits it. `POST /api/plan/confirm` creates every task block in one transaction, or none, and refuses with 409 if a new clash appeared since the preview. It is idempotent through `plan_confirmations` (one row per client-chosen key), so a retried request returns the first result. Estimates live in `tasks.estimate_minutes` (default 30 when empty). Blocks are the 5b task time blocks (linked events), so reminders, sync-out and free/busy apply unchanged.

### Permissions

Every read path takes the viewer and resolves grants: owner, direct grant, circle grant, then the owner's default preset. Link guests in polls get a scoped token that can only read that poll and write their own vote.

### CalDAV server

Design: [phase-9-platform.md](../design/phase-9-platform.md#9d-caldav-server). `/dav` (and the `/.well-known/caldav` redirect) is mounted outside `/api`, like `/feeds` and `/mcp`, and serves a person's own native calendars to CalDAV clients; connected, subscribed and shared calendars are left out, and read-only ones are served read-only. It signs in with HTTP Basic: the account's email (any case) or username, and an app password, which is an API key with only the `dav` scope. Other keys, revoked keys and banned accounts get 401, and 10 wrong sign-ins for one login from one address in 15 minutes block that login there for the window (429), as do 100 for any logins from one address; an unknown login still checks the key, so it answers as slowly as a known one. Paths use ids: `/dav/calendars/<user id>/<calendar id>/<name>.ics`. The name is the UID unless a client PUT the object under another one, which the change log keeps (`name`), so later requests use the client's name; a PUT naming an existing object with a different UID is a 400, and a new name for a UID already in the collection a 403 (`no-uid-conflict`). It answers principal discovery (`current-user-principal`, `calendar-home-set`), `PROPFIND` depth 0 and 1, `REPORT` (`calendar-query` with a time range, `calendar-multiget`, `sync-collection`) and `GET`/`PUT`/`DELETE` with ETags and `If-Match`/`If-None-Match`. `MKCALENDAR`, `MOVE` and `COPY` are refused, and `PROPPATCH` refuses each property (names and colours are set in Homa). Events are written with the export serializer (series plus `RECURRENCE-ID` overrides and alarms, `TZID`s without `VTIMEZONE` blocks); a PUT is parsed with the import code and goes through the event service, so reminders, routine-session rules and poll rules apply. With **Also sync my tasks** (`users.dav_tasks`) a `tasks` collection serves VTODOs through the tasks service.

`packages/dav` holds the protocol handlers over a small store interface; the server implements the store with the events and tasks services, and `apps/server/src/dav/dav.test.ts` runs Homa's own CalDAV client from `packages/sync` against it. Every object has one row in a change log (`dav_changes` per calendar, `dav_task_changes` per person), bumped to a new sequence number by Postgres triggers on events, overrides, event reminders, tasks and task tags, so every write path logs inside its own transaction. A collection's ctag and sync-token are its highest number, and an object's ETag is its own. The triggers take a per-collection advisory lock (`pg_advisory_xact_lock`) before taking a number, and CalDAV writes take the same lock first, so writes to one collection commit in number order and a sync-token never runs ahead of a change that commits later with a lower number. The lock also makes a CalDAV PUT's precondition check and name lookup atomic, so two `If-None-Match: *` PUTs for one new object get one 201 and one 412. The cost is that writes to one calendar (or one person's tasks) wait for each other until commit, including a long sync import.

### Search

Design: [phase-9-platform.md](../design/phase-9-platform.md#9a-search). Migration `0031_search` adds a generated `search` `tsvector` column (the `simple` configuration, so Persian is never stemmed away; title weighted A) on `events`, `tasks` and `routines`, with GIN indexes, and trigram (`pg_trgm`) indexes on their titles. The columns are hand-written SQL kept out of the Drizzle schema, so ordinary selects don't carry them; `packages/db/src/repo/search.ts` reads them by name. `GET /api/search?q=&types=&limit=` turns each word of the query into a quoted prefix term (`'dent':*`), parsed by Postgres from a bound parameter, and adds trigram word similarity on titles for typos; results are ranked by `ts_rank` plus similarity and merged across types. Your own events, tasks and routines match on every field; calendars shared with you at `read` or higher match on title only, and free/busy ones not at all. The command palette queries it as you type (from two characters, debounced) and `/search` lists more with type filters.

### API keys

Design: [phase-9-platform.md](../design/phase-9-platform.md#9b-api-keys-rest-docs-mcp). Keys come from Better Auth's `@better-auth/api-key` plugin: hashed, with a name, an optional expiry, a per-key rate limit (300 a minute) and "last used", in its `apikeys` table (migration `0032_api_keys`). Homa keeps the scopes in the key's permissions as `{"homa": [...]}`: `read` may `GET` and `HEAD` (and `POST /api/availability` and `/api/plan/preview`, which only read), `write` every method, and `dav` only `/dav`. The plugin's own endpoints are off; `/api/api-keys` makes, lists and revokes keys with a session only. A middleware on `/api/*`, before the auth handler, reads `Authorization: Bearer`, and a good key stands in for the session (`requireUser` takes its user); a key outside its scopes or on `/api/auth`, `/api/admin` or `/api/api-keys` gets 403, and an unknown, revoked or expired key or a banned person's key 401. No header leaves session auth as it was. The OpenAPI document (`/api/openapi.json`) names the `bearerAuth` scheme, and `/api/docs` serves Scalar; both are public.

### MCP

`/mcp`, outside `/api`, serves Streamable HTTP with `@modelcontextprotocol/sdk`: stateless, a new server and transport per request, JSON replies. It takes a `read` or `write` key (401 without one, 403 for a `dav` key). Each tool (events, free time, tasks, routines, planning preview and confirm, search) calls the REST API in-process with the caller's key, so validation, access and scopes are the REST ones; a write tool answers a read key with a tool error. `docs/guides/api-and-mcp.md` covers connecting Claude Code and Claude Desktop.

### Booking

Design: [phase-9-platform.md](../design/phase-9-platform.md#9c-booking-pages). Migration `0033_booking` adds `users.username` (unique, backfilled from the name or email), `booking_types` (hours, buffers, notice, days ahead, the target calendar, its zone, `requires_approval`, `enabled`) and `bookings` (guest name, email, zone and language, start and end, status `pending`, `confirmed`, `declined`, `cancelled` or `expired`, the cancel token's hash, `event_id`). Free starts come only from `bookableSlots` in `@homa/core/booking`, fed by the availability engine: a step of min(length, 30) minutes from the hours' start in the type's zone, after now plus the notice, inside the days ahead, with the buffers around busy time, and DST resolved per day. The public routes (`/api/public/booking/{username}/{slug}`, its `slots` and `book`) need no sign-in, return free starts only (never busy times), and are rate-limited per IP and per type. Booking re-checks the slot in a transaction under a per-owner advisory lock (409 if taken, 400 off the grid), then makes the event in the target calendar through the event service; with approval on it stays `pending` with no event and counts as a tentative hold (busy for everyone, drawn dashed, opening Booking) until Approve makes the event, Decline frees it, or `bookings.expire` lapses it after 48 hours. Emails go after the commit with an `.ics`; a failed email is logged and never fails the request. The guest's cancel link and the owner's one-tap Approve and Decline links (`/b/cancel|approve|decline/{token}`) are signed, mounted outside `/api`, and confirm with a POST. The public page is the SPA route `/b/{username}/{slug}`, in the guest's browser language.

## Phase 1 spike results (2026-11-19)

The tests live in `packages/core/src/spikes/` and keep running in CI, so a library upgrade that breaks one of these cases fails the build.

**Recurrence.** Test case: a weekly Monday 09:00 meeting in `Europe/London` from 16 March 2026, across the clock change on 29 March, with one occurrence cancelled (`EXDATE`) and one moved to 10:00 (`RECURRENCE-ID`).

| Library | Result |
| --- | --- |
| `ical.js` 2.2 | Correct when the feed includes its `VTIMEZONE`: the cancelled week is skipped, the moved one is at 10:00 BST, and later weeks stay at 09:00 local (08:00 UTC). **Without** a `VTIMEZONE` it treats the `TZID` as floating time and gets the clock change wrong |
| `rrule` 2.8 | Only correct when the process runs in UTC: under `TZ=Europe/London` every occurrence after the change is an hour off, under `America/New_York` four or five hours. It also only sees the `RRULE`, not the `EXDATE` or moved occurrence in other components |
| `Temporal` | Native in Bun 1.4. `ZonedDateTime` keeps 09:00 local across the change. Browsers still need the polyfill |

Decisions:

- `ical.js` parses, expands and serializes. `rrule` is not used.
- Before expanding, Homa registers a timezone for every `TZID` the feed uses but doesn't define, built from the IANA database through `Temporal`/`Intl`. Many feeds (and some CalDAV servers) omit `VTIMEZONE`, so this is required, not optional.
- The server image sets `TZ=UTC`, and nothing depends on the host's local zone.
- Golden tests from real exported calendars (Google, Outlook, iCloud, Fastmail) are added in phase 2 alongside the expansion cache.

**XML for the CalDAV server.** Clients send the same `PROPFIND` with different prefixes, or with a default namespace.

| Library | Result |
| --- | --- |
| `@xmldom/xmldom` 0.9 | Resolves namespaces: both forms give `{DAV:}displayname` and `{urn:ietf:params:xml:ns:caldav}calendar-home-set`. Builds and escapes `multistatus` responses |
| `fast-xml-parser` 5 | Either keeps the client's prefixes as part of the names, or strips them and loses the namespace. Not suitable for DAV |

Decision: `@xmldom/xmldom` for `packages/dav`.

## Self-hosting

- `docker compose up` with `homa` (api + worker) and `postgres`. Configuration through environment variables only.
- Data lives in Postgres; backup is a `pg_dump`. A JSON export lives in the app.
- Optional: SMTP, OIDC, Google and Microsoft OAuth client ids, VAPID keys for web push (generated on first start if unset).

## Risks

| Risk | Mitigation |
| --- | --- |
| Bun compatibility with XML/DAV and crypto libraries | Phase 1 spike passed for `ical.js`, `@xmldom/xmldom` and native `Temporal`; Better Auth and pg-boss already run on Bun. Fall back to Node for the server image only if a later library fails |
| Recurrence edge cases (time zones, DST, overrides) | Golden tests from real exported calendars; property tests for expansion |
| Google sensitive-scope verification for the hosted instance | Self-hosters bring their own OAuth client; start Google review early for the hosted one |
| Two-way sync conflicts and data loss | Outbox with ETags, remote-wins plus notice, never delete remote data without a matching remote state |
| Scope size | v1 hero is the calendar and sync; phases below gate the rest |
