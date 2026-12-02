# Following availability (7g) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Per-person sharing levels, following a person as one layer in Homa, and a private per-person ICS feed. Spec: `docs/design/phase-7g-follow-availability.md`.

**Architecture:**
- **Database.** Two new tables in migration `0028_follows`: `person_grants` and `follows`.
- **Access.** The per-person level becomes step 3 of the one resolver, `accessibleCalendars`. Every read path inherits it.
- **Following and feeds.** These live in a new server module, `apps/server/src/follows/`. The feed reuses the occurrence reader and `writeIcsEvents`.
- **Web.** Settings → Sharing gets two new sections, People levels and Who follows you. The calendar sidebar gets a People section, and there are Follow buttons and a feed-link dialog.

**Tech Stack:** Bun, Hono with zod-openapi, Drizzle/Postgres, React 19, Mantine 9, react-query, i18next en/fa, Playwright.

**Conventions (read first):**
- Playbooks: `apps/server/AGENTS.md` and `apps/web/AGENTS.md`.
- Skills, all in `.claude/skills/`:
  - `homa-sharing-access-resolution`
  - `homa-drizzle-migration-snapshot`
  - `homa-server-db-tests`
  - `homa-web-testing-library-queries`
  - `homa-web-component-test-isolation`
  - `homa-web-biome-a11y-lint`
  - `homa-e2e-overlay-flake`
  - `homa-qa-guide`
  - `homa-pr-changelog-entry`
- Global skills: `revocable-signed-links`, `client-ip-behind-proxy`, `persian-ui-copy-register`, `user-facing-copy`.
- Server tests: from `apps/server`, run `TEST_DATABASE_URL=postgres://homa:homa@127.0.0.1:55434/postgres bun test`.
- After any API change, run `bun run openapi` from the repo root to regenerate `packages/api-client`.
- Use TDD. Never use `--no-verify`. Stage explicit paths. Run `graphify update .` after each commit.
- Commit trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

---

### Task 1: Per-person levels in the resolver

**Files:**
- `packages/db/src/schema` (add `person_grants`) and the generated migration `0028_follows`. Read the SQL and trim it.
- `apps/server/src/calendar/` (`accessibleCalendars`).
- A new `apps/server/src/people/person-grants` service and API.
- Tests.

- [ ] **Step 1: Failing DB tests.** Each case sets up a calendar and checks what the person can see.
  - A person level `read` beats a circle grant of `freebusy`.
  - A person level `none` hides the calendar even with a circle `read`.
  - A calendar grant of `freebusy` beats a person level of `read`.
  - The person level applies to a calendar created after it was set.
  - The level can't be `edit`: the API answers 400.
- [ ] **Step 2: Implement.**
  - Schema: `person_grants(owner_id, grantee_id, level, created_at)`, with the primary key on the pair, both ids cascading, and a check that `level` is `none`, `freebusy` or `read`.
  - Add step 3 to the single SQL query in `accessibleCalendars`.
  - API:
    - `GET /api/person-grants` returns `[{person:{id,name}, level}]`.
    - `PUT /api/person-grants/{personId}` takes `{level}`.
    - `DELETE /api/person-grants/{personId}`.
    - An unknown person, or yourself, gets a 400.
- [ ] **Step 3: Run the checks.** Server tests, tsc, biome, and `bun run openapi`.
- [ ] **Step 4: Commit.** Use the message "Per-person sharing levels". Include the migration.

### Task 2: Follows and followers

**Files:** a new `apps/server/src/follows/` (schema in packages/db, service, API, tests) and `GET /api/calendars`.

- [ ] **Step 1: Failing tests.**
  - **Following needs access.** `PUT /api/follows/{id}` succeeds when you can see at least one of their calendars at `freebusy`. Otherwise it's a 404, and the same 404 for a person who doesn't exist.
  - Following twice is idempotent.
  - **The lists.**
    - `GET /api/follows` returns `[{person:{id,name}, hasFeed, createdAt}]`.
    - `GET /api/followers` returns `[{person, level, createdAt}]`, where `level` is the person's effective level: the highest across your calendars.
  - **Ending a follow.**
    - `DELETE /api/followers/{id}` removes the follow.
    - Unfollowing works.
    - Deleting either account cascades.
  - **`GET /api/calendars`** shows `followed: true` on a shared calendar's owner when you follow that owner.
- [ ] **Step 2: Implement.**
  - Schema: `follows(follower_id, followee_id, feed_token_hash text unique null, created_at)`, with the primary key on the pair and both ids cascading.
  - This schema is in the same `0028` migration; regenerate it so 0028 holds both tables.
- [ ] **Step 3: Run the checks, then commit** with the message "Follow people and list followers".

### Task 3: The ICS feed

**Files:** `apps/server/src/follows/feed.ts`, the routes, `apps/server/src/http/app.ts` (mount `/feeds` outside the session middleware) and tests.

- [ ] **Step 1: Failing tests.**
  - **Making a link.** `POST /api/follows/{id}/feed` returns `{url}` with a 32-byte base64url token. It stores only a SHA-256 hash of the token. Making a new link stops the old one.
  - **Fetching.**
    - `GET /feeds/{token}.ics` returns `text/calendar` with `X-WR-CALNAME:{name} (Homa)` and `REFRESH-INTERVAL;VALUE=DURATION:PT1H`.
    - Events run from 30 days back to 180 days ahead.
    - At `freebusy`, the SUMMARY is "Busy" in the follower's language, with `CLASS:PRIVATE` and no location.
    - At `read`, events carry the title and location, never a DESCRIPTION.
    - All-day events are included.
  - **Live access.** Lowering the follower's level to `none` gives an empty calendar on the next fetch. A test can bypass the cache, or clear it on a write.
  - **Dead links get 404:** an unknown token, `DELETE /api/follows/{id}/feed`, unfollowing, and a follower being removed.
  - **Rate limit.** Too many fetches get a 429. Use the existing limiter pattern and `clientIp`.
  - **Caching.** Responses carry `Cache-Control: private, max-age=300`. An in-memory 5-minute cache per token hash is invalidated when a follow or grant changes. A simple approach is fine: a version counter bumped by any sharing write.
- [ ] **Step 2: Implement.**
  - Reuse the occurrence reader that `GET /api/occurrences` and the availability service use, so expansion matches the views.
  - Reuse `writeIcsEvents`, or `pollIcs` helpers, for the output.
  - Build the URL from `HOMA_URL`.
- [ ] **Step 3: Run the checks and openapi, then commit** with the message "Private ICS feed for a followed person".

### Task 4: Web — Settings → Sharing

**Files:** the existing Settings sharing page under `apps/web/src/pages/settings/` (find it), the services and hooks for the new endpoints, and the locales.

- [ ] **Step 1: Failing component tests.**
  - **People section.**
    - Add a person from the people directory, pick a level (None / Free/busy / Details) and save.
    - Change a level, and remove one.
  - **Who follows you.**
    - The list shows name, level and since when.
    - Remove asks for confirmation, then calls the API.
    - When nobody follows you, it shows an empty state.
  - **The per-calendar Share dialog.** When a person has a person level and the calendar has its own grant for them, the dialog notes that the calendar grant overrides it.
- [ ] **Step 2: Implement** with Mantine, following the existing sharing UI patterns. Persian copy uses the formal register.
- [ ] **Step 3: Run the checks, then commit** with the message "Settings: per-person levels and who follows you".

### Task 5: Web — following in the calendar

**Files:** the calendar sidebar (where shared calendars are listed), the People page or person card, the shared-calendar menu, a new `FeedLinkModal`, and the locales.

- [ ] **Step 1: Failing tests.**
  - **Follow and Unfollow.** Following comes from a person card and from a shared calendar's menu; Unfollow from the sidebar row.
  - **Sidebar People section.**
    - One row per person you follow, with their colour and a show/hide toggle.
    - Hiding a person hides all their calendars, using the existing per-calendar `hidden` prefs.
    - Their calendars are grouped under the row rather than listed loose.
  - **Feed link dialog.**
    - **Get feed link** makes a link, and the dialog shows it with Copy. Copy is guarded for non-secure contexts; see the `browser-secure-context-api-guards` skill.
    - **Make a new link** warns that the old one stops working.
    - **Turn off link.**
- [ ] **Step 2: Implement** in the house style, accessible: unique accessible names per row, focus handling, 44 px targets on touch.
- [ ] **Step 3: Run the checks, then commit** with the message "Follow people in the calendar, with feed links".

### Task 6: E2e, docs, CHANGELOG and QA

- [ ] **E2e: new `e2e/follow.spec.ts`, tagged `@smoke`.**
  - Bob signs up and shares free/busy (his preset, or a person level for Ada).
  - Ada follows Bob, and his row shows in the sidebar.
  - Ada gets a feed link, and `request.get(url)` returns 200 with `SUMMARY:Busy` after Bob adds an event.
  - Bob removes Ada as a follower. The link now returns 404.
  - Follow the existing multi-user e2e patterns (the poll guests and sharing specs) for creating two users. Don't run it locally.
- [ ] **CHANGELOG.** Read the file first, then add a paragraph under Unreleased. Mention migration 0028.
- [ ] **QA guide:** `docs/qa/phase-7g-follow-availability.md`, including subscribing in Apple Calendar or Google Calendar for real.
- [ ] **Self-hosting docs:** note that feed links use `HOMA_URL`, which must be reachable from the subscribing app.
- [ ] **Status updates.**
  - In the 7g spec, set the status to built.
  - Mark 7g built in `phase-7-polls.md` and `implementation-plan.md`.
  - Update the wishlist line in `implementation-plan.md`.
- [ ] **Run every suite**: core, server with the DB, web, tsc in each package, and biome.
- [ ] **Commit** with the message "Follow availability: e2e, docs and QA".
