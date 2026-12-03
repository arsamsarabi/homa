# Planning wizard (8b) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Plan my day / week / month for tasks, with saved estimates, a preview, an all-or-nothing confirm, and suggestions for undated tasks behind a settings switch. Spec: `docs/design/phase-8b-plan-wizard.md`.

**Architecture:**
- **Core** (`@homa/core/plan`) holds `planTasks` and `freeByDay`, which are pure.
- **Migration `0030_plan`** adds:
  - `tasks.estimate_minutes`;
  - `users.planning_hours` (jsonb) and `users.plan_suggest_undated`;
  - the `plan_confirmations` table.
- **Server module `apps/server/src/plan/`** has two endpoints:
  - preview, which builds busy time from 6c availability and runs `planTasks`;
  - confirm, which creates 5b blocks in one transaction, checks for clashes, and is idempotent.
- **Web** gets:
  - a `PlanWizard` with Range, Tasks, Preview and Confirm steps;
  - an estimate field in the task drawer;
  - a settings switch.

**Tech Stack:** Bun, Hono with zod-openapi, Drizzle/Postgres, React 19, Mantine 9, react-query, i18next en/fa, Playwright.

**Conventions:**
- Playbooks: `apps/server/AGENTS.md` and `apps/web/AGENTS.md`.
- Skills, under `.claude/skills/`:
  - homa-core-subpath-imports
  - homa-drizzle-migration-snapshot
  - homa-server-db-tests
  - homa-persisted-field-wiring
  - homa-amount-picker
  - homa-routine-placement
  - homa-user-timezone-scheduling
  - homa-user-facing-terms
  - homa-web-testing-library-queries
  - homa-web-component-test-isolation
  - homa-web-biome-a11y-lint
  - homa-route-search-params
  - homa-e2e-overlay-flake
  - homa-qa-guide
  - homa-pr-changelog-entry
- Global skills: persian-ui-copy-register, user-facing-copy, a11y-visual-state-marks-and-focus, zod-partial-update-defaults.
- **Server tests:** run from `apps/server` with `TEST_DATABASE_URL=postgres://homa:homa@127.0.0.1:55434/postgres bun test`.
- **API client:** after any API change, run `bun run openapi`.
- **Workflow:**
  - Use TDD.
  - Never use `--no-verify`.
  - Stage explicit paths.
  - Run `graphify update .` after each commit.
  - Commit trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Migrations:** the dev DB applies migrations when the app restarts. Don't restart it. Until the PR merges, change 0030 by regenerating it.

### Task 1: Core — planTasks and freeByDay
- **Files:** `packages/core/src/plan/` and the `./plan` subpath export.
- **`planTasks`:**
  - It follows the spec's "Placing (core)" section, with order, due dates, late and unplaced handling, a 10-minute gap and planning hours.
  - Its inputs are tasks (`{id, estimateMinutes, due: Date|null (end of due date if no time), priority, order}`), busy intervals, `hours {from,to,days}`, `range {from, to}` as PlainDates, `tz` and `now`.
  - It starts from now rounded up to 15 minutes when the range includes today.
  - Order is overdue first, then by due date, then priority (highest first), then the given order.
- **`freeByDay(busy, blocks, hours, range, tz, now)`** returns `{day, freeMinutes, longestStretch}[]`.
- **`suggestUndated(...)`** is a helper that picks up to 5 undated tasks that fit a day's longest free stretch, highest priority first.
- **Tests** cover DST, ranges that start mid-day, a full range, gaps, late placement and unplaced tasks.
- **Commit:** "Plan: placing tasks in core".

### Task 2: Data, settings and task estimate
- **Migration 0030** holds the four schema changes. Read the SQL end to end.
- **Task estimate:**
  - `PATCH /api/tasks/{id}` accepts `estimateMinutes`, either 15–240 or null.
  - Task responses include it.
- **Settings:**
  - `PATCH /api/settings` accepts `planningHours {from,to,days}` (with validation) and `planSuggestUndated`.
  - Settings responses include both, with the default hours shown when the stored value is null.
- **Tests** cover all of the above, against the DB.
- Then run openapi.
- **Commit:** "Plan: task estimates and planning settings".

### Task 3: Plan API
- **`POST /api/plan/preview`** returns `{tasks, busy, proposal, unplaced, freeMinutes, suggestions}`, as in the spec.
  - Candidates are open tasks without a block. With `replanBlocked`, blocked tasks are included too.
  - Repeating tasks count for their next occurrence only.
  - It takes at most 50 task ids.
  - Busy time comes from availability for the user, using the same helper 8a placing uses. Blocked tasks being re-planned have their own block removed from busy time.
- **`POST /api/plan/confirm`:**
  - It runs in one transaction, re-checks clashes against fresh busy time (excluding the moved tasks' own blocks), and answers 409 with `{clashes: taskId[]}` when something now overlaps.
  - It creates or moves blocks through the 5b block service, sending an executor.
  - It saves estimates.
  - It is idempotent on `(user, key)`: a repeat returns the first result.
  - The calendar must be writable, as for 5b.
- **Purging:** old `plan_confirmations` rows are removed by an existing daily job, or a new small one.
- **Tests** cover ownership 404s, all-or-nothing behaviour, the 409, idempotency, re-planning and estimates saved.
- Then run openapi.
- **Commit:** "Plan: preview and confirm API".

### Task 4: Web — estimate and settings
- **Task drawer:** an Estimate field using the amount picker (15 min to 4 h) that can be cleared. Task rows show the estimate when it's set.
- **Settings → General:**
  - A Planning section with planning hours (from, to and day chips).
  - The switch **Suggest tasks without a due date when planning**.
- en + fa.
- **Commit:** "Plan: estimates in the task drawer and planning settings".

### Task 5: Web — the wizard
- **Opening it:**
  - a **Plan** button on the Tasks page and in the calendar toolbar;
  - a command palette entry, if the palette exists.
- **Shell:** a full-screen modal (a drawer on phones) with a Mantine Stepper for Range, Tasks, Preview and Confirm.
- **Steps:** as in the spec, including:
  - Remember hours (saved on confirm);
  - the fit summary;
  - the preview week view with proposed blocks (dashed, labelled), drag and resize if the calendar's grid supports it, plus Move earlier and later buttons and a time field;
  - the unplaced and late list, with Place manually and Drop;
  - suggestion cards (only when the setting is on), with Add and Not now;
  - Confirm, with the calendar select and Add to calendar, which handles a 409 by marking clashing tasks and returning to the preview.
- **Reuse:** the existing week grid (`TimeGrid`/`DayColumn`) in a read-only mode with an overlay for proposals, if feasible. Otherwise build a simpler preview grid and say why.
- **Accessibility, as in 7f:** keyboard-only path, focus management between steps, never colour alone, 44 px targets, RTL.
- en + fa.
- **Commit:** "Plan: the planning wizard".

### Task 6: E2e, docs and QA
- **E2e:** `e2e/plan.spec.ts`, tagged `@smoke`.
  - Sign up, then make 2 tasks due tomorrow.
  - Open Plan and choose This week. Set the hours to 00:00–24:00 and every day, so the test doesn't depend on CI's clock.
  - Check both tasks show in the preview, then press Add to calendar.
  - Both tasks should show "Blocked …".
  - Don't run it locally.
- **CHANGELOG:** describe the change and mention migration 0030.
- **QA guide:** `docs/qa/phase-8b-plan-wizard.md`.
- **Status:** mark the spec built, and 8b built in `implementation-plan.md`.
- **Architecture doc:** add a short planning section.
- Run every suite.
- **Commit:** "Plan: e2e, docs and QA".
