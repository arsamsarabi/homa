# QA: trip and window polls (phase 7c)

A hand test of the two painted poll kinds: a trip ("any 4 nights in August") and a window ("2 hours sometime next month"). People paint the days or half hours they're free, maybe or can't, and Homa ranks the trips or times that fit. The design is in [phase-7c-poll-modes.md](../design/phase-7c-poll-modes.md).

## Before you start

- Run the dev stack on the branch you're testing and open `http://localhost:5181`. Confirm `GET /api/ready` answers.
- **Ada** is the organizer and **Bob** and **Cy** are members, each in their own browser profile. **Dee** is a guest: open her link in a private window.
- Give Bob two or more events on one day inside the poll's window (over 4 hours busy in total) and one all-day event on another day, for the prefill checks.
- Email: Mailpit (`http://localhost:8025`) catches mail when `HOMA_SMTP_URL` is set. Skip the lines marked **needs SMTP** without it.

Tick each line as you go. Note anything odd next to it, with a screenshot.

## 1. Making a poll (Ada)

- [ ] **New poll** has a **Kind of poll** control with **Times**, **Trip** and **Window**. Times shows the slot list and **Suggest times**; Trip and Window hide them.
- [ ] **Trip** shows **First day**, **Last day**, **Nights from**, **Nights to**, seven start-day chips (all on) and **Must include a weekend**. There is no length or **Hold these times** switch.
- [ ] **Window** shows **First day**, **Last day**, the length, and daily **From** and **To** (07:00 to 23:00 by default). **From** and **To** are lists in half hours: **To** can be 24:00, **From** can't.
- [ ] A last day before the first says "The last day can't be before the first." A trip over 92 days or a window over 31 days says "At most 92 days." or "At most 31 days.", and nothing is saved.
- [ ] **Nights to** below **Nights from** says so under the nights fields.
- [ ] Turning every start day off says "Pick at least one start day." once, under the chips and not under the nights.
- [ ] Daily hours shorter than the length say "The daily hours must be at least as long as the poll."
- [ ] Switching the kind in a draft works. Save the draft, reopen it: the kind and values are kept.
- [ ] **Send to people** needs at least one other person. After sending, the kind and days are disabled with a hint, and the title, people and deadline still change.
- [ ] The draft page says "Send it and people paint when they're free."

## 2. Painting a trip (Bob)

- [ ] The poll shows month grids, one cell per day, with weekday headings in your week start. Days outside the window aren't shown.
- [ ] The **Paint as** control has **Free**, **Maybe**, **Can't** and **Clear**. Free is picked at first. The hint is "Pick a level, then click or drag over the days."
- [ ] Clicking a day paints it. Dragging across days paints the whole run on release, including across a week end.
- [ ] Levels differ by pattern as well as colour: free is plain green, maybe is hatched, can't is crossed.
- [ ] Clear removes a mark. A cell's accessible name is its date and level ("Sat 2 Aug: maybe").
- [ ] Touch: on a phone or in device mode, dragging a finger paints and doesn't scroll the page.
- [ ] Days you didn't answer on Homa's prefill show as can't: the day with over 4 hours of events does, the day with only an all-day event doesn't. A dotted outline marks them, and "Dotted: busy in your calendar" shows under the grid.
- [ ] **Mark the rest free** turns every unset day free and leaves painted days alone.
- [ ] **Clear all** empties the grid, and **Save my answer** is off until you paint again.
- [ ] **Save my answer** says "Answer saved". Reload: your marks show, not the prefill.

## 3. Painting a window (Bob)

- [ ] The grid is one week at a time: day columns, half-hour rows from the daily **From** to **To**. A window over 7 days has **Previous week** and **Next week** buttons, and the week range shows above the grid.
- [ ] The hint ends "Times are in {zone}." with the poll's zone. Change your own zone (Settings, or the OS): the grid and the results still read in the poll's zone.
- [ ] Click, drag down a column and drag across columns all paint. **Mark the rest free** fills every unset half hour in all weeks, not only the visible one.
- [ ] A poll across a clock change (for example the last Sunday of March in Europe): that day has no row for the skipped hour, and arrow down steps over the gap.

## 4. Keyboard and screen reader

- [ ] Tab reaches the grid once (one tab stop). Arrows move between cells (left and right mirror in Farsi). In a window, arrows also move to the next week's page when you leave the visible days.
- [ ] Space or Enter paints the focused cell with the picked level.
- [ ] 1, 2, 3 and 0 pick Free, Maybe, Can't and Clear, and a screen reader says "Painting as Maybe" and so on.
- [ ] The focus ring shows on every cell, including a busy cell with its dotted outline.
- [ ] A screen reader reads each cell as its date (and time) and level, and a busy cell adds "Busy in your calendar".

## 5. Guests painting (Dee)

- [ ] Dee's link asks for a name, then shows the same paint grid, with no prefill and no busy outline.
- [ ] Dee paints and saves. "Answer saved" shows, and a reload keeps it.
- [ ] Times in a window poll are in the poll's zone, not the browser's.
- [ ] The results table shows under the ballot.

## 6. Results (Ada)

- [ ] **Best times** lists up to 10 trips ("Fri 8 Aug – Tue 12 Aug · 4 nights") or times, with **Show more** for the rest (30 at most). The first eligible row says "Recommended: …".
- [ ] Each row shows points and who is free, maybe, can't or hasn't said, with required people marked.
- [ ] A free person counts 1 point and a maybe 0.5. With equal points, fewer maybes rank higher, then the longer trip, then the earlier start.
- [ ] A person with a can't anywhere in the trip, or a person who hasn't painted a covered day, is not free for it. An unpainted day is "hasn't said".
- [ ] A candidate where a required person can't is dimmed with "Not possible: {names} can't". A candidate below the quorum is dimmed with "Only {n} of {needed} needed".
- [ ] The trip rules hold: only your nights range, only your start days, and with **Must include a weekend** every trip covers a Saturday night.
- [ ] A window poll's rows are start times of the poll's length, inside the daily hours.

## 7. Picking (Ada)

- [ ] **Pick** opens **Set the time** with the trip or time, the calendar picker and "{n} other people get it in their calendar." An ineligible row warns "Not recommended: …".
- [ ] Picking a trip makes an all-day event from the first to the last day (4 nights is 5 days), in the chosen calendar. The month and agenda views show it on every day.
- [ ] Picking a window time makes a timed event of the poll's length, at the picked time.
- [ ] Bob and Cy, if free or maybe for the whole pick, get a copy in their first Homa calendar. Anyone who was can't or unknown for part of it doesn't.
- [ ] The poll page says "The time is set: {when}…". The polls list shows it too.
- [ ] The poll's events can't be moved (poll events lock their time).
- [ ] **needs SMTP:** Dee gets "the time is set" and, if she was free or maybe for it, an `.ics` that opens in a calendar app with the right days (all-day) or time. If she wasn't, no `.ics`.
- [ ] Dee's page says "{title} is set for {when}" with **Add to my calendar**, which downloads the `.ics`.

## 8. After sending

- [ ] Ada can still change the title, people and deadline. Adding someone later gives them a blank grid.
- [ ] Cancelling an open poll shows the cancelled note. Closing it stops new answers.
- [ ] A poll with a deadline closes at the deadline as slot polls do.

## 9. Farsi, RTL, dark mode and phone

- [ ] In Farsi, the editor, grids, level control, hint, legend and results are translated and mirror. The previous and next week chevrons point the right way, and left and right arrows follow the reading direction.
- [ ] In dark mode, all three levels, the busy outline, the focus ring and the dimmed rows are readable.
- [ ] At phone width (about 375 px), the editor, month grid, window grid, buttons and results fit without sideways scrolling of the page (the results table scrolls inside itself).

## Done

Note the branch and commit you tested, the date, and every failed line with its screenshot.
