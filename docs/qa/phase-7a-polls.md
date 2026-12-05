# QA: polls (phase 7a)

A hand test of polls from start to finish, plus the follow-up (drag-to-rank, the editor's week grid, holds in agenda and month). The design is in [phase-7-polls.md](../design/phase-7-polls.md).

## Before you start

- Run the dev stack on the branch you're testing and open `http://localhost:5181`. Confirm `GET /api/ready` answers.
- You need **three accounts**: **Ada** (organizer), **Bob** (participant) and **Cat** (participant, required). Use separate browsers or private windows, so each one stays signed in.
- Bob and Cat share their calendars with Ada at **free/busy** or above (Settings → Calendars → sharing).
- Give Bob a timed event next week, for example Tuesday 19:00–20:30. Some poll times will then clash with it.
- Mailpit (`http://localhost:8025`) shows email notices if a channel is set up. The bell is enough otherwise.

Tick each line as you go. Note anything odd next to it, with a screenshot.

## 1. Finding Polls

- [ ] As Ada: the account menu has **Polls** under **Go to**, next to Tasks, and it opens `/polls`.
- [ ] ⌘K → "Polls" opens the same page.
- [ ] Breadcrumbs read **Calendar › Polls**.
- [ ] With nothing to answer, the page opens on **Mine**, and the empty state offers **New poll**.

## 2. Creating a poll (Ada)

- [ ] **New poll** opens a right-hand drawer titled "New poll".
- [ ] **Length** offers 30 min, 1 hr, 1 hr 30 min, 2 hr and 3 hr. A custom 45 minutes works. 0 minutes and 25 hours are refused with "From 5 minutes to 24 hours."
- [ ] **People**:
  - [ ] Typing finds Bob and Cat.
  - [ ] Picking a circle adds all of its members.
  - [ ] "You" is listed first, required, and can't be switched off.
  - [ ] Turn **Required** on for Cat.
  - [ ] ✕ removes a person.
- [ ] **Need at least** says "Of 3 people. Leave empty for everyone." and won't go above 3.
- [ ] **Week grid**:
  - [ ] Hatched half hours are when someone is busy. Bob's Tuesday 19:00 event shows there.
  - [ ] Hovering a hatched cell says "1 person busy".
  - [ ] ◀ ▶ change the week.
  - [ ] Past half hours are greyed out and can't be clicked.
  - [ ] Clicking a free half hour adds a time of the poll's length. It shows as a numbered block, and in the list below.
- [ ] **Add a time** (date and time field, then **Add**) adds a time from the keyboard.
- [ ] **Suggest times**:
  - [ ] Pick Next week, Weekdays, Evenings, then **Find times**.
  - [ ] Every suggestion avoids Cat's busy time (Cat is required).
  - [ ] Each row says "Everyone free" or "Bob busy".
  - [ ] **Add** and **Add all** add times. A time that's already in the list isn't added twice.
- [ ] ✕ on a time in the list removes it.
- [ ] Leave **Answer by** empty, check **Hold these times in my calendar**, and leave the calendar as the default.
- [ ] **Save draft** saves without sending.
  - [ ] The page shows "A draft with N times".
  - [ ] Bob's `/polls` doesn't show it.
  - [ ] Opening the draft's URL as Bob gives "not found".
- [ ] **Edit** the draft, change the length, then **Send to people**. The status becomes **Open**.
- [ ] **Edit** again: the length is now fixed, with "The length can't change once the poll is sent."
- [ ] Sending with only one time, or with nobody else in the poll, shows an error.

## 3. Notifications

- [ ] Bob's and Cat's bells show "Ada Polls asks: when can you do {title}?", with the poll icon.
- [ ] Clicking it opens the poll.
- [ ] Switch Bob to Farsi: new notices arrive in Farsi.
- [ ] If Bob has an email or ntfy channel that takes event reminders, he gets the same notice there.

## 4. Answering (Bob)

- [ ] **To answer** is now the default tab and shows a count, for example "To answer (1)".
- [ ] The card reads "Ada Polls asks · N times · 0 of 3 answered", with **Answer**.
- [ ] The ballot opens with Bob's clashing time already under **Can't make it**, marked "Busy in your calendar". Everything else is under **Not ranked yet**.
- [ ] **Rank** adds a time to the end of **Your order**. The numbers run 1, 2, 3.
- [ ] ▲ ▼ move a time. Screen-reader text says "{time} moved to 1 of 2". ▲ is disabled on the first row and ▼ on the last.
- [ ] **Drag with the mouse**: drag a row by its grip within Your order, and between the three groups. You can drop into an empty group.
- [ ] **Drag with the keyboard**: Tab to a grip, press Space, use the arrow keys, then Space to drop. Escape cancels.
- [ ] **I can make it** moves a time from Can't make it back to Not ranked yet.
- [ ] Turn **Hold my ranked times** on, then **Save my answer**. "Answer saved" is announced.
- [ ] Reload: the order, the can'ts and the switch are as saved. Clashes aren't pre-filled again.
- [ ] Back on `/polls`, the card shows "You answered" and **Change**.
- [ ] As Eve (anyone not in the poll), opening the poll's URL gives "not found".

## 5. Holds

- [ ] As Ada (poll holds on): week and day views show every poll time as a dashed, hatched "Tentative: {title}" block, behind events at the inline end. Clicking it opens the poll.
- [ ] Agenda lists the holds under their days, including days that have no events.
- [ ] Month shows holds as dashed chips. They share the 3-per-day limit with events, and the rest count in "+N more".
- [ ] As Bob: holds show only for the times he ranked.
- [ ] A third person who can see Ada's free/busy (Suggest times, or the editor grid in their own poll) sees Ada busy at those times.
- [ ] In Ada's own editor grid, her poll's holds **don't** hatch its own times.
- [ ] Holds never appear in iCloud, Google or Outlook.

## 6. Results (Ada)

- [ ] Ada counts as a required person too: until she answers her own poll, no time is recommended ("No time works yet for everyone required.").
- [ ] Cat answers with "Can't" on the time Bob ranked first.
- [ ] The results table lists times by points.
  - [ ] The recommended row has a ★ and "Recommended".
  - [ ] Rows that can't be picked are dimmed and give a reason: "Not possible: Cat can't" (required person), or "Only 1 of 3 needed" (quorum).
- [ ] **Answers by person** shows rank numbers, "Can't", "–", and "Busy" for people who haven't answered yet.
- [ ] Bob and Cat see the same results without the **Pick** buttons.
- [ ] **Close answers**: the status becomes "Answers in", and Bob can no longer save an answer.
- [ ] **Take answers again** reopens the poll.

## 7. Setting the time (Ada)

- [ ] **Pick this time** opens "Set the time". It shows the time, the calendar (prefilled), and "N other people get it in their calendar."
- [ ] Picking a time that isn't recommended shows a warning but still lets you go ahead.
- [ ] **Set the time**: the page says "The time is set: …" and the status becomes **Set for …**.
- [ ] Ada's calendar has the event. Bob's has a copy if he ranked that time. Cat's has no copy if she said she can't.
- [ ] Bob and Cat get "{title} is set: {when}".
- [ ] Holds for this poll are gone from every view.
- [ ] The poll moves to **Past** for everyone.

## 8. Events made by a poll

- [ ] Open the event as Ada.
  - [ ] "Set by the poll: its time and place can't change here" is shown.
  - [ ] Start, end, all day, time zone, repeat and location are read-only.
- [ ] Dragging or resizing the event in week, day or month does nothing (it opens the event instead).
- [ ] Changing the title and notes saves.
  - [ ] Bob's copy follows.
  - [ ] Bob gets "{old title} is now {new title}".
- [ ] Bob can change his copy's reminders and travel time, but not its time or place.
- [ ] Ada's event in an iCloud or Google calendar syncs out as a normal event.

## 9. Deadline job

- [ ] Make a poll with **Answer by** about 24 hours ahead. Within a minute, people who haven't answered get "{title}: answers close tomorrow".
- [ ] Set **Answer by** a few minutes ahead and wait. The poll closes on its own, and Ada gets "{title}: answers are in. Pick a time".

## 10. Cancel and delete

- [ ] **Cancel poll** on an open poll:
  - [ ] Bob and Cat get "{title} was cancelled".
  - [ ] It moves to Past as Cancelled.
  - [ ] Its holds go.
- [ ] **Delete poll** on a draft removes it completely.

## 11. Farsi, RTL, dark mode and phone

- [ ] In Farsi, the page, editor, ballot and results are translated.
  - [ ] The layout mirrors. The week grid's ◀ ▶ point the right way.
  - [ ] ▲ ▼ still mean up and down in the order.
- [ ] In dark mode, the hatches, dashed holds and rank badges are readable.
- [ ] At phone width (about 375 px):
  - [ ] The tabs run across the top.
  - [ ] The editor fills the screen.
  - [ ] Ballot rows are full width and at least 48 px tall.
  - [ ] The results table scrolls sideways inside its own box.

## Done

Note the branch and commit you tested, the date, and every failed line with its screenshot.
