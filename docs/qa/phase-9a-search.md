# QA: search (phase 9a)

A hand test of search: the command palette finds your events, tasks and routines as you type, and the Search page lists more with filters. The design is in [phase-9-platform.md](../design/phase-9-platform.md#9a-search).

## Before you start

- Run the dev stack on the branch you're testing and open `http://localhost:5181`. Confirm `GET /api/ready` answers.
- Have a few events (one repeating, one with a location and notes), some tasks (one done, one in a project, one with notes), a routine, and a title in Persian (for example "دندانپزشک").
- Section 4 needs a second account, **Bob**, who shares a calendar with you at **Details** (read) and another at **Free/busy**.

Tick each line as you go. Note anything odd next to it, with a screenshot.

## 1. The command palette

- [ ] ⌘K (Ctrl K) opens the palette. The placeholder says "Search or type a command…".
- [ ] One letter shows only commands. From two letters, results come in groups: Search, then Events, Tasks and Routines.
- [ ] "Search for “…”" is always first in its group and opens the Search page with your text.
- [ ] Commands still match by their label: typing "settings" and Enter opens Settings.
- [ ] Typing quickly doesn't flicker: the last results stay until the next ones arrive.
- [ ] Each event shows its next date and time; an all-day one shows only the date. A task shows its due date.

## 2. Matching

- [ ] A word's start finds it: "dent" finds "Dentist".
- [ ] A typo finds it: "dentst" finds "Dentist".
- [ ] Several words must all match: "dent tue" finds "Dentist Tuesday", not plain "Dentist".
- [ ] An event's location and notes match too, ranked below a title match.
- [ ] A task's notes match.
- [ ] A Persian title is found by its first letters.
- [ ] Characters like `&`, `'`, `:` or `*` in the query don't cause an error.

## 3. Opening a result

- [ ] An event opens the day view on that day with its editor open. Reloading the page doesn't open it again.
- [ ] A repeating event opens its next occurrence.
- [ ] A task opens Tasks with its drawer open. The URL has `?task=…`; closing the drawer drops it.
- [ ] A done task opens under Completed; a task in a project opens in that project.
- [ ] A routine opens its page.

## 4. Shared calendars

- [ ] An event in Bob's **Details** calendar is found by its title, not by its location or notes.
- [ ] A calendar Bob shares at **Edit** is likewise searched by title only.
- [ ] Nothing from Bob's **Free/busy** calendar is ever found.
- [ ] Bob's own search never finds your events.

## 5. The Search page

- [ ] `/search?q=dent` lists results with type chips **Events**, **Tasks** and **Routines**; unticking one hides that type.
- [ ] Under 2 letters it says "Type at least 2 letters to search."
- [ ] No match says "Nothing matches “…”."
- [ ] With the server stopped, it shows "Search didn't work" with a retry.
- [ ] In Farsi the page, chips and dates are translated and right to left.
