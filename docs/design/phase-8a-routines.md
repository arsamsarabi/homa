# Phase 8a: routines

Status: built, 2026-12-02. Phase 8 is split into 8a, routines (this doc), and 8b, the Plan my day / week / month / year wizard, which builds on 8a and the 6c availability engine.

A **routine** is a habit-like activity, such as "Gym, 3 times a week, 1 hour, mornings". It is its own thing, separate from events (product definition, principle 3). Homa places its runs in your free time as linked events that you can move or skip. You tick each run done, and Homa tracks planned against done, with streaks.

**Words.** One time you do a routine (one gym visit) is a **run** in this doc and the code, and a **session** everywhere users see it: "Gym: 2 of 3 sessions this week".

## Decisions

Arsam chose 1 to 3 on 2026-12-02. The rest are calls made without him; any can be overturned.

1. **8a is routines; 8b is the wizard.** These are two specs and two PRs.
2. **Auto-place, then you adjust.** Homa places each week's runs in free time that fits the routine's days and time of day. Each run is a linked event you can drag, resize, delete or skip. 8b adds bulk planning and tasks on top.
3. **Tick a run, with a nudge if you don't.** A run is **Done**, **Skipped** or open. When an open run ends, a reminder on your usual channels asks "Did you do Gym?", with Done and Skip. A run still open a day after it ends counts as **missed**. Streaks count consecutive weeks in which you met the target.
4. **Runs are ordinary events in a calendar you choose.** The routine has a calendar, defaulting to your default calendar.
   - If that calendar syncs to Google, iCloud or Outlook, runs show there as plain busy events. This is the product definition's "if the user chooses".
   - The routine itself never leaves Homa.
   - Runs have `source = 'routine'` and a `routine_id`, so they count as busy everywhere through the normal event path: free/busy, polls and suggestions.
5. **Placing horizon: the current week and the next.**
   - A daily job and every routine edit fill those two weeks up to the target.
   - Runs already placed are never moved by Homa, even if you add events that clash with them later. You moved them, or you can. A deleted run is replaced only when you ask (see Placing runs).
   - If there isn't room, Homa places fewer runs and the routine shows "Couldn't fit 1 run this week".
6. **Participants are notes in 8a.** A routine can list people (from the directory) as metadata, and their names show on the routine. Inviting them, or checking their free time, waits for 8b. Shared placing needs the planning engine.
7. **Weeks start on your week-start setting**, and "this week" is in your time zone.

## The routine

| Field | Meaning |
|---|---|
| `title`, `color`, `notes` | What it is |
| `duration_minutes` | Length of one run, 5 min to 12 h |
| `per_week` | Target count, 1 to 14 |
| `days` | Allowed weekdays, as a bitmask (bit 0 = Sunday, as for 7c polls). Default: every day |
| `time_of_day` | `any`, `morning` (06:00–12:00), `afternoon` (12:00–17:00), `evening` (17:00–22:00) or `custom` (with `window_from` and `window_to` in minutes) |
| `calendar_id` | Where runs go |
| `reminder_minutes` | An optional reminder before each run. It uses the event reminder model, so runs get it as events do |
| `participants` | A list of user ids, as notes only |
| `paused_at`, `archived_at` | Paused routines place nothing. Archived ones are hidden but keep their history |

## Placing runs

- A pure function in `@homa/core/routines`, `placeRuns(routine, busy, existingRuns, weekStart, tz, now)`, returns the new run slots. It is unit-tested.
  - It spreads runs across the allowed days, at most one a day unless `per_week` is more than the allowed days.
  - It picks the earliest free stretch inside the time-of-day window that fits the duration, plus a 15-minute buffer on each side where there is room.
  - It never places a run in the past.
- **Busy** comes from the 6c availability service for the user. That covers all their calendars, hidden ones too, and other routines' runs.
- **The job.** The existing jobs worker runs `placeRoutines` daily for each user, around 03:00 in their zone. It also runs on routine create and edit, and on unpause. A placement is idempotent: it only adds runs up to the week's target, counting placed, done and skipped runs.
- **Editing a routine:**
  - Changing its duration, days or time of day leaves future open runs alone. A **Re-place upcoming runs** button deletes the open future runs and places them again.
  - Changing `per_week` adds runs up to the new target. It never deletes any.
  - Changing the calendar moves future open runs to the new calendar.
- **Deleting a run in Homa asks** "Find another time this week?" with **Find another time** and **Just skip it** (Arsam, 2026-12-02). Find another time deletes the run and places a new one this week if there is room (saying so if not); Just skip it deletes the event and marks the run Skipped. Deleting the event elsewhere (in a synced calendar app) can't ask, so it counts as Skipped.

## Runs and done

- **New table `routine_runs`:**
  - Columns: `id`, `routine_id` (cascade), `event_id` (unique, set null on delete), `starts_at`, `ends_at`, `status` (`open`, `done`, `skipped`), `checked_at`.
  - The status lives on the run, not the event, so it survives event edits. Moving the event updates `starts_at` and `ends_at` through the event write path.
- **Missed** is derived, not stored: open, and the run ended more than 24 hours ago.
- **Nudge.**
  - When a run's event ends and the run is still open, the reminders worker sends "Did you do {title}?" on the user's default channels, with **Done** and **Skip** links. These are signed one-tap links, as the 7b guest links are.
  - In the app, the run's event card has **Done** and **Skip** buttons.
  - One nudge per run. Turn nudges off per routine with a "Ask me after each run" switch, on by default.
- **Streaks and stats** (pure functions in core, unit-tested):
  - **Current streak:** consecutive full weeks with done ≥ target. The current week counts once it reaches the target.
  - **Best streak.**
  - **This week:** for example "2 of 3".
  - **Done rate over the last 12 weeks**, with a small per-week bar chart.

## Web

- **A Routines page** in the main navigation, beside Tasks:
  - It lists routines with this week's progress, the current streak and the next run. Paused and archived routines have their own filters.
  - **New routine** opens a drawer with the fields above. Reuse the amount picker for duration, and the 7c start-day chips for days.
- **The routine page:**
  - Its stats and the 12-week chart.
  - Upcoming and past runs, each with Done, Skip or Missed.
  - Edit, Pause, Archive, and **Re-place upcoming runs**.
- **Calendar views:**
  - Run events show the routine's colour with a small routine icon, and a ✓ when done.
  - The event card shows the routine name, links to it, and has Done and Skip.
  - Dragging a run moves it as any event.
- **Accessibility and styling:** as 7f. Status is never shown by colour alone: there's a ✓ or text, and the chart has numbers.

## API

- `GET /api/routines`, `POST /api/routines`, `GET /api/routines/{id}`, `PATCH /api/routines/{id}` and `DELETE /api/routines/{id}`.
  - DELETE removes the routine, its runs and its open future run events. Past events stay as plain events.
- `POST /api/routines/{id}/replace` re-places upcoming runs.
- `GET /api/routines/{id}/runs?from&to`.
- `PATCH /api/routine-runs/{id}` takes `{status}`.
- `DELETE /api/routine-runs/{id}?refill=true|false` deletes the run's event. With `refill=true`, it also deletes the run and places a replacement this week, and returns `{placed: boolean}`. Otherwise the run is kept as Skipped.
- `GET /r/{token}/{done|skip}` is the one-tap link from a nudge.
- Events gain `routineRun: {id, routineId, status} | null` in occurrence responses, for the owner only.
  - At `read` level, others see a plain event.
  - At `freebusy`, nothing changes.

## Data

- **Migration `0029_routines`:**
  - New tables `routines` and `routine_runs`.
  - `events` gets `routine_id` (set null).
  - `source = 'routine'` is already in the architecture's list.

## Tests

- **Core:**
  - `placeRuns`: days, time of day, buffers, too little room, past times, a target above the allowed days, and a DST week.
  - Streaks across week boundaries, with the week start setting.
- **Server, with a DB:**
  - Create places runs.
  - Placing is idempotent.
  - Pause and unpause.
  - Re-place.
  - Deleting a run's event counts as skipped.
  - Nudges send once, and the one-tap links work, expire and can't be replayed.
  - Another user can't see routine data.
- **Web:** the routines list and the drawer; the routine page stats; event card Done and Skip.
- **E2e (`@smoke`):** create "Gym, 2 a week, 1 h, mornings" and see 2 runs this week (or next) in the calendar. Mark one done, and the routine shows 1 of 2.

## Deviations from the spec

Where the built UI differs from the text above:

- **No event colours.** Sessions use their calendar's colour.
- **The nudge text is in the instance language**, not each person's.
- **A GET on a one-tap link shows a self-submitting page**; the POST does the work, so link scanners can't act on it.
- **Done and Skip toggle.** Pressing the status a session already has reopens it.
- **The "event card" is the editor panel**, where a session shows "Session of {routine}" with **Done** and **Skip**.
- **Routines live in your own calendars only.** A calendar shared with you at edit is refused ("Pick one of your own calendars"), and the drawer offers only yours: sessions are your own time, and moving events between owners' calendars isn't allowed.
- **A session can't repeat.** An event with a routine is one slot: a repeat rule on it is a 400 ("A session can't repeat"), and the editor has no **Repeat** for it.
- **Archive removes the upcoming open sessions** and their events; unarchive places them again. Pause still only stops placing.
- **Deleting a session that has ended doesn't ask.** It can't be replaced (`refill=true` is a 400); without refill a done one stays done and an open one counts as skipped.
- **The week start without a setting** is the instance language's (Saturday for Farsi, else Monday), as the web app shows it until someone picks another language in their browser.

## Delivery

One PR on `feat/routines`, containing migration `0029_routines`, a CHANGELOG entry and `docs/qa/phase-8a-routines.md`.

## Open questions

None. Arsam settled both on 2026-12-02: deleting asks whether to find another time, and sessions on synced calendars keep their title.
