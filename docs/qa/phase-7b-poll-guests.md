# QA: poll guests (phase 7b)

A hand test of polls with guests: people without an account answer from a link and can then make one. The design is in [phase-7b-poll-guests.md](../design/phase-7b-poll-guests.md).

## Before you start

- Run the dev stack on the branch you're testing and open `http://localhost:5181`. Confirm `GET /api/ready` answers.
- **Ada** is the organizer, with an account. Open guest links in a **second browser or a private window**, so they aren't signed in as Ada.
- Email: Mailpit (`http://localhost:8025`) catches mail when `HOMA_SMTP_URL` is set. To tell from the editor: with a guest in the poll and no email set up, the people section shows "Email isn't set up on this Homa. Copy each link and send it yourself." In that case, skip the lines marked **needs SMTP** and use **Copy link** to get each guest's link.

Tick each line as you go. Note anything odd next to it, with a screenshot.

## 1. Inviting by email (Ada)

- [ ] In **New poll**, typing an email that matches nobody in the people search offers "Invite {email} by email".
- [ ] An email that belongs to someone with an account offers that person instead, not the invite.
- [ ] Picking it adds a row with a mail icon, the part before the `@` as the name, and the email under it.
- [ ] The row has a **Required** switch, and it works as it does for members.
- [ ] Typing the same email again doesn't offer it twice.
- [ ] In the results, guests have a "guest" badge. Their email is shown to Ada only: Bob (a member in the same poll) and the guest page never show it.

## 2. Emails (needs SMTP)

- [ ] A guest added to a draft gets nothing. **Send to people** emails each guest their personal link.
- [ ] A guest added to an open poll is emailed on **Save**.
- [ ] **Set the time**: guests get "the time is set". Only guests who ranked the chosen time get an `.ics` attached, and it opens in a calendar app.
- [ ] **Cancel poll**: guests get a cancelled notice.
- [ ] The links in the emails open the guest page.

## 3. The personal link page

- [ ] Opening a personal link asks "What's your name?", with a **Name** field and **Continue**.
- [ ] After **Continue**, the page shows the poll title, "{organizer} asks when you can do this", the location and description.
- [ ] The ballot works as for members (Rank, Can't, drag, **Save my answer**, "Answer saved"). There's no **Hold my ranked times** switch and no "Busy in your calendar" pre-fill.
- [ ] Times are in the browser's time zone (change the OS zone and reload to check).
- [ ] The results table shows below the ballot, with everyone's names and answers.
- [ ] Reload: the name isn't asked again and the answer is as saved.
- [ ] Ada's poll page shows the guest by the typed name, with the "guest" badge, and counts them in "N of M answered".

## 4. Share link

- [ ] **Share link** shows in the editor only while the poll is open. Turning it on shows the read-only **Share link address**, **Copy** and **New link** ("The old link stops working.").
- [ ] **Copy** says "Link copied" and the clipboard has the link.
- [ ] Opening it in the private window shows **Join {title}** and "Ada asks when you can do this", with **Name** and **Email (optional)**.
- [ ] Joining without an email opens the guest page with "Bookmark this page to change your answer later." The address is now the joiner's own personal link.
- [ ] Joining with an email adds "We emailed you this link too." only when the email was sent (**needs SMTP**; without SMTP the page only asks to bookmark). Ada's editor shows the email on that row.
- [ ] **New link**: the old share link now says "This link doesn't work any more. Ask the person who sent it for a new one." People who already joined keep working.
- [ ] Turning the switch off kills the link the same way.
- [ ] With the share link on, close answers (or set the time, or cancel), then open the link: the join page shows the poll's title and "Answers are closed." (or "This poll is already set.", or "This poll was cancelled.") and no form.
- [ ] A made-up `/p/join/whatever` and `/p/whatever` show the dead-link message, not an error page.

## 5. Copy link and New link per guest (Ada)

- [ ] A saved guest row has **Copy link** and **New link**. Screen readers hear "Copy {name}'s link" and "New link for {name}".
- [ ] **Copy link** gives the same link that was emailed.
- [ ] **New link** copies a new link (and emails it: **needs SMTP**). The old one shows the dead-link message. The hint "The old link stops working." is visible next to the button.
- [ ] Over plain http from another machine (no clipboard API), the copy fails with "Couldn't copy the link. Copy it from the box instead." and a selected **Link to copy** box shows the link.

## 6. Guests joining while the editor is open

- [ ] Ada opens **Edit** on an open poll. In the private window, someone joins from the share link.
- [ ] Ada changes the title and saves. The joiner is still in the poll, with their answer.
- [ ] Removing a guest with ✕ and saving deletes them and kills their link.

## 7. Register card

- [ ] After a guest saves an answer, the page shows "Keep this poll and its event in your own calendar" with **Create an account**.
- [ ] Sign-ups open (Admin → **Sign-ups and invites**): shown.
- [ ] Sign-ups closed and Ada is an admin: shown.
- [ ] Sign-ups closed, Ada isn't an admin, and "Who can invite people?" is **Only admins**: hidden. The guest can still answer.

## 8. Registering from a link

- [ ] From a personal link: **Create an account** opens `/sign-up?invite=…`, says "{Ada} invited you to {instance}. Make your account below.", and the email is filled in with the guest's address and can't be changed.
- [ ] From a share link without an email: the email field starts empty.
- [ ] With SMTP set up, the new account is **not** verified: it gets "Check your email" and has to confirm the address before signing in. A poll link never proves an email.
- [ ] After signing in, the poll is under **Polls** (To answer while open), with the guest's answer kept and the name from the account.
- [ ] Ada's results show the person without the "guest" badge.
- [ ] The old guest link now shows the dead-link message.
- [ ] A second guest row with the same email in another poll stays a guest (it isn't claimed).

## 9. Finalized before registering

- [ ] Ada sets the time. The guest page says "{title} is set for {when}" with **Add to my calendar**, which downloads an `.ics`.
- [ ] The guest who ranked that time registers: the event copy appears in their first Homa calendar.
- [ ] A guest who didn't rank it registers: no copy.

## 10. Rate limits (optional)

- [ ] Guest routes allow 120 requests a minute per address, and joins 20 an hour. Past that, the join page says "Too many tries. Wait a little and try again."
- [ ] Behind a reverse proxy, set `HOMA_TRUSTED_PROXY=true` so the limit counts each client, not the proxy. Without it, every guest shares the proxy's address.

## 11. Farsi, RTL, dark mode and phone

- [ ] The language menu in the guest pages' header switches to Farsi: the guest page and join page are translated and mirror.
- [ ] The theme button switches to dark mode: the pages, the register card and the "guest" badge are readable.
- [ ] At phone width (about 375 px), the name step, ballot, results and join form fit without sideways scrolling of the page.

## Done

Note the branch and commit you tested, the date, and every failed line with its screenshot.
