# Phase 7c: trip and window polls

Status: designed, 2026-12-01. Builds on 7a ([phase-7-polls.md](./phase-7-polls.md)) and 7b ([phase-7b-poll-guests.md](./phase-7b-poll-guests.md)).

7a polls ask people to rank a few fixed times. 7c adds two kinds of poll where the organizer gives a stretch of time instead, and people paint when they're free:

- **Trip**: "any 4 nights between 1 and 31 August". People paint days.
- **Window**: "a 2-hour dinner sometime in March". People paint half-hours.

Homa then finds the trips or start times that work best and the organizer picks one, as in 7a.

## Decisions

Arsam chose 1 to 4 on 2026-12-01. The rest are calls made without him; any can be overturned.

1. **People paint, Homa finds.** Nobody ranks a list of candidates. Each person paints when they're free, and Homa works out every trip or start time that fits the rules and ranks them.
2. **Three levels: free, maybe, can't.** Maybe counts as half a person when ranking and never makes a candidate impossible. Unpainted means unknown, as unranked does in 7a.
3. **Windows are painted in half-hours, for a set length.** The organizer sets the length (for example 2 hours) and the daily hours; Homa finds the best start times.
4. **No holds for trips and windows.** Painted time is too broad to block out. Holds stay a slot-poll feature; finalizing still makes the event.
5. **A trip covers nights + 1 days.** A 4-night trip starting Friday covers Friday to Tuesday; a person must be free or maybe on every one of those days.
6. **"Must include a weekend" means the trip covers a Saturday night**, so it includes a Saturday and the Sunday after it.
7. **The calendar pre-fills busy time as can't** for members, as 7a pre-fills clashes. Trip days count as busy when more than 4 hours of busy time fall on them. All-day events don't count, as everywhere in Homa's free/busy. Guests start blank. Nothing is saved until **Save**.
8. **The organizer picks from Homa's list.** Poll events lock their time (7a decision 13), so there is no custom pick. Homa shows the top 10, with **Show more** up to 30.
9. **The mode is fixed once sent.** A draft can switch between times, trip and window; an open poll can't.
10. **Suggest times stays a slot-poll feature.**

## Data model

Migration `0027_poll_modes`:

```
polls
  mode                    -- 'slots' | 'trip' | 'window' (was 'slots' only)
  window_from, window_to  -- date, inclusive; null for slot polls
  min_nights, max_nights  -- int, trip only; 1..30, min <= max
  start_days              -- int bitmask of allowed start weekdays (bit 0 = Sunday); trip only; null = any
  weekend                 -- bool, default false: trip must cover a Saturday night
  day_from, day_to        -- int minutes after midnight, window only (default 420 and 1380: 07:00 to 23:00)
  final_start, final_end  -- timestamptz; set on finalize for every mode (slot polls copy their slot)
  check: slot polls have null window and trip fields; trip polls have window and nights; window polls have window and day bounds

poll_marks
  participant_id → poll_participants (cascade)
  at                      -- timestamptz: a day's midnight in the poll's zone (trip) or a half-hour start (window)
  level                   -- 'free' | 'maybe' | 'cannot'
  primary key (participant_id, at)
  -- a missing row means unknown
```

- `duration_minutes` stays required. Trip polls store 1440 there and ignore it; window polls use it.
- `final_slot_id` stays for slot polls. New code reads `final_start`/`final_end` for every mode; the migration fills them for already finalized slot polls.
- Marks outside the window, outside the daily hours, or not on a day or half-hour boundary are dropped when saved.

## Scoring

Pure functions in `@homa/core/polls`, with unit tests:

- `tripCandidates(window, rules, tz)`: every (start day, nights) with `min_nights <= nights <= max_nights`, a start weekday in `start_days`, the whole trip inside the window, and a Saturday night when `weekend` is on.
- `windowCandidates(window, dayFrom, dayTo, durationMinutes, tz)`: every half-hour start inside a day's bounds where the whole length fits before `day_to` on that day.
- `personOn(candidate, marks)`: can't if any covered day or half-hour is can't; free if all are free; maybe if all are free or maybe with at least one maybe; otherwise unknown.
- `rankCandidates(candidates, people, quorum)`:
  - **Eligible** when no required person can't, and free + maybe ≥ `quorum ?? people`.
  - **Order:** eligible first, then points (free 1, maybe 0.5), then fewer maybes, then the longer trip, then the earlier start.
  - Returns the top 30.

A trip window of 92 days with nights 1 to 30 gives at most about 2,800 candidates; a window poll of 31 days with 30-minute steps about 1,500. Each is checked against at most 100 people, so ranking stays in memory and fast.

## Lifecycle and API

The 7a lifecycle is unchanged. Differences:

| Route | Change |
| --- | --- |
| `POST /api/polls`, `PATCH` | `mode`, and per mode `window`, `trip { minNights, maxNights, startDays, weekend }` or `day { from, to }` plus `durationMinutes`. `slots` must be empty for trip and window polls. `mode` can change only in a draft. |
| `POST /api/polls/{id}/open` | Trip and window polls need a window and at least one other participant (not 2 slots) |
| `PUT /api/polls/{id}/marks` | New. `{ marks: { at, level }[] }` replaces the caller's marks while the poll is open; members only |
| `PUT /api/guest/polls/{token}/marks` | New. The same for guests |
| `GET /api/polls/{id}/prefill` | Adds `cells`: for trip and window polls, the days or half-hours busy in the caller's calendar (`cannot` stays slot ids) |
| `GET /api/polls/{id}` | Adds `marks` per participant, and `candidates` (top 30, ranked) instead of `results` for trip and window polls |
| `POST /api/polls/{id}/finalize` | `{ start, calendarId }` for trip and window polls; `start` must be one of the ranked candidates' starts (and, for trips, `nights`) |

- Finalizing a trip makes an all-day event from the start day to start + nights + 1 days (end exclusive), stored as UTC midnights like every all-day event; `final_start`/`final_end` hold the same. A window makes a timed event of the poll's length.
- Copies go to participants who were free or maybe for the whole pick. Guest emails and `.ics` follow 7b, with the same rule.
- Notifications are as in 7a. "{title} is set: {when}" shows a date range for trips.

## Web

- **Editor.** A segmented control at the top: **Times**, **Trip**, **Window** (draft only; disabled with a hint once sent).
  - **Trip:** the window (two date pickers), nights from and to, start days (seven toggle chips, all on by default) and a **Must include a weekend** switch.
  - **Window:** the window, the length (the existing amount picker), and daily hours from and to.
  - The slot list, mini week grid and Suggest times show for Times only.
- **Painting.** One `PaintGrid` component for both modes.
  - Trip: month grids, one cell per day.
  - Window: week-by-week hour grids with 30-minute cells, day columns and **◀ ▶** week buttons, as the 7a mini grid.
  - A level picker above the grid (**Free**, **Maybe**, **Can't**, **Clear**). Click or tap paints the chosen level, and dragging paints a run.
  - Keyboard: the grid is an ARIA grid; arrows move, Space or Enter paints, and the 1, 2, 3 and 0 keys pick the level.
  - Each cell is labelled with its date (and time) and level, and levels differ by pattern as well as colour (hatched for maybe, crossed for can't).
  - **Mark the rest free** fills every unknown cell. Pre-filled busy cells show "Busy in your calendar".
  - **Save my answer** as in 7a.
- **Results.** A table of the top 10 candidates (with **Show more**): the trip ("Fri 8 Aug – Tue 12 Aug, 4 nights") or time, points, and who's free, maybe, can't and unknown. Ineligible rows are dimmed with their reason, as in 7a. **Pick** opens the 7a finalize modal.
- **Guest page.** Guests paint on the same grid, with no pre-fill.

## Limits

| What | Limit |
| --- | --- |
| Trip window | 92 days |
| Nights | 1 to 30 |
| Window poll window | 31 days |
| Daily hours | at least the poll's length |
| Marks per person | 1,500 (31 days × 48 half-hours) |

## Tests

- **Core:**
  - Candidates per rule: nights range, start days, weekend, window edges, daylight-saving days in the poll's zone.
  - `personOn` for every mix of levels.
  - Eligibility (required, quorum, maybe counts).
  - Ranking ties.
- **Server:**
  - Mode validation and changing the mode only in a draft.
  - Marks saved, replaced and cleaned; only while open; guests too.
  - Prefill for trips (over 4 hours busy) and windows.
  - Finalize a trip into an all-day multi-day event and a window into a timed event, with copies only for free or maybe people.
  - The migration fills `final_start`/`final_end` for finalized slot polls.
- **Web:** the paint grid (click, drag, keyboard, level picker, Mark the rest free), the editor's mode switch and fields, candidate results and picking.
- **E2e:** Ada makes a trip poll, Bob and Ada paint, and Ada picks the top trip; the event shows in Bob's calendar.

## Delivery

One pull request on `feat/polls-modes`, with the CHANGELOG entry and a QA doc (`docs/qa/phase-7c-poll-modes.md`).
