# QA: second calendars

A hand test of the second calendars beside the Gregorian one. The design is in [second-calendars.md](../design/second-calendars.md).

## Before you start

- Run the dev stack and open `http://localhost:5181`. Confirm that `GET /api/ready` answers.
- Sign in, and open **Settings**.

Tick each line as you go. Note anything odd next to it, with a screenshot.

## 1. Settings

- [ ] **Second calendar** lists None, Jalali, Hebrew, Korean (Dangi), Indian national (Saka), Japanese era, Taiwan (Minguo) and Thai Buddhist.
- [ ] **Second calendar dates in** shows only when a calendar other than None is chosen, with **My language** picked by default.
- [ ] Saving keeps both choices after a reload.
- [ ] In **Admin → General**, the default second calendar offers the same list. A new account starts with it.

## 2. Day-and-month calendars

Pick each of Jalali, Hebrew, Korean and Indian in turn, with **My language**.

- [ ] Month view: each day cell shows the second date, such as "25 Kislev". On a phone-width window the label hides.
- [ ] Week, work week and day views: the column headers show the second date.
- [ ] Agenda: each day heading shows the second date beside the Gregorian one.
- [ ] Toolbar: under the title, the months the view covers, such as "Kislev – Tevet 5787", and the full date in the day view.
- [ ] Tasks: due dates show the second date in brackets.
- [ ] Quick add: the preview shows the second date as a badge.
- [ ] Korean reads "10th month 27", never "Mo10". In Farsi it reads "۲۷ ماه دهم".

## 3. Own script

- [ ] With **The calendar's own script**: Hebrew shows "25 בכסלו", Korean "10월 27일", Indian "14 अग्रहायण", and Jalali "۱۴ آذر" even with English as the language.
- [ ] Long labels end with "…" in narrow month cells instead of overflowing.

## 4. Year-only calendars

Pick Japanese era, Taiwan and Thai Buddhist in turn.

- [ ] No day cell, column header, agenda heading or task shows a second date.
- [ ] The toolbar shows only the year: "8 Reiwa" (some browsers write "Reiwa 8"), "115 Minguo", "2569 BE". With the own script: "令和8年", "民國 115年", "2569".
- [ ] A view across New Year shows both years, such as "8–9 Reiwa" or "Reiwa 8 – 9".

## 5. Occasions

- [ ] Hebrew: Rosh Hashanah on 12 and 13 September 2026, Yom Kippur on 21 September, Sukkot on 26 September, Hanukkah from 5 to 12 December, Purim on 3 March 2026 and 23 March 2027, Passover on 2 April 2026, Shavuot on 22 May 2026.
- [ ] Korean: Seollal from 16 to 18 February 2026, Chuseok from 24 to 26 September 2026.
- [ ] Indian and the year-only calendars show no occasions.
- [ ] Occasion names are in the interface language, also with the own script. Switch to Farsi and check a few.

## 6. Quick add

- [ ] With Hebrew on, "Party 25 Kislev" in quick add previews the next 25 Kislev; "Party 25 Kislev 5788" previews Saturday 25 December 2027. "۲۵ کسلو" and "25 בכסלו" work too.
- [ ] With Indian national on, "Visit Agrahayana 14" and "Visit 14 अग्रहायण" preview the next 14 Agrahayana.
- [ ] With Korean on, "Chuseok 8월 15일", "Chuseok 8th month 15" and "چوسوک ۱۵ ماه هشتم" preview the next Chuseok (15 September 2027 if this year's has passed).
- [ ] Ranges: "Trip 3-7 Kislev 5788" previews 3 to 7 December 2027 as all-day; "Chuseok 8월 14일-16일" previews 14 to 16 September 2027 with Korean on. "Trip 28-31 Kislev" is not read.
- [ ] On the Tasks page, "Call 25 Kislev" sets that due date.
- [ ] Date fields: the event editor's start and end, a task's time block date, the plan's custom range and a poll's From and To show the second date under the field, such as "25 Kislev", and it changes as you change the date. With a year-only calendar or none, nothing shows.
- [ ] Second-calendar picker: with Jalali, Hebrew, Indian or Korean on, a calendar button sits at the start of each of those fields, the task due date, a poll's added time and deadline and a reminder's time. It opens on the field's month ("Azar 1405") with the field's day selected and focused, each day showing the Gregorian day under it. Previous and next month work, arrow keys move between days (left goes forward in Farsi), and picking a day fills the field; a date-time field keeps its time. With a year-only calendar or none, there is no button.
- [ ] Yearly repeat: on a new event, Repeat → Every year shows Calendar: Gregorian, Jalali, Hebrew, Korean, Indian. Pick Jalali on 15 Azar. Next year's occurrence is 15 Azar, not the Gregorian anniversary. Changing Settings → Second calendar does not move that event. A 30 Esfand yearly event in a common year shows 29 Esfand and notes the original date.
- [ ] With another second calendar, or none, "Party 25 Kislev" stays in the title.

## 7. Farsi and dark mode

- [ ] In Farsi, every label above reads right to left with Persian digits, except own-script labels.
- [ ] In dark mode, the second dates and occasion labels are readable.
