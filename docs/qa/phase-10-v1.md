# QA: v1 hardening (phase 10)

A hand test of account deletion and the general rate limit. The design is in [phase-10-v1.md](../design/phase-10-v1.md).

## Before you start

- Run the dev stack on the branch you're testing and open `http://localhost:5181`. Confirm `GET /api/ready` answers.
- **Ada** is the only admin. Make **Bob** (a password account) and **Cara**. Bob has a booking type with an upcoming booking from a guest, and Bob answered a poll Ada organizes.
- Email: Mailpit (`http://localhost:8025`) catches mail when `HOMA_SMTP_URL` is set. Without it, skip the lines marked **needs SMTP**.

Tick each line as you go. Note anything odd next to it, with a screenshot.

## 1. Deleting your own account (Settings → Security)

- [ ] Under the passkeys there's **Delete account** with "Delete your Homa account and everything in it. This cannot be undone." and a **Delete account…** button.
- [ ] As Ada (only admin), confirming with the right password says "You're the only admin of this Homa. Make someone else an admin before you delete your account." Nothing is deleted.
- [ ] As Bob, the dialog lists what goes (calendars and the rest, shares, booking pages and guests told, polls and "Deleted account") and "You can't undo this."
- [ ] **Delete my account** is disabled until a password is typed. A wrong password shows an error and nothing is deleted.
- [ ] The right password deletes the account, says "Your account was deleted." and lands on sign-in. Signing in as Bob fails.
- [ ] **needs SMTP**: the booking's guest gets a cancellation email; Bob's address gets "Your Homa account was deleted".
- [ ] Ada's poll still counts Bob's answer, under "Deleted account", in Best times, Calendar and People.
- [ ] A passkey-only account (no password): the dialog says it works within 10 minutes of signing in. After 10 minutes, it says to sign in again and offers **Sign out and sign in again**.
- [ ] Farsi: the section and dialog read right to left with Farsi text.

## 2. Admin → People

- [ ] The Admin page has a **People** tab (`/admin?tab=users`) listing name (with an **Admin** badge), email and join date for every account.
- [ ] Your own row has no **Delete**.
- [ ] **Delete** on Cara asks to type her email; **Delete account** stays disabled until it matches (any letter case).
- [ ] Deleting says "cara@… was deleted." and the row goes. Cara can't sign in.
- [ ] As a non-admin, `/admin?tab=users` isn't reachable.

## 3. General rate limit

- [ ] With `HOMA_API_RATE_LIMIT=5` and the stack restarted, the 6th `curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3000/api/health` within a minute answers `429` with `Retry-After: 60`. A minute later it answers `200` again.
- [ ] `/dav/` and `/mcp` count against the same limit.
- [ ] With `HOMA_API_RATE_LIMIT=0`, there is no limit. Put the default back afterwards.

## 4. Docs

- [ ] `docs/self-hosting/operations.md`: **Upgrading from 0.3 to 1.0**, **Check a backup** (run its commands against a fresh dump: no errors, counts match) and **Deleting accounts** read right.
- [ ] `docs/self-hosting/environment.md` lists `HOMA_API_RATE_LIMIT`.
