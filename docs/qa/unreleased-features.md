# QA: features after 1.5.0

A hand test of place lookup, the current-time line, completion notes, color palettes, yearly repeats, and the Settings and calendar follow-ups. These are the `[Unreleased]` notes in [CHANGELOG.md](../CHANGELOG.md).

## Before you start

- The dev stack is up. Open `http://localhost:5180`. Confirm `GET /api/ready` answers `{"status":"ready"}`. Older QA notes say `5181`; this stack serves Vite on `5180`.
- Sign in with your own account. On this dev stack, place search uses the local British Islands index. Search `London`. A place outside Great Britain, the Isle of Man, Guernsey, and Jersey can miss. If search or tiles fail, the typed location should still save.
- Have one calendar you can write, one routine with a session today or soon, and one open task. For yearly repeats, set **Settings → General → Second calendar** to **Jalali (Solar Hijri), with Persian occasions**. Set it back when you finish.
- Appearance saves as soon as you pick a palette. Put it back to the palette you use when you finish.

Tick each line as you go. Note anything odd next to it, with a screenshot. If the app wording differs from the quoted text, that is a finding.

## 1. Place lookup and map

- [ ] Open a new event. The field is **Location**. Type at least two letters, such as `London`. Suggestions appear. Pick one. The field keeps the place name, not the longer suggestion label. The event stays open. The page does not ask **Discard changes?** and does not show **Couldn't look up this place.**
- [ ] Save. Open the event again. A map shows under the name, and **Open in maps** offers **Apple Maps**, **Google Maps**, and **OpenStreetMap**. Each opens that app or site in a new tab, at the pin.
- [ ] Type a location and save without picking a suggestion. The name is stored. Opening it shows **Looking up this place** if a match is still loading. A match then shows the map. A miss shows the name and no map.
- [ ] Change the typed text after a pick. The pin goes away. Saving keeps the new text only.
- [ ] A read-only or shared event with a pinned place shows the map and **Open in maps**.
- [ ] **Polls → New poll** has the same **Location** field. After you save, the poll page shows the name and, when there is a pin, the map and **Open in maps**.
- [ ] **Booking → New booking type** has **Location**. Save a pick. Open the public booking page. The name, map, and **Open in maps** show there. A signed-out booking page still uses the Homa look.
- [ ] Search that fails shows **Couldn't search for places.** and **Try again**. You can still save the typed name. (unverified without blocking the network)
- [ ] A map that fails shows **Couldn't load the map.** and **Try again**. The name still saves. (unverified without blocking tiles)
- [ ] Farsi: the field, map, and menu read right to left. Search follows the page language.

## 2. Current-time line

- [ ] **Day**, **Week**, and **Work week**: a thin almond line runs across every visible day column. It does not enter the hour gutter.
- [ ] On today the line is 3px. On the other days it is 1px. The thinner line lines up with the middle of today's thicker line. The color is the same.
- [ ] **Day** on a day that is not today has no line.
- [ ] **Month**, **Year**, and **Agenda** have no line.
- [ ] Clicking an event under the line still opens the event. The line does not catch the pointer.

## 3. How did it go?

- [ ] On **Tasks**, complete an open task that does not repeat. The list shows **Completed "…"** and **How did it go?**, with **Save note** and **Not now**.
- [ ] **Not now** leaves the task done and shows no note.
- [ ] Complete another task, type a note, and **Save note**. The page says **Note saved**. Open the task. The note is there, with **Edit note** and **Clear note**.
- [ ] Edit the note and save. **Clear note** removes it and says **Note cleared**. A done task with no note offers **Add a note**.
- [ ] Complete a repeating task. It stays open and moves to the next due date. **How did it go?** does not appear.
- [ ] In a task drawer, complete a subtask. **How did it go?** appears for that subtask. There is no **Not now** on that prompt.
- [ ] Open a routine session from the calendar and press **Done**. The card shows **How did it go?** and **Save note**. There is no **Not now** on the card.
- [ ] Skip the note. The session stays done. Reopen the card: **Add a note** is there. Save a note, then find it again on the routine's **Past sessions**.
- [ ] The note does not appear on the calendar block itself.
- [ ] Someone who can see the event details can read a session note. A free/busy view of that session does not show the note. (needs a second account shared at details, and one shared at free/busy)
- [ ] A task note is yours. Another account cannot see it.

## 4. Color palettes

- [ ] The account menu has **Language** as a searchable list of **English** and **فارسی**, and no light/dark switch. Search that matches nothing shows **No languages match that name.**
- [ ] On Tasks in Citron dark, the add-task placeholder, the hint under it, and **Nothing due today.** are readable against the page. The same holds on Homa light.
- [ ] In Citron dark, open the account menu on **Reminders**. **Reminders** stays readable on the highlighted row. The same holds for the selected list on Tasks, such as **Today**.
- [ ] **Settings → General** starts with **Appearance**. The hint is **A palette stays on every device you sign in on.** There is no **System** choice.
- [ ] The Appearance control is one searchable list, grouped **Light** and **Dark**. Each group lists **Homa**, **Citron**, **Ember**, **Catppuccin**, **Frappé**, and **Gruvbox**. The pointer is a hand on the control and on each option.
- [ ] Pick **Gruvbox** under **Dark**. The page goes dark at once. Reload. It stays Gruvbox dark, even if the device is light.
- [ ] **Search palettes** filters by name. A name that matches nothing shows **No palettes match that name.**
- [ ] **Search commands** includes **Appearance**, plus each family and scheme, such as **Color palette: Gruvbox Dark**. It does not include **Color palette: System**.
- [ ] Pick **Citron** under **Dark**. A filled button's label stays readable on the yellow fill. Open a yearly repeat and check a calendar chip: the chip label stays readable on the yellow fill.
- [ ] Sign out. **Sign in** uses Homa from the device, not the account palette. A public poll or booking link does the same.
- [ ] Calendar colors and circle colors stay readable on each palette. A pale color on a light palette should not disappear into the page.
- [ ] Farsi and each named palette: text and the current-time line stay readable.

## 5. Yearly repeats on a second calendar

- [ ] Create an all-day event on 6 December 2026, the Gregorian day of 15 Azar. Open **Repeat**, choose **Every year**. **Calendar** offers **Gregorian**, **Jalali**, **Hebrew**, **Korean**, and **Indian**.
- [ ] Choose **Jalali** and save. The repeat reads **Every year · Jalali**. The date under the field shows the Jalali day.
- [ ] In **Agenda**, the same event shows that Jalali date. The next two years fall on 6 December 2027 and 5 December 2028.
- [ ] Change **Second calendar** to **Hebrew, with Jewish holidays**. The event still repeats on the Jalali day. Turn the second calendar back to Jalali when you finish this check.
- [ ] A new yearly event with **Gregorian** stays on 6 December in 2027 and 2028.
- [ ] An all-day Jalali yearly event that starts on 30 Esfand, in a year when the next year has no 30 Esfand, lands on the last valid day. The date line uses the form **… (shown …)**.
- [ ] Repeat the yearly calendar choice once each for **Hebrew**, **Korean**, and **Indian**. The event keeps the calendar you picked.
- [ ] A connected calendar that can take extra dates gets the coming dates, not a plain Gregorian yearly rule. Outlook keeps only the first dated occurrence.

## 6. Settings controls, date jump, and command palette

- [ ] **Work week** is one row of day boxes labeled **Mon**, **Tue**, **Wed**, and so on. There is no separate checkbox inside a box: the whole box is the control. A selected day has a filled background and no inset shadow. Turn every day off except one. That last day stays on.
- [ ] **Second calendar** is a searchable list. **None** is still there. **Second calendar dates in** appears only after a calendar other than **None** is chosen.
- [ ] On every Settings tab, each titled section sits in its own paper. **Save** stays outside the papers. On **Calendars**, the calendar cards stay inside the Calendars paper.
- [ ] Click the date between the previous and next buttons. A calendar opens, with month, year, and decade views. Click a day. The calendar stays on the current view and moves to that day. Escape closes the popup.
- [ ] With **Second calendar** set to Jalali, the popup shows the Jalali day under each Gregorian day.
- [ ] **Search commands** has **Go to date**, **New event**, **Routines**, **Booking**, **Reminders**, and each Settings tab. **Go to date** opens the same date popup. **New event** opens the new-event form.
- [ ] The account menu's first group lists **Tasks**, **Routines**, **Polls**, **Booking**, **Reminders**, and **Plan your tasks**. **Reminders** opens the reminders page. Each of those pages shows the same trail, title row, and main action.
- [ ] **Settings → People → Follow someone** shows a **Name or email** box and no list of everyone. Type at least two characters of a name or email. A match shows the name and email, with **Follow**. A miss says **No one matches that name or email.**

## 7. Put things back

- [ ] **Settings → General → Appearance** is back to the palette you use.
- [ ] **Second calendar** is back to the choice you use.
- [ ] Delete the test events, the test task, and the test booking type if you made them only for this pass.
