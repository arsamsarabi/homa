# QA: the planning wizard (phase 8b)

A hand test of **Plan your tasks**: Homa proposes times for tasks you haven't scheduled, you adjust them on a preview, then confirm and each time becomes the task's time block. The design is in [phase-8b-plan-wizard.md](../design/phase-8b-plan-wizard.md).

## Before you start

- Run the dev stack on the branch you're testing and open `http://localhost:5181`. Confirm `GET /api/ready` answers.
- Have a Homa calendar, a few events this week, one routine (so sessions exist) and about 8 open tasks: some due today, tomorrow and next week, one overdue, a few with no date and one with a high priority.
- Section 8 needs a second browser tab. Section 10 needs the language set to Farsi (Settings → General).

Tick each line as you go. Note anything odd next to it, with a screenshot.

## 1. Estimates

- [ ] The task drawer has an **Estimate** field. Empty means 30 minutes in the wizard.
- [ ] Values from 15 minutes to 4 hours save; under 15 minutes or over 4 hours is refused with a message.
- [ ] A task with an estimate shows it in the task list and in the wizard's Tasks step.

## 2. Settings

- [ ] Settings → General → Planning shows planning hours (default 09:00 to 18:00, Monday to Friday) and **Suggest tasks without a due date when planning** (on).
- [ ] Changing the hours or the switch survives a reload.
- [ ] An end time before the start, or no days ticked, is refused.

## 3. Opening and range

- [ ] **Plan** is in the Tasks page header and the calendar toolbar. **Plan your tasks** is in the command palette.
- [ ] The dialog opens on "When do you want to plan?" with Today, This week, This month and Custom dates.
- [ ] Custom dates: a start in the past, an end before the start, or more than 31 days shows an error and **Next** is disabled.
- [ ] **Plan between** and **and** set the hours, the day chips toggle each weekday, and **Remember these hours** saves them to Settings when you confirm, if they differ from the saved ones.
- [ ] **Re-plan tasks that already have a block** is off by default.
- [ ] If today's planning hours are over, a Today range starts tomorrow.

## 4. Tasks step

- [ ] The list is overdue first, then by due date, then priority, then undated tasks.
- [ ] Overdue tasks and tasks due in the range are ticked; undated ones aren't.
- [ ] **Select all** and **Select none** work. Selecting more than 50 is refused.
- [ ] Tasks that already have a block aren't listed. With the re-plan switch on, they are, except one whose block is in a calendar someone shared with you.
- [ ] Changing a task's estimate here changes the preview and is saved when you confirm.
- [ ] With no tasks to plan, the step says so and **Next** is disabled.

## 5. Placing rules

- [ ] Overdue tasks come first, then earlier due dates, then higher priority.
- [ ] No block starts after its task's due time, and none is in the past.
- [ ] A task that can't fit before its due date is placed late and marked as late.
- [ ] A task that fits nowhere is listed under "Needs a time", not dropped.
- [ ] There are 10 minutes between blocks.
- [ ] Blocks stay inside the planning hours and on the chosen days.
- [ ] Events and routine sessions count as busy time; a block never overlaps one.
- [ ] A task blocked on a shared calendar doesn't count as busy (known gap).

## 6. Preview

- [ ] The region "Your calendar with the proposed times" shows each task as a block among your events.
- [ ] **Move "{title}" 15 minutes earlier / later** moves the block and stops at the edge of the day or a clash.
- [ ] The day and time fields on a proposal move it to any free time.
- [ ] **Place manually** puts an unplaced task where you choose; **Drop** removes it from the plan.
- [ ] Changing an estimate re-plans the preview; other proposed times may move.
- [ ] A day with an hour or more free shows a suggestion card listing up to 5 undated tasks that fit; **Add** puts one in, **Not now** hides the card.
- [ ] With the suggestions switch off in Settings, no cards appear.
- [ ] Nothing is written yet: closing the dialog leaves tasks unblocked.

## 7. Confirm

- [ ] The summary counts the tasks and total time. **Calendar** lists only your own calendars, not ones shared with you, even at edit.
- [ ] **Add to calendar** shows "{n} tasks added to your calendar" and closes the dialog.
- [ ] Each task row says "Blocked {when}", and the block is on the calendar as the task's time block.
- [ ] Double-clicking **Add to calendar** makes one block per task, not two.
- [ ] Re-plan: with the switch on, a blocked task's block moves and no second block appears.

## 8. When things change

- [ ] Open the wizard to the confirm step. In another tab, add an event over one proposed time. **Add to calendar** is refused (409) with a message to re-check, and no block at all was created.
- [ ] Going back and forward then plans around the new event.
- [ ] Losing the network on confirm shows an error; trying again doesn't double-book.

## 9. Keyboard and touch

- [ ] The whole flow works with the keyboard alone: open from the palette, range radios, hours selects, day chips, task checkboxes, the move buttons, **Next**, **Back** and **Add to calendar**.
- [ ] Focus moves to the new step's heading on **Next** and **Back**, and returns to the Plan button when the dialog closes.
- [ ] Every button, chip and checkbox is at least 44px tall on a phone width.

## 10. Language and motion

- [ ] In Farsi the wizard reads right to left, the stepper and **Next/Back** swap sides, task titles keep their own direction, and times don't flip.
- [ ] With reduced motion on, step changes and the preview don't animate.
