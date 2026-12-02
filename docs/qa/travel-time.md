# QA: travel time

A hand test of travel time on events, including the two-way iCloud sync. The design is in [travel-time.md](../design/travel-time.md). The amount picker that sets it is in [amount-picker.md](../design/amount-picker.md).

## Before you start

- Run the dev stack and open `http://localhost:5181`. Confirm that `GET /api/ready` answers.
- For section 4, you need an iCloud account connected under **Settings → Calendars** with an app-specific password. You also need Apple Calendar on a Mac or iPhone signed in to the same account.
- For section 5, you need a Google, Microsoft or other CalDAV connection. If you have none, skip it.

Tick each line as you go. Note anything odd next to it, with a screenshot.

## 1. Editor

- [ ] A new timed event shows **Travel time** under the times, set to None.
- [ ] The picker offers presets, and a row for your own value such as "[45] [minutes]", with a preview before **Set**.
- [ ] A value up to 24 hours saves. Over 24 hours, or 0, is refused with a message by the field.
- [ ] Turning on **All day** hides the field. Saving clears any travel time: turn **All day** off again and the field shows None.
- [ ] On a repeating event, changing travel time doesn't offer "This event" in the scope question. Every occurrence shows the new value.
- [ ] A value set through the API that isn't a preset, such as 37 minutes, shows as itself and isn't lost on save.

## 2. Views

- [ ] **Week, work week, day:** a dashed, hatched block in the calendar colour sits right above the event, with a car icon and "30 min travel time". A short block shows only the icon.
- [ ] Clicking the block opens the event. Dragging the event moves its travel with it. Resizing the top edge changes the start and keeps the travel length.
- [ ] An event whose travel overlaps another event lays out side by side, so neither draws over the other.
- [ ] Travel that starts before midnight is clipped at the top of the day.
- [ ] **Agenda:** a muted "30 min travel time" line under the time.
- [ ] **Month and year:** unchanged.
- [ ] Read-only and free/busy event details show the travel line.
- [ ] With a screen reader, the event button's name ends with "30 min travel time", and the block itself isn't announced.
- [ ] Farsi (RTL) and dark mode: the label reads correctly and the block is visible in both themes.

## 3. Availability

- [ ] A poll's **Suggest times**, or the people busy view, treats the travel as busy. For example, an event at 10:00 with 1 hr of travel blocks a 9:30 suggestion.
- [ ] The poll editor's week grid hatches the travel time as busy too.

## 4. iCloud (two-way)

- [ ] In Homa, add 30 min of travel time to an event in an iCloud calendar. Press **Sync now**. In Apple Calendar, the event shows 30 minutes of travel time.
- [ ] In Apple Calendar, change it to 1 hour. In Homa, press **Sync now**. The block reads "1 hr travel time".
- [ ] In Apple Calendar, set travel time to None. After **Sync now**, Homa shows none.
- [ ] An event that had travel time before the upgrade shows it after the first sync (migration `0023_icloud_travel_repull` downloads iCloud events again).
- [ ] In Apple Calendar, make the event all-day. After **Sync now**, Homa shows it all-day with no travel time and no error.
- [ ] An iCloud calendar's editor doesn't show the "Only in Homa, not synced" hint.

## 5. Other providers

- [ ] On a Google, Microsoft or other CalDAV calendar, the field's hint says "Only in Homa, not synced".
- [ ] Set travel time and press **Sync now** twice. The travel time is still there in Homa, and the remote copy is unchanged.
- [ ] A subscribed (read-only) calendar's events can't get travel time.

## 6. Export

- [ ] The JSON export includes `travelMinutes` on events that have it.
- [ ] ICS export leaves it out. This is expected; see "Not in scope" in the design.
