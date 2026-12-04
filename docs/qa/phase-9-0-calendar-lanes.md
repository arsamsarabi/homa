# QA: overlapping blocks get their own lanes (phase 9-0)

A hand test of the calendar overlap fixes: events, tentative poll holds, task blocks, routine sessions and the open event's draft share one lane layout per day, so nothing draws on top of anything else. The design is in [phase-9-platform.md](../design/phase-9-platform.md#9-0-calendar-overlap-fixes).

## Before you start

- Run the dev stack on the branch you're testing and open `http://localhost:5181`. Confirm `GET /api/ready` answers.
- In one day this week, make: two events at the same time (10:00–11:00), one event inside another (09:00–12:00 and 10:30–11:00), three back-to-back 15-minute events (14:00, 14:15, 14:30), and a zero-length event (16:00–16:00) if your calendar app or an import can make one.
- Section 2 needs an open slot poll with two or more slots on that day, so its holds show. Section 4 needs a task with a time block and a routine with a session that day.

Tick each line as you go. Note anything odd next to it, with a screenshot.

## 1. Events (week and day views)

- [ ] Two events at the same time sit side by side, each half the column wide. Neither's text covers the other.
- [ ] The nested pair splits into lanes for the part where they overlap; the outer one is not drawn over the inner one.
- [ ] A chain (A overlaps B, B overlaps C, A doesn't touch C) keeps all three readable.
- [ ] Back-to-back events (one ends as the next starts) are full width, not split into lanes.
- [ ] The three 15-minute events each show their title on one line, clipped with "…", and none paints over the next one's start.
- [ ] A zero-length event shows as a thin block in its own lane.
- [ ] Hovering or selecting a block brings it to the front without moving it out of its lane.
- [ ] A screen reader still reads the time of a tiny block (it's in the accessible name, though only the title shows).

## 2. Poll holds

- [ ] Two holds of the same poll at overlapping times sit in separate lanes, dashed, each with "Tentative: …".
- [ ] A hold over an event shares the width with it instead of covering it.
- [ ] Hold text is clipped to the box; it never spills below it.
- [ ] Clicking a hold opens its poll. A pending booking's hold (9c) opens the Booking page instead.

## 3. The open event's draft

- [ ] Click an event that overlaps another: the editor opens, and the dashed draft keeps that event's lane. The neighbour stays in its own half, not full width under the draft.
- [ ] Drag-create a new event over an existing one: the dashed draft takes a lane beside it.
- [ ] Changing the times in the editor moves the draft, and the lanes recompute.
- [ ] Closing the editor puts the event back in its lane with no gap or jump.

## 4. Task blocks, routine sessions and the planning preview

- [ ] A task block at the same time as an event gets its own lane.
- [ ] A routine session overlapping an event gets its own lane.
- [ ] In **Plan your tasks** → **Check the times**, proposed blocks and busy time on the same day sit in shared lanes, never on top of each other.

## 5. Other views and dragging

- [ ] Month and agenda views still list everything (they have no lanes).
- [ ] Dragging an event in a lane moves it; the lanes of that day recompute after the drop.
- [ ] Resizing an event in a lane from its bottom edge works.
- [ ] In Farsi (right to left), lanes run from the right.
