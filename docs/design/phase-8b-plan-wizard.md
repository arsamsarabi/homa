# Phase 8b: the planning wizard

Status: built, 2026-12-03. Builds on 5b time blocks ([phase-5-tasks.md](./phase-5-tasks.md)), 6c availability ([phase-6-sharing.md](./phase-6-sharing.md)) and 8a routines ([phase-8a-routines.md](./phase-8a-routines.md)).

**Plan my day / week / month** takes the tasks you haven't scheduled and proposes when to do them, in your free time and before they're due. You adjust the proposal on a preview calendar, then confirm. Each confirmed slot becomes the task's 5b time block.

## Decisions

Arsam chose 1, 2 and 9 on 2026-12-02. The rest are calls made without him; any can be overturned.

1. **The wizard plans tasks.** Routine sessions are already placed by 8a, so the wizard treats them as busy time. In the preview you can still drag a session as you would any event; that edits it there and then.
2. **Tasks get a saved estimate.** An optional **Estimate** field on tasks, from 15 minutes to 4 hours. You can set it in the task drawer or in the wizard, and the wizard saves it back to the task. Tasks without one are planned at 30 minutes.
3. **One block per task**, as in 5b. A task longer than 4 hours should be split into subtasks. The wizard doesn't split tasks.
4. **Day, week and month only.** "Year" from the product definition is dropped: planning tasks a year ahead isn't useful. The range starts today, or tomorrow if the planning hours are already over.
5. **Planning hours.** Blocks go between a start and an end time on chosen days. The default is 09:00–18:00, Monday to Friday. They're set in the wizard and remembered in your settings.
6. **Nothing is written until you confirm.** The proposal lives in the browser. Confirming creates all the blocks in one request, and it all succeeds or none of it does. If something changed in the meantime, for example a new event that clashes, the server refuses and the wizard asks you to re-check. The request is idempotent, so a retry can't double-book.
7. **Already-blocked tasks are left out** by default. A **Re-plan blocked tasks** switch moves their blocks too.
8. **No AI.** Placing is a deterministic, unit-tested function in core, like 8a's `placeRuns`.

9. **Suggestions for undated tasks, with an on/off switch.** After placing the ticked tasks, if a day in the range still has at least an hour free in the planning hours, the preview offers: "You have 3 hours free on Thursday. Fit some of these in?" It lists up to 5 unticked undated tasks that fit, highest priority first, each with **Add**. Settings → General has **Suggest tasks without a due date when planning**, on by default.

## Which tasks

- The list holds open tasks with no block. They're sorted by:
  1. overdue first;
  2. then by due date;
  3. then by priority, highest first;
  4. then undated tasks, by project order.
- Some tasks are ticked to start with:
  - Overdue tasks, and tasks due within the range, are ticked.
  - Undated tasks start unticked.
- You can filter by project or tag.
- A repeating task is planned for its next occurrence only (5b blocks one occurrence).
- At most 50 tasks per plan.

## Placing (core)

`planTasks({ tasks, busy, hours, range, tz, now })` lives in `@homa/core/plan` and returns `{ taskId, start, end }[]` plus `unplaced: { taskId, reason }[]`. `freeByDay(busy, blocks, hours, range, tz)` returns each day's free minutes inside the planning hours, which drives the suggestions.

- Tasks are taken in the list order above, each placed in the earliest free stretch inside the planning hours that fits its estimate, before its due time (or due date end).
- A 10-minute gap is left between blocks where there's room.
- A task that doesn't fit before its due is placed after the due if there's room in the range, and flagged **late**. Otherwise it is **unplaced**, with the reason "No free time before it's due" or "No free time in this range".
- Busy times come from the 6c availability service for you, the same as 8a: all your calendars, routine sessions and poll holds.
- The function is pure and unit-tested: order, due dates, gaps, DST, a range that starts mid-day, and tasks that don't fit.

## The wizard (web)

The wizard opens from a **Plan** button on the Tasks page and the calendar toolbar, and from the command palette.

1. **Range:**
   - Today, This week, This month, or custom dates.
   - The planning hours (from–to and days), with **Remember** ticked by default.
   - The Re-plan blocked tasks switch.
2. **Tasks:**
   - The list, with checkboxes and an estimate picker per row (the amount picker, 15 min to 4 h). A changed estimate is saved to the task on confirm.
   - The due date and project are shown on each row.
   - "{n} tasks, {h} hours" against "{free} hours free in this range", so you can see whether it will fit.
3. **Preview:**
   - A week view (a day view for Today; one week at a time for a month) showing your events and sessions as they are, and the proposed blocks on top: dashed, in the task colour, labelled with the task.
   - Drag a proposed block to move it, or resize it to change its length (which also changes the estimate).
   - Unplaced and late tasks are listed beside the view, each with **Place manually** (click a free time) or **Drop from plan**.
   - Keyboard: each proposed block has Move earlier and Move later buttons (by 15 minutes), plus a time field, so nothing needs a drag.
   - With suggestions on, a "Fit some of these in?" card per day with an hour or more free (decision 9). **Add** places that task in that day's earliest free stretch. The card hides when nothing fits, and its **Not now** dismisses it for this plan.
4. **Confirm:** a summary ("Block 12 tasks, 9 h 30 min, Mon to Fri"), the calendar the blocks go to (default: the last one used for task blocks), then **Add to calendar**. After it succeeds, it goes to the calendar on the range's first day.

## API

- **`POST /api/plan/preview`** takes `{ range, hours, taskIds?, replanBlocked }` and returns `{ tasks, busy, proposal, unplaced, freeMinutes }`.
  - The server builds busy times and runs `planTasks`, so the web and the server agree.
  - The preview is re-planned in the browser when estimates were changed in the Tasks step; it is the same core function.
- **`POST /api/plan/confirm`** takes `{ calendarId, blocks: [{taskId, start, end}], estimates: {taskId: minutes}, idempotencyKey }`.
  - It runs in one transaction. Each block uses the 5b block path (make, or move with Re-plan).
  - Blocks go only in your own calendars (400 "Pick one of your own calendars"), and start no earlier than 5 minutes ago and end within 32 days (400).
  - The same key with a different body answers 422 "This plan changed; try again".
  - It checks each block against busy times again, and answers 409 with the clashing tasks if anything now overlaps.
  - It returns the created blocks.
- **`PATCH /api/tasks/{id}`** accepts `estimateMinutes` (15–240 or null).
- **`PATCH /api/settings`** accepts `planningHours: { from, to, days }` and `planSuggestUndated: boolean`.
- **The preview** also returns `suggestions: { day, freeMinutes, taskIds }[]` when `planSuggestUndated` is on.

## Data

- **Migration `0030_plan`:**
  - `tasks.estimate_minutes`: a nullable smallint, with a check of 15–240.
  - `users.planning_hours`: jsonb, nullable; the default applies when it's null.
  - `users.plan_suggest_undated`: boolean, not null, default true.
  - `plan_confirmations (user_id, key, result, body_hash, created_at)`: for idempotency, purged after a day.

## Tests

- **Core:** `planTasks`, as listed above.
- **Server, with a DB:**
  - Preview leaves out blocked tasks unless you choose to re-plan them.
  - Confirm is all-or-nothing, and answers 409 on a clash.
  - A retry with the same key is idempotent.
  - Estimates are saved.
  - Another user's tasks give 404.
- **Web:**
  - Each wizard step.
  - The estimate picker.
  - Preview block move, resize and the keyboard buttons.
  - The unplaced list.
  - The confirm flow, including the 409 re-check.
  - The task drawer estimate field.
- **E2e (`@smoke`):** make 2 tasks due tomorrow, run Plan, then This week. Both appear in the preview. Add them to the calendar, and both tasks show "Blocked …".

## Delivery

One PR on `feat/plan-wizard`, containing migration `0030_plan`, a CHANGELOG entry and `docs/qa/phase-8b-plan-wizard.md`.

## Open questions

None.

## Deviations

- The preview has no drag or resize. You move a task with the keyboard list (15 minutes earlier or later, a day and time, place manually, drop) and change its length with the estimate.
- The preview is re-planned in the browser when estimates were changed in the Tasks step, so the other proposed times can shift.
- Blocks live only in your own calendars, as routine sessions do: the confirm step offers your own calendars only, and Re-plan leaves out a task whose block is in someone else's calendar (confirm refuses to move it).
- **Remember these hours** saves the hours only when they differ from the saved ones.
- "This month" is the Gregorian calendar month.
- The Tasks step has no project or tag filter.
- Known gap: tasks blocked on a shared calendar don't count as busy time when planning.
