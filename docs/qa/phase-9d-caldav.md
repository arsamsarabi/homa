# QA: Homa as a CalDAV server (phase 9d)

A hand test of `/dav`: phone and desktop calendar apps sign in with an app password, show your Homa calendars, and changes go both ways. With **Also sync my tasks** on, tasks show in Apple Reminders and other tasks apps. The design is in [phase-9-platform.md](../design/phase-9-platform.md#9d-caldav-server).

## Before you start

- Run the dev stack on the branch you're testing and open `http://localhost:5181`. Confirm `GET /api/ready` answers.
- A phone can't reach `localhost`. For sections 3 to 6, open Homa at the Mac's LAN address (`http://<mac-ip>:5181`) or through an https tunnel, and use that origin as the server address. iOS and macOS accept plain http only with SSL turned off in the account's advanced settings.
- Have a Homa calendar with a single event, a weekly event with one changed occurrence, an all-day event, an event with a reminder, a routine session, and a subscribed or connected calendar (an ICS feed, Google or CalDAV) to check it is left out. For section 6, about five tasks: one with a due time, one done, one in a project with a tag, one subtask, one repeating.
- Skip the section of any app you don't have.

Tick each line as you go. Note anything odd next to it, with a screenshot.

## 1. Settings → Developer → Connect a calendar app

- [ ] The section shows the server address (`<origin>/dav/`) and your user name (your email).
- [ ] **Create app password** with a name shows the password once with **Copy** and **Done**; it is listed with "Never used".
- [ ] App passwords are not in the API keys list above, and API keys are not here.
- [ ] Steps are shown for Apple Calendar, Thunderbird and DAVx⁵.
- [ ] **Also sync my tasks** is off by default and survives a reload.
- [ ] **Revoke** asks first; a revoked password stops working in the app at its next sync.

## 2. With curl

`$P` is the app password, `$E` your email, `$HOMA` the origin.

- [ ] `curl -i -X PROPFIND -u "$E:$P" -H 'Depth: 0' $HOMA/dav/` gives 207 with `current-user-principal`.
- [ ] Your username works in place of the email, and the email in any case.
- [ ] A wrong password gives 401 with `WWW-Authenticate: Basic`. An API key (read or write) instead of an app password gives 401.
- [ ] After 10 wrong passwords in 15 minutes for one user name from one address, even the right one gives 429 for that user name until the window passes. Another account signing in from the same address still gets in.
- [ ] `curl -i $HOMA/.well-known/caldav` redirects (301) to `/dav/`.
- [ ] `PROPFIND` depth 1 on the calendar home lists your own Homa calendars only: no connected (Google, CalDAV, ICS) and no shared ones.
- [ ] `MKCALENDAR`, `MOVE` and `COPY` give 403. `PROPPATCH` (rename or recolour) answers 207 with every property 403.

## 3. Apple Calendar (macOS)

- [ ] Calendar → Settings → Accounts → + → Other CalDAV Account → Manual, with the server address, email and app password, adds the account.
- [ ] Every Homa calendar shows with its name and colour.
- [ ] The single, all-day and weekly events show at the right times, including the changed occurrence.
- [ ] The routine session shows. The subscribed or connected calendar does not.
- [ ] An event made in Calendar shows in Homa within a refresh, at the same time.
- [ ] Moving an event in Calendar moves it in Homa; moving one in Homa shows in Calendar after its next refresh.
- [ ] Changing "this event only" of a series in Calendar makes an override in Homa; "all future events" splits the series.
- [ ] Deleting in Calendar deletes in Homa, and the other way.
- [ ] An alert added in Calendar shows as a reminder in Homa, and the other way.
- [ ] Adding a repeat to the routine session in Calendar is refused (Calendar shows an error and puts it back).
- [ ] Renaming or recolouring the calendar in Calendar doesn't change Homa (PROPPATCH is refused); Calendar may show its own name until it resyncs.
- [ ] An event made in Calendar in another time zone keeps its time in Homa.

## 4. Apple Calendar (iOS)

- [ ] Settings → Calendar → Accounts → Add Account → Other → Add CalDAV Account, with the server, email and app password, adds the account.
- [ ] Calendars and events show as on the Mac.
- [ ] An event made on the phone shows in Homa; one made in Homa shows on the phone after a pull to refresh.

## 5. Thunderbird and DAVx⁵

- [ ] Thunderbird: New Calendar → On the Network with the email and server address finds the calendars; events show and two-way edits work.
- [ ] DAVx⁵ (Android): Login with URL and user name finds the calendars; they show in the phone's calendar app, and two-way edits work.

## 6. Tasks (Also sync my tasks on)

- [ ] A **Tasks** list appears in the app (Apple Reminders on macOS and iOS, Thunderbird's tasks, DAVx⁵ with jtx Board or Tasks.org).
- [ ] Titles, notes, due dates and times, and priorities match (Homa high, medium, low show as the app's high, medium, low).
- [ ] Ticking a task done in the app completes it in Homa, and the other way.
- [ ] A task made in the app shows in Homa's inbox.
- [ ] The subtask shows under its parent where the app supports it; the project and tag show as categories or tags where supported.
- [ ] The repeating task repeats in the app.
- [ ] Editing a task in an app that drops categories keeps its project and tags in Homa.
- [ ] Turning the switch off removes the Tasks list at the app's next sync.

## 7. Known risks

Check these and note what each app does. They are known limits, not blockers.

- [ ] **No VTIMEZONE.** Homa sends `TZID`s without `VTIMEZONE` blocks. Apple, Thunderbird and DAVx⁵ should resolve IANA names; note any app that shows events at UTC or a shifted time.
- [ ] **PROPPATCH refused.** Renaming or recolouring in the app is refused; note any app that shows an error, keeps retrying or keeps its local name.
- [ ] **Resource names.** An app that saves an event under a file name other than its UID keeps that name: the event saves, and later edits and deletes from the app work. Note any app whose events fail to save.
- [ ] After a sync, Settings → Developer shows the app password's "Last used" as today.
