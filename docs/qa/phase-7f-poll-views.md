# QA: poll views (phase 7f)

A hand test of the three tabs on a poll: **Best times**, **Calendar** and **People**. They read the same answers three ways, for times, trip and window polls, as a member and as a guest. The design is in [phase-7f-poll-views.md](../design/phase-7f-poll-views.md).

## Before you start

- Run the dev stack on the branch you're testing and open `http://localhost:5181`. Confirm `GET /api/ready` answers.
- **Ada** is the organizer and **Bob** and **Cy** are members, each in their own browser profile. **Dee** is a guest: open her link in a private window.
- Make three polls with answers from at least Ada, Bob and Dee: a **Times** poll (3 or more slots), a **Trip** poll (about 10 days) and a **Window** poll (about 10 days). Make Ada required in one of them. Leave Cy unanswered in each.
- Give Ada a few events inside the poll's days, including one all-day event, for the "your events" checks.
- Needs no SMTP and no calendar provider.

Tick each line as you go. Note anything odd next to it, with a screenshot.

## 1. Tabs and the address

- [ ] The poll shows **Best times**, **Calendar** and **People** tabs, with Best times open first.
- [ ] Opening **Calendar** adds `?view=calendar` to the address, **People** adds `?view=people`, and Best times drops it.
- [ ] Pasting `?view=calendar` into a new tab opens Calendar. `?view=nope` opens Best times.
- [ ] Reload keeps the open tab. The back button doesn't step through every tab switch.
- [ ] The tabs work with arrow keys and Tab moves into the open panel.
- [ ] A guest's poll link has the same three tabs.

## 2. People legend

- [ ] On Calendar and People, a row of chips under the tabs lists everyone with a colour, initials and a name. Best times has no legend.
- [ ] The organizer is first, then the others in the order shown on the poll page.
- [ ] Hovering or focusing a chip highlights that person and dims the others. Leaving it clears the highlight.
- [ ] Clicking a chip keeps the highlight until you click it again. The chip says whether it is pressed.
- [ ] With 11 or more people two people share a colour, but their initials still differ.

## 3. Calendar: trip

- [ ] A month grid shows the poll's days, in your week start, with a count such as "4/6" in each day.
- [ ] A **0 … 6 can come** legend with a shaded ramp sits near the grid.
- [ ] Each day with someone free shows a dot per person in their colour. A maybe is a hollow ring. After 6 dots it shows "+N".
- [ ] As Ada, your events show as a short list under each day, and "Dashed border: your events" explains them.
- [ ] As Dee (guest), there is no events layer and no legend line for it.
- [ ] Clicking a day opens a panel listing who is free, maybe, can't and not answered, each with a colour chip. On a phone it is a bottom sheet.
- [ ] The panel lists up to 3 best options that include the day. As Ada, each has **Pick**, which opens the finalize dialog. Bob and Dee see no Pick.
- [ ] **Close** closes the panel and puts focus back on the day.

## 4. Calendar: window and times

- [ ] A window shows a week grid in half hours over the daily hours, with **previous** and **next** week buttons. Each cell shows a count.
- [ ] Your events appear as thin outlined blocks, read-only, and a failed load says "Couldn't load your events."
- [ ] A times poll shows each slot as a block spanning its rows, with the colour dots along the top.
- [ ] Clicking a block opens the same panel. For a slot the people who ranked it count as able to come; people who answered but didn't rank it are under "Didn't pick this time", not "Not answered".
- [ ] Arrow keys move between cells and Enter opens the panel.

## 5. People view

- [ ] One row per person, required people first with an asterisk (a screen reader says "required"), then the rest in poll order.
- [ ] An **Everyone** row on top shows "n/total" per column, and a green tick where everyone needed can come.
- [ ] Trip: one column per day. Free is solid, maybe is hatched, can't is crossed, not answered is empty, all in the person's colour.
- [ ] Times: one column per slot. A cell shows the person's rank number, or "Can't" for a slot they put under Can't make it.
- [ ] Window: one column per day with a stacked bar of its half hours. Clicking a day header shows that day's half hours, and **Back to all days** returns.
- [ ] Highlighting a person from the legend dims the other rows.
- [ ] The name column stays in place while the columns scroll sideways. The scroll area takes focus with Tab and scrolls with the arrow keys.

## 6. Selection across the tabs

- [ ] Best times has a **Show** button on every row, in trip, window and times polls. Its name reads "Show {time} in People and Calendar". **Pick** buttons are unchanged.
- [ ] Pressing **Show** marks the button as pressed. Switching to People outlines that trip's columns (or the slot's column) across every row, and Calendar outlines its days (or the slot's block).
- [ ] A screen reader says "Showing {time}" when you press it, and "Selection cleared" when you press it again.
- [ ] In People, an Everyone cell has a **Select {time}** button for the best candidate starting there, or for its slot in a times poll. Pressing it outlines the columns, and Best times then shows that row's **Show** as pressed.
- [ ] Pressing the pressed button clears the outline everywhere.
- [ ] A guest sees **Show** too, and no **Pick**.
- [ ] Reload clears the selection, and it is not in the address.

## 7. Styling rules

Run these on Calendar and People, in a trip poll and a window poll.

- **Contrast**
  - [ ] Light theme: the counts, ranks, initials and **Can't** text are readable on every shade and pattern.
  - [ ] Dark theme: the same, and the darkest heat steps switch to light text.
  - [ ] Person colours, the selected outline and the focus ring stand out from the page in both themes.
- **Not colour alone**
  - [ ] Turn on a greyscale filter (or the browser's colour-blindness emulation). You can still tell free, maybe, can't and not answered by pattern, and people apart by initials and name.
  - [ ] Every heat cell prints its count, and the ramp legend has numbers.
- **Touch**
  - [ ] On a phone or in device mode, cells, chips, day headers, tabs and buttons are at least 44 px tall and wide, or the view scrolls sideways.
  - [ ] Tapping a cell or chip works without a hover.
- **Zoom**
  - [ ] At 200% zoom nothing is cut off, the page doesn't scroll sideways (only the People table does), and the name column stays visible.
- **Reduced motion**
  - [ ] With "reduce motion" on in the system, highlight and outline changes are instant.
- **Right to left**
  - [ ] Switch to Farsi: the tabs, legend, panel and People table mirror, and the name column sticks to the right.
- **Keyboard**
  - [ ] Everything works without a mouse: tabs, chips, cells, panel, **Show**, **Pick**, day headers.
  - [ ] Every focused element shows a ring that is visible on top of dotted and event outlines. Focus order follows reading order.
- **Screen reader**
  - [ ] Tables and grids announce row and column headers. A cell reads like "Fri 8 Aug: 4 of 6 can come" or "Bob, Fri 8 Aug: maybe".
  - [ ] Selection changes are announced without a toast.

## 8. Farsi strings

- [ ] Every new label, button, legend line and cell label is in Farsi, with no English left over (check **Show**, **Select**, "Back to all days", the heat legend, "Your events").
- [ ] Numbers, counts and "n از total" read correctly and don't flip order.
- [ ] Person initials show for Farsi names. Mixed Farsi and English names keep their order in the chips and row headers.
- [ ] Dates in the headers use the Farsi calendar settings you chose and match the poll page.

## 9. Odd cases

- [ ] A poll with only one person, or nobody answered: the views show empty cells and no errors.
- [ ] A finalized or closed poll still shows all three tabs, and **Pick** is gone.
- [ ] A poll with no eligible trip still shows Calendar and People, and the Best times table shows rows with **Show**.
- [ ] A 31-day window: People shows one column per day and stays fast.
