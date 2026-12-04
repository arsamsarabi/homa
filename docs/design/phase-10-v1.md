# Phase 10: v1 release

Status: 10a to 10d built on `feat/v1`; 10e (sites) and 10f (release) follow.

Most of what the roadmap listed for v1 was already in place: self-hosting docs with upgrades, backup and restore; per-address limits on sign-in, poll guests, booking and CalDAV, and a per-key limit; email confirmation, on by default when SMTP is set (`HOMA_REQUIRE_EMAIL_VERIFICATION`); and a security policy. Phase 10 fills the gaps.

## 10a. Account deletion

Immediate, after proof, with a notice email. No grace period.

- **Self-service.** Better Auth's `POST /api/auth/delete-user`, turned on with `user.deleteUser.enabled`. A `hooks.before` on that path (`checkSelfDeletion`) refuses:
  - the only admin ("make someone else an admin first");
  - an account with a password, unless the request carries one (Better Auth then checks it);
  - an account without a password (passkey, OIDC), unless the session is under 10 minutes old.
  The checks run in `hooks.before` because Better Auth removes sessions and sign-in accounts before its user delete hook runs, so refusing there would leave half an account.
- **Admin.** Admin → **People** (`/admin?tab=users`) lists accounts with Better Auth's `admin.listUsers` and deletes with `admin.removeUser` after the admin types the email. Admins can't remove themselves (Better Auth), so this path never removes the last admin.
- **What goes.** Every table that points at `users` already cascades (`events.created_by_user_id` and `invites.used_by` set null). Before the row goes, `databaseHooks.user.delete.before` runs `prepareAccountDeletion`, which covers both paths:
  - upcoming bookings are cancelled through `cancelBooking`, so guests get the usual email;
  - `repo.detachParticipations` turns the person's places in other people's polls into nameless guests (no name, no email, link version 0, holds off), so the answers still count. No real guest lacks both a name and an email, so the API reports such a row as `deleted: true` and the web app names it "Deleted account". No migration.
- **After.** `databaseHooks.user.delete.after` logs it and, with SMTP, emails "Your Homa account was deleted" (English or Farsi).
- **Demo.** The demo guard already blocks `delete-user`; the Settings section hides on a demo instance.

## 10b. Email confirmation

Already built: `HOMA_REQUIRE_EMAIL_VERIFICATION` defaults to `true` when `HOMA_SMTP_URL` is set. Existing unconfirmed accounts get a fresh link when they sign in (`sendOnSignIn`), the setup admin and emailed invitees are confirmed at sign-up, and OIDC takes the provider's `email_verified`. Nothing to change.

## 10c. Hardening

- **General rate limit.** `HOMA_API_RATE_LIMIT` (default 600 a minute, `0` off) per client address on `/api`, `/mcp`, `/dav` and `/.well-known/caldav`, with `429` and `Retry-After: 60`. Fixed window in memory, like the guest limits. Requests made inside the process (MCP tools calling `/api`) have no address and aren't counted twice. CI sets it to `0`.
- **Security review** of auth, authorization on every route, the public routes, outbound requests, headers and logging. Fixed in this PR:
  - Better Auth's limiter read `X-Forwarded-For` as sent, so a client picked its own bucket. The HTTP app now sets `x-homa-client-ip` from `clientIp` (replacing any sent value) and Better Auth reads only that (`advanced.ipAddress.ipAddressHeaders`).
  - The 4-digit setup code had no overall cap; after 25 wrong guesses the gate locks until a restart.
  - `Bun.serve` takes bodies up to 8 MB (`maxRequestBodySize`) instead of Bun's 128 MB.
  - `hono/secure-headers` on every answer: `X-Frame-Options: DENY`, nosniff, `Referrer-Policy: no-referrer`; HSTS left to the proxy, CORP off so email clients can load the logo.
  - Changing an ntfy or Gotify server needs the token again.
  Accepted, with reasons: the CalDAV client keeps Basic auth on cross-host redirects (iCloud redirects to partition hosts, and the configured server already holds the password); one personal guest link racing several sign-ups while sign-ups are closed (share links already allow many by design); two last admins deleting themselves at the same instant.

## 10d. Docs

`operations.md` gains **Upgrading from 0.3 to 1.0**, **Check a backup** and **Deleting accounts**; `environment.md` documents `HOMA_API_RATE_LIMIT`; `SECURITY.md` supports the latest 1.x release; QA guide `docs/qa/phase-10-v1.md`.

## 10e. Sites (homa-infra)

A separate PR in `homa-infra`: the docs site and marketing site cover phases 7 to 9 (polls, routines, planning, search, API and MCP, booking, CalDAV) and account deletion, with launch copy.

## 10f. Release

A PR moves `[Unreleased]` to `[1.0.0-rc.1]` and pins `HOMA_VERSION`; the maintainer pushes the tag ([Releasing](../self-hosting/releasing.md)). After testing the release candidate, `v1.0.0` the same way.
