# Phase 7b: poll guests

Status: built, 2026-11-30. Builds on 7a ([phase-7-polls.md](./phase-7-polls.md)).

People who don't have a Homa account can answer a poll from a link. Afterwards Homa offers them an account, so the poll and its event stay with them.

## Decisions

Arsam chose 1 to 3 on 2026-11-30. The rest are calls made without him; any can be overturned.

1. **The register offer follows the invite rules.** A guest is offered an account when sign-ups are open, or when the organizer is allowed to create invites (an admin, or anyone if the instance allows it). Then the guest's link works as an invite. Otherwise the guest can still answer, but sees no register button. While sign-ups are closed, a share link from an organizer who may invite lets anyone with it make an account; turn it off when it's no longer needed.
2. **The guest types their own name.** The organizer only gives an email. On first open the guest enters a name before answering. Until then the guest is shown by the part of the email before the `@` (for example "sam").
3. **Two kinds of link.**
   - A **personal link** per guest the organizer adds by email. Homa emails it.
   - One **share link** per poll, which the organizer can turn on to post in a group chat. Anyone with it joins as a new guest by typing a name, and optionally an email.
4. **Guests are participants.** They sit in `poll_participants` beside members, so ranking, required, quorum, results and eligibility work unchanged. No shadow user accounts.
5. **Guests answer like members.** The same ranked ballot, but with no free/busy pre-fill (Homa has no calendar for them) and no holds.
6. **Guests see what members see.** Names and answers, as decision 11 in 7a. Guest emails are visible to the organizer only.
7. **Every personal link can be copied.** The organizer can copy any guest's personal link to send it another way. This also covers an instance with no SMTP set up: the editor says email isn't set up and offers the copy buttons instead.
8. **Emails follow the poll.** An invite when the poll opens (or when a guest is added to an open poll), "the time is set" on finalize with an `.ics` attached for guests who ranked the chosen time (the same rule as members' copies), and a notice on cancel. No deadline reminder emails in 7b.
9. **Registering turns the guest into a member.** The guest's participant row from the link gets the new account's user id and drops its guest fields, keeping its answers. Other guest rows with the same email are not claimed: a poll link doesn't prove the address (see 10). If the poll is already finalized and the guest ranked the chosen time, they get the event copy in their first Homa calendar, as a member would have.
10. **A poll link never proves an email.** The organizer or a share-link joiner types the address unchecked, so trusting it would let anyone make a verified account for someone else's address. The guest page pre-fills the guest's email on sign-up and a personal link requires that same address, but every new account goes through the normal email verification. (Changed on 2026-11-30 after review: the first version treated a personal link as proof.)

## Data model

Migration `0026_poll_guests`:

```
poll_participants
  user_id                 -- now nullable
  guest_email             -- text, lower-cased; null for members and share-link guests without one
  guest_name              -- text; null until the guest types it
  link_version            -- int; null for members. Bumped to kill a guest's link
  check: (user_id is not null) <> (link_version is not null)
  unique (poll_id, user_id)            -- kept; nulls don't clash
  unique (poll_id, guest_email)        -- one personal link per email per poll

polls
  join_version            -- int, nullable; the share link. Null means off.
```

- Links are signed, not stored: a personal link is `{participantId}.{link_version}.{sig}`, where `sig` is an HMAC-SHA256 of `guest:{participantId}:{link_version}` keyed from `BETTER_AUTH_SECRET`, base64url. The share link is `{pollId}.{join_version}.{sig}` over `join:{pollId}:{join_version}`. The version is in the link so it verifies before any lookup. The server can rebuild any link to copy or email it again, and checks one by recomputing the signature (constant-time compare).
- A personal link works until the poll is deleted, or 30 days after it is finalized or cancelled.
- **New link** bumps the version, so the old link stops working. On the share link, guests who already joined keep their personal links.
- Rotating `BETTER_AUTH_SECRET` kills every guest link. That is the same as for sessions, and fine.

## Lifecycle additions

- **Adding a guest.** In the editor, typing an email that matches no member offers "Invite sam@example.com by email". An email that belongs to a member adds that member instead.
- **Draft.** Guests are listed but not emailed.
- **Open.** Guests added before opening are emailed when it opens; guests added later are emailed on save.
- **Share link.** Only while the poll is open. Joining a closed, finalized or cancelled poll shows its state and no form.
- **Removing a guest.** The organizer can remove any guest, which deletes their answers and kills their link. The editor sends the removed guests in `removeGuests`; leaving a guest out of `people` keeps them.

## API

Organizer routes (signed in) extend 7a:

| Route | What |
| --- | --- |
| `POST /api/polls`, `PATCH /api/polls/{id}` | `people` accepts `{ email, required }` and `{ guestId, required }` beside `{ userId, required }`. A PATCH removes members it doesn't list, but never guests: it removes only the guest ids in `removeGuests`, so a guest who joins by the share link while the organizer edits isn't lost. A listed guest stays a guest even if an account has their email; an email with an account adds that member beside any guest with that email |
| `POST /api/polls/{id}/share-link` | Turn the share link on, or replace it (bumps `join_version`); returns the URL. Open polls only |
| `GET /api/polls/{id}/share-link` | The current share link, to copy |
| `DELETE /api/polls/{id}/share-link` | Turn it off |
| `GET /api/polls/{id}/participants/{pid}/link` | A guest's personal link, to copy (the same link that was emailed) |
| `POST /api/polls/{id}/participants/{pid}/link` | New link for a guest: the old one stops working; emails the new one |

Guest routes (no session; the token is the credential):

| Route | What |
| --- | --- |
| `GET /api/guest/polls/{token}` | The poll as this guest sees it, plus `canRegister` and `email` (personal links only) |
| `PUT /api/guest/polls/{token}/name` | `{ name }` |
| `PUT /api/guest/polls/{token}/answers` | `{ ranked, cannot }`, while open |
| `GET /api/guest/polls/{token}/event.ics` | After finalize |
| `GET /api/guest/join/{joinToken}` | `{ title, organizer, status }` for the join page; 404 for a bad, off or replaced link |
| `POST /api/guest/join/{joinToken}` | `{ name, email? }` → `{ token, emailed }`: the new personal link, and whether it was actually emailed (only when an email was given and the mail went out) |

- Unknown or expired tokens answer 404, the same as a poll you can't see.
- Guest routes are rate-limited per IP.
- Sign-up accepts a poll guest token in the existing invite header (`x-homa-invite`). The server tells the two apart, checks decision 1, and for a personal link requires the sign-up email to equal `guest_email`.

## Web

- **Editor.** The people search offers "Invite {email} by email" for a valid email with no match. Guests show an envelope badge, their email (organizer only), a **Copy link** button and the required switch. A **Share link** section has an on/off switch, **Copy** and **New link**. With no SMTP: a note "Email isn't set up on this Homa. Copy each link and send it yourself."
- **Guest page `/p/{token}`.** Public, outside the app shell, with the Homa header, language switch and theme. First open asks for a name. Then the poll's title, organizer, place, the ranked ballot and **Save my answer**. After saving, a card: "Keep this poll and its event in your own calendar" with **Create an account**, when `canRegister`. After finalize: the chosen time and **Add to my calendar** (`.ics`).
- **Join page `/p/join/{joinToken}`.** "Join {title}" and "{organizer} asks when you can do this", then name and optional email, then redirects to the new personal link. The page tells the guest to bookmark it, and that it was emailed only when the mail actually went out. A closed, finalized or cancelled poll shows its state and no form; a dead link says so.
- **Sign-up.** Opened from the guest page with the token, so the email is pre-filled and locked for personal links. After sign-up the poll is in **Polls**.
- **Results and lists.** Guests show their name with a small "guest" tag.

## Emails

| When | To | Subject |
| --- | --- | --- |
| Poll opens, or guest added while open | each guest with an email | "{organizer} asks: when can you do {title}?" |
| Share-link join with an email | that guest | "Your link for {title}" |
| Finalized | each guest with an email | "{title} is set: {when}", with `.ics` if they ranked that time |
| Cancelled | each guest with an email | "{title} was cancelled" |

They use the existing email layout (`apps/server/src/email/layout.ts`) and say who sent them and why. Their language follows the browser of the request that sends them (its `Accept-Language`, falling back to the instance default), not the organizer's language setting: the organizer's browser for invites, finalize and cancel, the joiner's own browser for "Your link for {title}".

## Limits

- Guests count toward the 100 participants per poll, share-link joins included.
- Guest names: 1 to 80 characters.
- Share-link joins: at most 20 per IP per hour per poll.

## Tests

- **Server:**
  - Links: signature check, a tampered or wrong-version link 404s, expiry, New link kills the old one, copy returns the emailed link.
  - Guest answers count in results and quorum; answers only while open.
  - Share link: join creates a participant, the cap holds, off and replaced links 404.
  - Registering: allowed and refused per decision 1 (open sign-ups, closed with an inviting organizer, closed without one); a personal link needs its own email; the guest row becomes the member's; other guest rows with that email are not claimed; a finalized poll gives the copy.
  - Emails through the fake SMTP: invite on open, `.ics` only for those who ranked the time, cancel notice.
- **Web:** the guest page (name step, ballot, register card shown and hidden, finalized view), the join page, the editor's guest rows and share link.
- **E2e:** Ada turns on the share link; a guest context joins with a name, answers and creates an account; the poll is in their Polls.

## Delivery

One pull request on `feat/polls-guests`, with the CHANGELOG entry and a QA doc (`docs/qa/phase-7b-poll-guests.md`).

## Open questions

1. Should share-link guests with no email be able to come back on another device? 7b: only through their bookmarked link.
