# QA: one look for forms, and the account menu

What changed: every form opens in the same side panel, confirmations share one dialog, the planner moved out of its full-screen window, and the header's page icons moved into the account menu.

Check in light and dark, in English and Persian, and on a phone-sized window.

## Account menu

- [ ] The header shows only the logo, the bell and the account button (avatar, name, chevron).
- [ ] The account menu opens with your name and email at the top, then **Go to**: Tasks, Routines, Polls, Booking. The page you're on is highlighted.
- [ ] **Search commands** (⌘K), **Settings**, **Admin** (admins only) and **Keyboard shortcuts** (?) work as before.
- [ ] The sun/moon switch changes the theme; the English/فارسی switch changes the language and flips the layout.
- [ ] **Sign out** works.
- [ ] Keyboard: Tab to the account button, Enter opens the menu, arrows move through the items, Esc closes it.

## Side panels

Open a few: edit a task, a project and a tag; new routine; new reminder; new booking type; new poll; Settings → edit a calendar, add a CalDAV account, subscribe to a feed, new circle, invite someone, new notification channel, create an API key.

- [ ] Each has an icon, a title and a close button at the top, with a line under it.
- [ ] Cancel and the main action sit at the bottom right (bottom left in Persian), and Delete, where there is one, at the other end in red.
- [ ] On a long form the buttons stay at the bottom while the fields scroll.
- [ ] A failed save shows a red message with a warning icon just above the buttons, and the form stays open with what you typed.
- [ ] Saving shows a spinner on the main button.
- [ ] Editing a field, then pressing Esc or clicking outside, asks **Discard changes?** (now also on booking types).
- [ ] On a phone the panel fills the screen and the buttons are finger-sized.

## Plan your tasks

- [ ] **Plan your tasks** (account menu) opens a wide side panel, not a full-screen window.
- [ ] The top shows the step name, "Step 1 of 4" and a four-part progress bar.
- [ ] **Back** and **Next** sit at the bottom and stay there while the step scrolls.
- [ ] The step heading has no box around it when the panel opens.
- [ ] The preview step shows the calendar and the list side by side when the panel is wide enough.

## Confirmations

- [ ] Removing a follower, removing a calendar or connection, deleting an account (yours or, as an admin, someone else's), picking a poll time and archiving or deleting a routine all use the same small centred dialog: title, what will happen, then Cancel and the action. Ones that can't be undone have a red action and a warning icon.
