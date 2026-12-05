# QA: routines (phase 8a)

A hand test of routines: habits like "Gym, 3 times a week" that Homa places in your free time, nudges you about and tracks. The design is in [phase-8a-routines.md](../design/phase-8a-routines.md).

## Before you start

- Run the dev stack on the branch you're testing and open `http://localhost:5181`. Confirm `GET /api/ready` answers.
- Have a Homa calendar and a few events this week, so there is something to place around. Sections 6 and 7 need a synced calendar (iCloud or Google) and a channel each (email, ntfy, Gotify, webhook, push). Skip the ones you haven't set up.
- `HOMA_URL` must be an address your phone can reach for the one-tap links (section 7).

Tick each line as you go. Note anything odd next to it, with a screenshot.

## 1. Creating

- [ ] **Routines** is in the account menu under **Go to**. The empty state explains routines and offers **New routine**.
- [ ] Saving with no title, no day, or a custom window shorter than the session shows the matching error and sends nothing.
- [ ] A routine "Gym", 2 sessions a week, 1 h, any time saves, and the list row says "N of 2 sessions this week".
- [ ] The sessions appear as events on the chosen calendar.
- [ ] The drawer's calendar list offers only your own calendars, not ones shared with you.
- [ ] A routine with 14 sessions a week and one allowed day says "Couldn't fit N sessions this week" instead of failing.

## 2. Placing

- [ ] Sessions land only on the chosen days.
- [ ] Morning, afternoon, evening and a custom window keep sessions inside those hours.
- [ ] Sessions don't overlap other events, and keep clear of their travel time.
- [ ] A fully booked week leaves "Couldn't fit" on the row and the page.
- [ ] No session is placed in the past, including earlier today.
- [ ] Saving again doesn't make duplicate sessions.

## 3. Daily placing

- [ ] Next week gets its sessions after the daily job runs (wait a day, or advance the clock in dev).
- [ ] A week already placed isn't placed twice.
- [ ] A paused or archived routine gets nothing new.

## 4. Move and delete

- [ ] Dragging a session in Homa moves it and keeps it linked: it stays in **Upcoming sessions** at the new time.
- [ ] Deleting a session from the calendar or the routine page asks "Find another time this week?".
- [ ] **Find another time** puts a new session in a free slot; **Just skip it** marks it skipped and places nothing.
- [ ] Moving a session in a synced app (Apple Calendar, Google) shows the new time in Homa.
- [ ] Deleting it in a synced app counts it as skipped, with no new session.
- [ ] Deleting a session that has already ended doesn't ask: it goes from the calendar, and a done one stays done.
- [ ] A session's event card has no **Repeat**.
- [ ] Deleting the routine's calendar marks its open sessions skipped.

## 5. Done and Skip

- [ ] On the routine page, **Done, {when}** sets the session done, shows "✓ Done" and updates **This week**.
- [ ] Pressing **Done** again reopens it. **Skip, {when}** works the same way.
- [ ] Done on a session still in the future works.
- [ ] The calendar block for a done session reads "… Gym done".
- [ ] The event card says "Session of Gym" (a link to the routine) and has **Done** and **Skip**.
- [ ] Marking done or skipped on the card shows on the routine page.

## 6. The nudge

- [ ] After a session ends, one notification asks whether you did it, with **Done** and **Skip**.
- [ ] It's sent once, not on each daily run.
- [ ] A routine with **Ask me after each session** off sends nothing.
- [ ] Email: arrives with **Done** and **Skip** links.
- [ ] ntfy: has action buttons. A public ntfy topic shows the Done and Skip links to anyone who knows the topic name, so use a hard-to-guess topic or a private server.
- [ ] Gotify: carries the links.
- [ ] Webhook: the payload has the links.
- [ ] Web push: the notification has **Done** and **Skip** buttons, and pressing one marks the session.
- [ ] The text is in the instance language.

## 7. One-tap links

- [ ] `/r/{token}/done` opens a page, then marks the session done on its own; the page says so.
- [ ] A reused link says it was already used, and changes nothing.
- [ ] An expired link says it expired.
- [ ] A link scanner that only fetches the page (`curl` the GET) doesn't change the session. A scanner that runs JavaScript (some mail security gateways open links in a headless browser) submits the page and can still tick the session; that's a known limit.
- [ ] The page's response has `Referrer-Policy: no-referrer` and `Cache-Control: no-store`.
- [ ] A made-up token shows a plain "not valid" page.

## 8. Pause, archive, re-place, delete

- [ ] **Pause** places nothing new and the row moves to the **Paused** filter; sessions already placed stay. **Resume** places again.
- [ ] **Archive** hides it from **Active** and removes its upcoming open sessions; done and skipped ones stay. **Unarchive** brings it back and places sessions again.
- [ ] **Re-place upcoming sessions** asks first, then gives open sessions new times and leaves done and skipped ones.
- [ ] **Delete routine** asks first; upcoming sessions go and past ones stay as plain events.
- [ ] Another account can't open the routine's URL.

## 9. Time zone

- [ ] A routine made in one zone keeps its days and times of day in that zone after you travel (change the browser zone).
- [ ] Across a daylight-saving change, a morning session stays in the morning.

## 10. Streaks

- [ ] A week with all sessions done adds one to **Current streak**.
- [ ] A week with fewer done breaks it; **Best streak** keeps the longest.
- [ ] A week boundary follows the week-start setting (try Sunday and Monday).

## 11. Language and access

- [ ] In Farsi (RTL), the list, drawer and routine page mirror, and times read correctly.
- [ ] Everything works from the keyboard: the drawer, day checkboxes, **Done** and **Skip**, the delete dialog.
- [ ] Focus rings show, and the done, skipped and missed badges are readable in light and dark.
- [ ] **Done** and **Skip** are announced as pressed or not pressed.
