# Poll views (7f) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Calendar (a heatmap plus your events) and People (Gantt) tabs beside Best times on every poll, with each person in their own colour. Spec: `docs/design/phase-7f-poll-views.md`.

**Architecture:**
- **Web only.** There are no API or DB changes.
- **Pure helpers** in `apps/web/src/services/polls/` turn a `Poll` into per-person colours and per-cell heat. They reuse `paintCells`, `paintCandidates` and `personOn` from `@homa/core/polls`, and the `paintDefOf`, `marksOf` and `candidateLabel` helpers that already exist.
- **Components** in `apps/web/src/pages/polls/views/`:
  - `PollViews`: the tabs and legend.
  - `CalendarView`.
  - `PeopleView`.
  - A shared CSS module.
- **Pages:** `PollPage` and `GuestPollPage` render `PollViews` where they render the results today.

**Tech Stack:** React 19, Mantine 9 (`Tabs`, `Drawer` for the phone panel), CSS modules, TanStack Router search params, react-query, i18next en/fa, bun test with happy-dom, Playwright.

**Conventions (read first):**
- Playbook: `apps/web/AGENTS.md`.
- Skills:
  - `.claude/skills/homa-web-testing-library-queries/SKILL.md`
  - `.claude/skills/homa-web-component-test-isolation/SKILL.md`
  - `.claude/skills/homa-web-biome-a11y-lint/SKILL.md`
  - `.claude/skills/homa-e2e-overlay-flake/SKILL.md`
  - `.claude/skills/homa-core-subpath-imports/SKILL.md` (import from `@homa/core/polls`, never the root)
- Web tests: run `cd apps/web && bun test`, `bunx tsc --noEmit -p .`, and `bunx biome check apps/web/src` from the repo root.
- Never use `--no-verify`. Stage explicit paths. Run `graphify update .` after each commit.

**Styling rules** (from the `ui-ux-pro-max:ui-styling` skill, adapted to Mantine and CSS modules; every task's UI must meet them):
- **Never colour alone.**
  - Heat cells always print the count ("4/6").
  - Person colour always comes with initials.
  - Maybe is hatched, can't is a crossed grey, and unknown is empty. These are the same patterns as `PaintGrid.module.css`; reuse them.
  - The heat ramp has a visible legend with numbers: "0 … 6 can come".
- **Contrast.**
  - Text in cells is at least 4.5:1 against the cell fill, in both themes. On the darker heat steps, switch the count to the light text colour.
  - Person colours, outlines and the selected-candidate border are at least 3:1 against the page background.
  - Use Mantine CSS variables (`--mantine-color-{name}-{shade}`), with `light-dark()` or `[data-mantine-color-scheme='dark']` for the dark shades. Never use raw hex in components.
- **Focus.** Every interactive cell, chip and tab shows a `:focus-visible` ring as a box-shadow, so it doesn't fight the dotted or busy outlines. Never remove the outline without a replacement. Focus order is logical. The roving tabindex inside grids works as `PaintGrid` does.
- **Touch.** Interactive targets are at least 44×44 px on coarse pointers (`@media (pointer: coarse)`). Small cells grow on phones, or the view scrolls; they never shrink below that.
- **Motion.** Highlight and outline transitions are 150 ms or less, and are turned off under `prefers-reduced-motion: reduce`.
- **Zoom and RTL.** The views work at 200% zoom: the name column stays sticky and the timeline scrolls sideways. Use logical properties (`inset-inline-start`, `padding-inline`), so Farsi mirrors.
- **Screen readers.**
  - Grids are ARIA grids or tables with row and column headers.
  - Each cell's label gives its value ("Fri 8 Aug: 4 of 6 can come", "Sam, Fri 8 Aug: maybe").
  - Selection changes are announced politely through `useAnnouncer` with `toast: false`.

---

## File structure

- Create `apps/web/src/services/polls/views.ts` and `views.test.ts`: `personColors`, `pollHeat`, `heatStep`.
- Modify `apps/web/src/services/polls/index.ts`: add the exports.
- Create, in `apps/web/src/pages/polls/views/`:
  - `PollViews.tsx`, `PollViews.test.tsx`
  - `PersonLegend.tsx`
  - `CalendarView.tsx`, `CalendarView.test.tsx`
  - `PeopleView.tsx`, `PeopleView.test.tsx`
  - `views.module.css`
- Modify:
  - `apps/web/src/pages/polls/PollPage.tsx`
  - `apps/web/src/pages/guest-poll/GuestPollPage.tsx`
  - the route search schemas for `/polls/$pollId` and `/p/$token`, for `view`
  - the locales
- Modify `e2e/poll-modes.spec.ts`, `docs/CHANGELOG.md`, `docs/design/phase-7f-poll-views.md` (status), `docs/design/phase-7-polls.md` and `docs/product/implementation-plan.md`.
- Create `docs/qa/phase-7f-poll-views.md`.

---

### Task 1: Pure helpers — person colours and heat

**Files:** `apps/web/src/services/polls/views.ts`, `views.test.ts` and `index.ts`.

- [ ] **Step 1: Write the failing tests** (`views.test.ts`). Build `Poll` fixtures the way `polls.test.ts` and `PollPage.test.tsx` do: one slot poll, one trip and one window.
  - **`personColors`:**
    - The organizer gets colour 0, then the others follow in `poll.participants` order.
    - 12 people: colours repeat from index 10, and every entry has initials.
    - Initials:
      - "Ada Lovelace" → "AL";
      - "sam" → "S";
      - a Persian name → its first letter(s);
      - a guest with no name → the first letter of the label shown for them.
  - **`pollHeat`:**
    - For a slot poll, there is one cell per slot. `free` is the people who ranked it, `cannot` the people who can't, and `unknown` the rest. `maybe` is always empty. `points` is the free count.
    - For a trip poll, there is one cell per day from `paintCells`, with free, maybe, can't and unknown taken from `marksOf`, and `points` = free + maybe/2.
    - For a window poll, there is one cell per half-hour, done the same way.
    - `total` is the participant count.
  - **`heatStep(points, total)`:** returns 0 to 5, with 0 only when nobody can come and 5 only when everyone can.

- [ ] **Step 2: Implement.**

```ts
export const PERSON_PALETTE = ['blue', 'orange', 'teal', 'grape', 'lime', 'red', 'cyan', 'pink', 'yellow', 'indigo'] as const;
export type PersonColor = { color: (typeof PERSON_PALETTE)[number]; initials: string };
/** Each participant's colour and initials, in the poll's people order (organizer first). */
export function personColors(poll: Poll): Map<string, PersonColor>;

export type HeatCell = {
  /** Cell start (ms): a slot start, a day's midnight in the poll zone, or a half-hour. */
  at: number;
  end: number;
  /** For slot polls. */
  slotId: string | null;
  free: string[];
  maybe: string[];
  cannot: string[];
  unknown: string[];
  points: number;
};
export function pollHeat(poll: Poll): { cells: HeatCell[]; total: number };
export function heatStep(points: number, total: number): 0 | 1 | 2 | 3 | 4 | 5;
```

  Find the organizer's participant row by `poll.organizer.id` for members. For guests, `organizer.id` is null, so fall back to the participant that `poll.participants` lists first and the server marks as organizer. Check how the 7a results find the organizer, and do the same.

- [ ] **Step 3: Run the tests.** Expected: pass. Also run tsc and biome.

- [ ] **Step 4: Commit.** Run `git commit -m "Poll views: person colours and per-cell heat"`.

---

### Task 2: Tabs, legend and page wiring

**Files:** `views/PollViews.tsx`, `PollViews.test.tsx`, `PersonLegend.tsx` and `views.module.css`, plus `PollPage.tsx`, `GuestPollPage.tsx`, the route search schemas and the locales.

- [ ] **Step 1: Write the failing tests.**
  - **Tabs.** An open poll shows the tabs **Best times**, **Calendar** and **People**, with Best times selected. Clicking People changes the URL search to `view=people`. Opening with `?view=calendar` selects Calendar.
  - **Legend.** The legend lists each person with their initials and name. Focusing or hovering a chip sets the highlighted person, which the view receives as a prop. Clicking toggles it, and it shows `aria-pressed`.
  - **Guest page.** It shows the same tabs, with `view` in its own route search.
  - **Draft.** A draft shows no tabs, as it shows no results today.
- [ ] **Step 2: Implement.**
  - Use Mantine `Tabs` (it handles arrow keys and the tablist roles).
  - The Best times panel renders the existing results component: `PollResults` for slot polls, `CandidateResults` for painted ones.
  - Calendar and People render placeholders until Tasks 3 and 4.
  - Validate `view` with zod as `z.enum(['best','calendar','people']).catch('best')`, following the `zod-search-param-coercion` skill. Look at how other routes validate search params.
  - The legend chips are buttons that show a coloured swatch, the initials and the name.
- [ ] **Step 3: Run the tests.** Run them, plus tsc and biome.
- [ ] **Step 4: Commit.** Run `git commit -m "Poll views: Best times, Calendar and People tabs with a person legend"`.

---

### Task 3: Calendar view

**Files:** `views/CalendarView.tsx`, `CalendarView.test.tsx`, `views.module.css` and the locales.

- [ ] **Step 1: Write the failing tests.**
  - **Trip poll:** a month grid with one gridcell per day. Each cell has the label "{date}: {n} of {total} can come", the count text, and one dot per free or maybe person with that person's initials as its accessible name. Maybe dots are hollow (a class or data attribute). With more than 6 people, it shows "+N".
  - **Window poll:** a week grid of half-hour rows, with ◀ ▶ between weeks.
  - **Slot poll:** blocks per slot on the week grid, with count and dots.
  - **The heat legend** "0 … {total} can come" is shown.
  - **Selecting a cell** with a click or Enter opens the panel: Free, Maybe, Can't and Not answered lists with colour chips, and up to 3 best candidates covering the cell. For the organizer each has a "Pick {label}" button, which calls the existing finalize flow.
  - **Your events:** a member sees their events in the week (as `usePeopleBusy`/`useOccurrences` data, mocked) as outlined, read-only blocks. A guest page doesn't fetch them.
  - **Keyboard:** arrows move between cells and Enter opens the panel.
- [ ] **Step 2: Implement.**
  - **The heat grid.** Reuse `PaintGrid`'s layout helpers where it fits (`tripMonths`, `paintLayout`, the week paging). Factor small shared pieces out only if that's simpler than duplicating them. Shade with a 6-step ramp from `heatStep`, using Mantine green shades 0–9 through CSS variables, with a dark-mode mapping.
  - **The panel.** It is a Mantine `Drawer` (bottom) on phones (`useMediaQuery('(max-width: 48em)')`) and a side `Paper` on wider screens.
  - **Your events.** Get the member's own events from the existing calendar occurrences hook. Find what `SlotGrid` and the week view use; fetch only the visible week or month, and only when `poll.me.participantId` is set and this isn't the guest page.
  - **Pick.** It opens the same `FinalizeModal` with the candidate pick, wired through `PollViews` from `PollPage`.
- [ ] **Step 3: Run the tests.** Run them, plus tsc and biome.
- [ ] **Step 4: Commit.** Run `git commit -m "Poll views: calendar heatmap with people and your events"`.

---

### Task 4: People view

**Files:** `views/PeopleView.tsx`, `PeopleView.test.tsx`, `views.module.css` and the locales.

- [ ] **Step 1: Write the failing tests.**
  - **Rows.** Required people come first, with an asterisk and the visually hidden text "required". Each row header has the colour swatch, initials and name.
  - **Trip.** Day columns. Each cell has a class or data attribute for its level, the person's colour as a CSS variable, and the label "{name}, {date}: {level}".
  - **Slot poll.** Slot columns, and cells show the rank number or "Can't".
  - **Window.** Day columns, each with a stacked bar. Clicking a day header shows that day's half-hour columns and **Back to all days**, which returns.
  - **Everyone row.** It is the first row. A column is marked as overlap (class and label "{date}: everyone needed can come, {n} of {total}") when no required person can't and free + maybe ≥ quorum (or everyone).
  - **Selected candidate.** Clicking an Everyone-row cell selects the best candidate that starts there (if any). The covered columns get a `data-selected` outline across every row, and a polite announcement is made. The selection is also a prop, so Best times can set it.
  - **Highlighted person** (from the legend): their row gets `data-highlight`, and the other rows dim to about 50% opacity, but their text stays at 4.5:1. Use a desaturated border, not opacity on the text.
- [ ] **Step 2: Implement.**
  - **Markup.** Use a `<table>` with `<th scope="row">` names and `<th scope="col">` dates. It's not an interactive grid apart from the header buttons and the Everyone cells, so a table with buttons is enough. Make the first column sticky with `position: sticky; inset-inline-start: 0`, and let the wrapper scroll sideways (`overflow-x: auto`, with `tabIndex=0` and an `aria-label` so keyboard users can scroll it).
  - **Colours.** Pass each person's colour as `style={{ '--person': 'var(--mantine-color-{c}-6)' }}`, with the dark shade from CSS.
- [ ] **Step 3: Run the tests.** Run them, plus tsc and biome.
- [ ] **Step 4: Commit.** Run `git commit -m "Poll views: people timeline with overlap and selection"`.

---

### Task 5: Selection sync, e2e, docs and QA

- [ ] **Step 1: Sync the selection.** Selecting a row in Best times (add a row click or a "Show in People" action, whichever fits `CandidateResults` and `PollResults` cleanly) sets the same selected candidate that People and Calendar outline. Keep it in `PollViews` state; it doesn't go in the URL. Write a test first.
- [ ] **Step 2: E2e.** In `e2e/poll-modes.spec.ts`, after both people save and before Pick:
  - Ada clicks the **People** tab.
  - She expects a row header containing "Bob Modes".
  - She expects the Everyone row to have at least one overlap cell: `getByRole('cell', { name: /everyone needed can come/ }).first()`.
  - She clicks back to **Best times** before Pick.
  
  Keep it tagged `@smoke`. Don't run it locally; CI runs it.
- [ ] **Step 3: CHANGELOG.** Read the file first. Add one paragraph under `## [Unreleased]`, after the 7c paragraph, in the same prose style. It says that polls now have **Best times**, **Calendar** and **People** tabs: a heatmap of how many can come with your own events drawn in, and one row per person with where everyone overlaps, each person in their own colour.
- [ ] **Step 4: Docs.**
  - In the 7f spec, set the status to "built, 2026-12-02".
  - Mark 7f built in `docs/design/phase-7-polls.md` and `docs/product/implementation-plan.md`, as 7c is.
  - Write the QA guide `docs/qa/phase-7f-poll-views.md`, following the `homa-qa-guide` skill and the 7c guide. Include a section for the styling rules above: contrast in both themes, colour-blind (initials and patterns), touch, 200% zoom, reduced motion, RTL and the keyboard.
- [ ] **Step 5: Run every web test**, plus core, tsc in each package, and `bunx biome check .`.
- [ ] **Step 6: Commit.** Run `git commit -m "Poll views: selection across tabs, e2e, docs and QA"`, with the CHANGELOG in it.
