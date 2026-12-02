# Phase 7f: poll views

Status: designed, 2026-12-02. Builds on 7a ([phase-7-polls.md](./phase-7-polls.md)), 7b ([phase-7b-poll-guests.md](./phase-7b-poll-guests.md)) and 7c ([phase-7c-poll-modes.md](./phase-7c-poll-modes.md)).

A poll's answers are a table today: Best times. 7f adds two more ways to read the same answers:

- A **Calendar** view that shades each day or time by how many can come.
- A **People** view, Gantt-style: one row per person across the poll's days, with the overlap highlighted.

## Decisions

Arsam chose 1 to 5 on 2026-12-02. The rest are calls made without him; any can be overturned.

1. **Every kind of poll gets the views**: times, trips and windows.
2. **Tabs, with Best times first.** Above the results: **Best times** | **Calendar** | **People**. The tab is in the address (`?view=calendar` or `?view=people`), so a link opens the same view.
3. **The Calendar view is a heatmap plus your events.**
   - It shades each cell by how many can come.
   - Members also see their own events drawn in.
   - Clicking a cell shows who can come, and the organizer can pick from there.
4. **People rows show answers plus overlap.**
   - Each row is one person's answers.
   - A top row highlights where everyone (or the quorum) overlaps.
   - The selected candidate is outlined across all rows.
5. **Each person has their own colour**, the same in every view of the poll, so rows, dots and lists are easy to match up.
6. **Web only.** The poll response already has the slots, answers, marks and candidates. The views need no API change and no migration.
7. **Guests see the views too**, without the "your events" layer: Homa has no calendar for them.
8. **Windows zoom by day in the People view.** At half-hours a 31-day window would be about 1,000 columns wide. So each column is a day, and clicking a day shows its half-hours.

## Person colours

- **A fixed palette.** Ten categorical colours from Mantine's palette: blue, orange, teal, grape, lime, red, cyan, pink, yellow and indigo. Each colour has a shade for light mode and one for dark mode, both at least 3:1 against the background.
- **Assigned in the poll's people order**: the organizer first, then everyone in the order shown on the poll page. So two people in the same poll never share a colour until there are more than ten. The same person can have another colour in another poll. That's fine, because a colour only has to tell people apart within one poll.
- **More than ten people.** Colours repeat, and the person's initials always show beside the colour. Initials make each person readable without relying on colour, which also helps people who can't tell some colours apart.
- **A legend.** A row of chips under the tabs, each with a colour and a name. Hovering or focusing a chip highlights that person in the view, and clicking it toggles highlighting on and off.
- **One source of truth.** `personColors(poll)` in `services/polls` returns `{ participantId → { color, initials } }`, and every view uses it.

## Calendar view

- **Grid.**
  - Trips use a month grid with one cell per day, in the week start from your settings.
  - Windows and times use a week grid with 30-minute rows and **◀ ▶** buttons, as the 7a mini grid.
  - For windows, the rows cover the daily hours.
  - For times, a slot is a block that spans its rows.
- **Shading.** Each cell or slot is shaded by how many can come, using a single neutral-to-green ramp. Free counts 1 and maybe counts ½. For times, the people who ranked the slot count. The shading is never the only cue: every cell also shows a count such as "4/6".
- **People in a cell.** A cell also shows a dot in each person's colour for everyone who can come. A maybe shows as a hollow ring. After 6 dots it shows "+N". A slot block in the week grid lists the colour dots along its top edge.
- **Your events.** Members see their own events as thin outlined blocks, read-only, on the week grid, and as a short list under each day on the month grid. Guests don't see this layer.
- **Selecting a cell** opens a side panel (a bottom sheet on a phone). The panel lists who's free, maybe, can't and unknown there, each name with its colour chip. It also shows up to 3 of the best candidates that include the cell, each with **Pick** for the organizer, which opens the existing finalize modal.
- **Keyboard and screen readers.**
  - The grid works like 7c's `PaintGrid`: an ARIA grid with arrow keys, and Enter to open the panel.
  - Each cell's label reads, for example, "Fri 8 Aug: 4 of 6 can come".

## People view

- **Rows.** One row per person. Required people come first and are marked with an asterisk, then the others in poll order. Each row starts with the person's colour, initials and name.
- **Columns, per kind of poll:**
  - **Times:** one column per slot. A cell shows the person's rank number, a "can't" cross, or nothing.
  - **Trips:** one column per day.
  - **Windows:** one column per day, each showing a tiny stacked bar of that day's half-hours. Clicking a day header zooms in to that day's half-hours, with a **Back to all days** button.
- **Cell styling** uses the row's person colour:
  - Free (or ranked) is solid.
  - Maybe is hatched.
  - Can't is a grey cross.
  - Unknown is empty.
  
  These patterns are 7c's, now in the person's colour.
- **The "Everyone" row** is a fixed row at the top. It highlights the columns where every required person and at least the quorum are free or maybe, in the overlap green, with the count in each cell.
- **Selected candidate.** Choosing a row in Best times, clicking a cell in the Everyone row, or picking in the Calendar outlines the candidate's span across every row. The outline is a strong border, not a fill, so the answers stay visible under it.
- **Layout on a phone.** The name column stays fixed and the timeline scrolls sideways. The table has proper row and column headers for screen readers. Each cell's label reads, for example, "Sam, Fri 8 Aug: maybe".

## Shared pieces (web)

- **`pollHeat(poll)`** gives, for each cell (a day, a half-hour or a slot), who is free, maybe, can't and unknown, plus the points. It uses `paintCells` and `personOn` from `@homa/core/polls` for painted polls, and the answers for times. It is pure and unit-tested.
- **`personColors(poll)`**, as above.
- **Shared visuals.** Patterns and colour variables live in one CSS module, shared with `PaintGrid`. They work in dark mode and right-to-left.
- **Styling.** Components follow the app's Mantine theme and CSS modules. The implementation uses the `ui-ux-pro-max:ui-styling` skill for the visual and accessibility pass: contrast, focus, touch targets and colour-blind safety.

## Tests

- **Unit:**
  - `pollHeat` for times, trips and windows, including maybe and unknown.
  - `personColors` order, more than ten people, and initials.
- **Component:**
  - The tabs and `?view=`.
  - Calendar shading, the count, the colour dots, your events layer (members only), and the cell panel with Pick.
  - People rows, the Everyone row and the selected candidate outline.
  - The window day zoom and Back.
  - The legend highlight, and keyboard navigation.
- **E2e:** extend the trip poll e2e. Ada opens the **People** tab and sees Bob's row and the Everyone row highlighting the chosen days.

## Delivery

One pull request on `feat/poll-views`, with a CHANGELOG entry and a QA guide (`docs/qa/phase-7f-poll-views.md`).
