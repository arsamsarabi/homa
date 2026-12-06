# More second calendars

Status: built, 2026-12-05. Follows the "After v1" item in [implementation-plan.md](../product/implementation-plan.md).

Today the second calendar beside the Gregorian one is Jalali (Solar Hijri) or none. This adds six more, and a choice of how their dates are written.

## Calendars

| Setting value | Calendar | Intl calendar | Own script locale | What it shows |
|---|---|---|---|---|
| `jalali` | Jalali (Solar Hijri), already there | `persian` | `fa-IR` | day and month |
| `hebrew` | Hebrew | `hebrew` | `he-IL` | day and month: "25 Kislev" |
| `dangi` | Korean (Dangi) | `dangi` | `ko-KR` | day and month: "10th month 27" |
| `indian` | Indian national (Saka) | `indian` | `hi-IN` | day and month: "Agrahayana 14" |
| `japanese` | Japanese era | `japanese` | `ja-JP` | year only: "Reiwa 8" |
| `roc` | Taiwan (Minguo) | `roc` | `zh-TW` | year only: "Minguo 115" |
| `buddhist` | Thai Buddhist | `buddhist` | `th-TH` | year only: "2569 BE" |

Chinese and the Islamic calendars are left out for now.

**Year-only calendars.** Japanese era, Minguo and Buddhist share the Gregorian months and days; only the year differs. So day cells, the agenda and task due labels add nothing for them, and only the toolbar title shows the year ("Reiwa 8"). A second "5 Dec" under "5 Dec" would only repeat the date.

The browser's `Intl.DateTimeFormat` does all the date maths (`<locale>-u-ca-<calendar>`). Homa adds no calendar arithmetic.

## How dates are written

A new setting, **Second calendar dates in**:

- **My language** (default): the interface language. English "25 Kislev", Farsi "۲۵ کسلو".
- **The calendar's own script**: the own-script locale in the table. Hebrew "25 בכסלו", Korean "10월 27일", Indian "14 अग्रहायण", Jalali "۲۷ آبان" even with English as the interface language.

Intl writes Korean months badly in English and Farsi ("Mo10 27", "M10 ۲۷"), so in **My language**, Korean dates use Homa's own wording from the month and day numbers: "10th month 27" in English, "۲۷ ماه دهم" in Farsi. A leap month, which Intl numbers with a `bis` suffix ("4bis"), gets "(leap)" / "(کبیسه)". Checked in Bun: Seollal 2026 is 1/1 on 17 February and Chuseok 8/15 on 25 September. Every other calendar uses Intl's wording as is.

The setting shows only when a second calendar is chosen. It lives in Settings beside **Second calendar**, not in the welcome or the instance defaults.

## Occasions

Like Nowruz and Yalda for Jalali, the day-and-month calendars mark their main days in the month view, the week and day views and the agenda. Names are in the interface language whatever the script setting.

- **Hebrew:** Rosh Hashanah (1–2 Tishri), Yom Kippur (10 Tishri), Sukkot (15 Tishri), Hanukkah (25 Kislev, 8 days), Purim (14 Adar, or 14 Adar II in a leap year), Passover (15 Nisan), Shavuot (6 Sivan). Months are matched by their Intl English names (`Tishri`, `Kislev`, `Adar`, `Adar II`, `Nisan`, `Sivan`), not by number, because leap years renumber the months after Shevat.
- **Korean:** Seollal (1st month, day 1, with the days before and after) and Chuseok (8th month, day 15, with the days before and after), never in a leap month.
- **Indian national:** none. Its festivals, such as Diwali, follow the lunisolar Hindu calendars, not Saka.
- **Year-only calendars:** none. Their public holidays come from the holiday calendar feeds.

## Changes

**Server and database**
- `SECONDARY_CALENDARS` gains the six values. The `secondary_calendar` columns are text, so no migration is needed for the calendars themselves.
- New `secondary_calendar_script` text column, `'interface' | 'native'`, default `'interface'`, on the user settings. One migration.
- The instance's default second calendar offers the same list.

**Web**
- `calendarLocale` and `useDateFormats`: the `jalali*` formatters become `secondary*` formatters built from the chosen calendar and script. A small `secondaryCalendar` service holds the table above, the Korean wording and `occasionsOn(calendar, day)`. The Jalali occasions move into it.
- Callers that check `secondary === 'jalali'` (month, week, day and agenda views, the toolbar, task due labels) ask the service instead: "does this calendar label days?" and "which occasions fall on this day?".
- Settings: six new options under **Second calendar**, and the script choice.
- i18n: calendar names, the script setting, occasion names and the Korean wording, in English and Farsi.

**Quick add** (added after the first build)
- Quick add and the task quick add read dates in the chosen Hebrew, Indian national or Korean calendar, as the app writes them in English, Farsi or the own script: "25 Kislev", "25 Kislev 5788", "۲۵ کسلو", "25 בכסלו", "Agrahayana 14", "14 अग्रहायण", "8th month 15", "۱۵ ماه هشتم", "8월 15일". Only the chosen calendar is read, so its month names never eat words in other people's titles. A date with no year is the next one on or after today. Hebrew and Indian dates take a year; Korean dates don't. "Adar" in a leap year means Adar II. The rules live in `@homa/core/quick-add` (`second-calendar.ts`), and find the Gregorian day by walking forward with Intl, so there is still no calendar arithmetic. Ranges within one month are read too: "3-7 Kislev", "Agrahayana 3-7", "۳ تا ۷ کسلو", "8월 14일-16일", "8th month 14-16", "۱۴ تا ۱۶ ماه هشتم". The last day is found and the first counted back from it, so a range never runs into a month that wasn't said; "28-31 Kislev" in a 30-day Kislev is not read.
- Year-only calendars need nothing: their months and days are the Gregorian ones.

**Date fields**
- The date fields of the event editor, task time blocks, the plan's custom range and a poll's date window show the date in the second calendar under the field ("25 Kislev"), updating as the date changes. The browser's own date picker stays Gregorian. Year-only calendars show nothing, and fields that already have a description (reminder and poll times) are left as they are. The task drawer's due field already showed it through the due label.
- A calendar button inside each of these fields, and in the task due date, a poll's added times and deadline and a reminder's time, opens a month of the second calendar (#180). Each day shows its second-calendar number with the Gregorian day under it; picking one writes the Gregorian date into the field and keeps any time. The browser's own picker stays for typing and phones. Months come from Intl like everything else: a month starts on the day numbered 1 and ends before the next one. Arrow keys move between days (mirrored in Farsi), and the picker opens on the field's day. Year-only calendars have no button.

## Tests

- The service: every calendar's day label in both scripts for fixed dates, the Korean wording including a leap month, and the Hebrew occasions in a leap and a common year (Purim in Adar II), Seollal and Chuseok.
- The settings page saves each calendar and the script choice. The server accepts the new values and rejects unknown ones.
- The calendar page with Hebrew on shows "25 Kislev" and Hanukkah, and with Japanese era shows "Reiwa 8" in the title and no day labels.
- A QA guide in `docs/qa/second-calendars.md`.
