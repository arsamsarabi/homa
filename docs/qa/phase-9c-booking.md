# QA: booking pages (phase 9c)

A hand test of booking pages: you make a booking type, share its link, and people without an account pick a free time and book it, straight away or after you approve. The design is in [phase-9-platform.md](../design/phase-9-platform.md#9c-booking-pages).

## Before you start

- Run the dev stack on the branch you're testing and open `http://localhost:5181`. Confirm `GET /api/ready` answers.
- **Ada** is the owner, with an account, a Homa calendar and a few events in the next two weeks. Open booking links in a **second browser or a private window**, so the guest isn't signed in.
- Email: Mailpit (`http://localhost:8025`) catches mail when `HOMA_SMTP_URL` is set. Without it, skip the lines marked **needs SMTP**.
- Section 7 needs the worker running (`bookings.expire`) and a way to move a pending booking's `created_at` back 48 hours in the database.

Tick each line as you go. Note anything odd next to it, with a screenshot.

## 1. Username (Settings → General)

- [ ] A new account already has a username, made from the name (numbered when taken).
- [ ] **Username** shows the link it gives: `…/b/{username}/…`.
- [ ] Capitals are lowered as you type. Under 3 or over 30 characters, or anything but a-z, 0-9 and dashes, says "Use 3 to 30 of a-z, 0-9 and dashes." and **Save username** is disabled.
- [ ] A reserved name (`cancel`, `approve` or `decline`) is refused.
- [ ] Bob's username says "That username is taken."
- [ ] Saving says "Saved"; reloading keeps it. Old links with the previous username stop working.

## 2. Booking types (Booking page)

- [ ] The account menu has **Booking** under **Go to**. The page lists **Booking types** and **Upcoming bookings**, with empty-state text for each.
- [ ] **New booking type** opens a drawer: Title, Link name (follows the title until you edit it), Length (15 minutes to 4 hours), Description, hours and days (your planning hours by default), Free time before and after, Minimum notice (default 4 hours), Days ahead (1 to 365, default 30), Calendar (your own writable ones), **Ask me to approve** (off) and **On**.
- [ ] Save is disabled with no title, no link name, a bad link name or an end before the start.
- [ ] A link name you already use is refused with a message.
- [ ] Each type shows its length, "Asks for approval" when on, "Off" when off, and its public link with **Copy link** ("Link copied").
- [ ] **Edit** changes a type; **Delete** asks first ("Past bookings' events stay in your calendar. A type with upcoming bookings can't be deleted: cancel them first, so guests are told.").
- [ ] Deleting a type that has a pending or upcoming booking fails with "Cancel its upcoming bookings first"; after cancelling them, it deletes.

## 3. The public page (guest)

- [ ] `/b/{username}/{slug}` loads without signing in and shows Ada's name, the title, the length and the description.
- [ ] The page is in the guest browser's language, not the instance default.
- [ ] A month of days: days with free times are buttons ("3 times free"), the rest are dimmed. **Previous month** is disabled on the current month.
- [ ] No day before now + the minimum notice, or after the days-ahead limit, has times.
- [ ] Times step by the length (at most every 30 minutes) from the start of the hours, and each ends by the hours' end.
- [ ] Ada's events (on any of her calendars), routine sessions, poll holds and pending bookings remove the times they cover, plus the buffers.
- [ ] The time zone picker starts at the guest's zone; changing it shifts the times shown.
- [ ] An off type, an unknown slug and an unknown username each show "Nothing to book here".

## 4. Booking (no approval)

- [ ] Picking a time shows the form: Your name, Your email, Note. **Back** returns to the times.
- [ ] **Book** shows "Booked" with the time and "Check your email for the invite and a link to cancel."
- [ ] Ada's calendar has the event in the chosen calendar, titled with the guest's name, with the guest's email and note in the details.
- [ ] Ada's Booking page lists it under Upcoming bookings with **Cancel booking**.
- [ ] That time is gone from the public page.
- [ ] Two guests booking the same time at once: one gets "Booked", the other "Someone just booked that time. Pick another." and fresh times.
- [ ] **needs SMTP** Guest and Ada each get an email with an `.ics`; the guest's has a cancel link.
- [ ] **needs SMTP** The guest's cancel link asks to confirm, then cancels: the event goes and Ada is emailed.
- [ ] **Cancel booking** on Ada's page asks first, removes the event and emails the guest (**needs SMTP**).

## 5. Approval

- [ ] With **Ask me to approve** on, the public page says "Bookings here wait for approval."
- [ ] Booking shows "Requested" and "You'll get an email when it's approved or declined."
- [ ] Ada's Booking page shows it with "Waiting for you", **Approve** and **Decline**.
- [ ] The pending booking shows on Ada's calendar as a dashed tentative block; clicking it opens Booking.
- [ ] Its time is busy for other guests, for the planning wizard and for poll suggestions.
- [ ] **Approve** makes the event and confirms; **Decline** frees the time. **needs SMTP** The guest is emailed either way.
- [ ] **needs SMTP** Ada's email has Approve and Decline links; each works once. Approve's page submits itself; Decline's page waits for its **Decline** button.
- [ ] Make a request, then add an event over its time in Ada's calendar. **Approve** (on the Booking page or from the email link) says "That time is no longer free…" and the request stays waiting; **Decline** still works.
- [ ] **needs SMTP** The guest's emails never include their note; Ada's do.

## 6. Limits

- [ ] More than 10 bookings an hour from one address are refused (429).
- [ ] An off-grid start sent by hand to the API gives 400.
- [ ] The public info answer (`/api/public/booking/{username}/{slug}`) holds only title, description, length, owner name and whether it asks for approval: no busy times.

## 7. Expiry

- [ ] A pending booking older than 48 hours is marked expired by `bookings.expire`; its hold goes and the time is free again.
- [ ] **needs SMTP** The guest gets an email with a link to book again.
