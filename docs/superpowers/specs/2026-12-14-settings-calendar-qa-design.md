# Settings, calendar jump, and local place lookup

Design for the QA follow-ups after the 1.5.0 feature set. Approved in conversation on 14 December 2026.

## Goal

Make the settings and calendar controls easier to use, fix place lookup on the local dev machine, and add the missing command-palette actions. A normal install keeps public Photon. The British Islands index is only for local development.

## Settings

**Appearance.** Remove the **System** choice from Settings and from the command palette. The searchable dropdown replaces the radio cards. Options are grouped under **Light** and **Dark**. Each option shows the palette name and its colour swatches. Typing filters by name. Picking a palette saves at once. The closed dropdown shows the current palette. The control and its options use a pointer cursor.

If a saved preference is still `system`, the app saves `homa-light` or `homa-dark` once, from the device colour scheme at that moment. After that the account stays on the palette the person picks. A new account starts the same way: Homa Light or Homa Dark from the device, then stays on the chosen palette.

**Second calendar.** Replace the radio list with a searchable dropdown. **None** stays in the list. **Second calendar dates in** stays as it is, and still appears only after a second calendar is chosen.

**Work week.** Replace the vertical checkbox list with one row of day boxes, in the account’s week order. Each box is a checkbox. A selected day looks pressed, with an inset shadow. At least one day stays selected. The boxes use a pointer cursor.

**Papers.** On every Settings tab, each titled section sits in a Mantine `Paper` with a border and padding. On General, the sections are Appearance, the general fields, Planning, and Username. **Save** stays under those papers. On Calendars, the existing calendar cards stay inside the Calendars paper.

## Calendar

**Date popup.** Clicking the date title between the previous and next buttons opens Mantine `DatePicker` from `@mantine/dates`, in a popover, on the date currently shown. The picker starts on the month. The header opens the months of that year, then the years of that decade. The week starts on the account’s first day. When the second calendar has day numbers, each day shows the Gregorian number and the second-calendar number under it. Year-only calendars stay Gregorian only. Clicking a day closes the popup and shows that date in the current view. The view stays as it is. **Go to date** opens this same popup.

**Current-time line.** On Day, Week, and Work week, the line stays almond and spans every visible day column, clear of the hour gutter. Other days use a 1px line. Today uses a 3px line. Month, Year, and Agenda have no line.

## Place lookup

Opening an event, poll, or booking whose location has no coordinates looks the name up through Homa. On this machine that lookup failed because `photon.komoot.io` refused the connection. The API then reported that it could not reach the map server, and the page showed **Couldn't look up this place.**

**Local development.** The dev stack runs Photon. It downloads the British Islands JSON dump once, about 1.0 GB, from GraphHopper, imports it, and keeps the built index. The app uses that Photon through `HOMA_GEOCODER_URL`. A later start reuses the index. The extract covers Great Britain, the Isle of Man, Guernsey, and Jersey. A place outside that extract can miss. A miss shows the saved name and no map. If local Photon is not ready, the page shows **Couldn't look up this place.** and **Try again**.

**A normal install.** The default geocoder stays `https://photon.komoot.io`. An operator can set `HOMA_GEOCODER_URL`. The British Islands download is not part of a normal install.

A picked place still saves its name and coordinates. Opening it later draws the map without another lookup. Typed text still saves when lookup fails.

## Command palette and contrast

The palette keeps Today, the calendar views, task lists, Plan, Polls, Settings, shortcuts, Appearance, each colour palette, language, and sign out. It adds **Go to date**, **Routines**, **Booking**, **New event**, and one command for each Settings tab: General, Calendars, Notifications, People, Sharing, Security, Developer, and Import and export. **Color palette: System** is removed. Location, completion notes, and yearly repeats stay on the screen where they are edited.

On dark Citron, filled buttons that pair a yellow background with white text get a text colour that meets the contrast rule. The same check covers filled buttons on the other named palettes, in Light and Dark. Calendar colours stay as they are.

## Testing

- Appearance: no System choice; a saved `system` preference becomes Homa Light or Homa Dark; the dropdown searches and groups Light and Dark; picking saves.
- Second calendar and work week: searchable second-calendar dropdown; day boxes toggle; the last selected day stays on.
- Settings papers: each tab’s titled sections are in papers.
- Date popup: opens from the title and from **Go to date**; month, year, and decade levels; a day click changes the shown date and keeps the view; second-calendar day numbers show when that calendar has them.
- Day line: 1px on other days, 3px today, absent on Month, Year, and Agenda.
- Lookup: with local Photon up, a British Islands place name returns a pin; a miss shows the name only; a down geocoder shows the error and **Try again**.
- Command palette: the new commands navigate or open the date popup; System is absent.
- Contrast: dark Citron filled-button text meets the contrast rule, and the other palettes are checked the same way.

## Out of scope

Changing the public Photon default. A worldwide or Asia index for local dev. Commands that edit a location, a completion note, or a yearly repeat. Showing second-calendar dates inside the year and decade levels of the date picker.
