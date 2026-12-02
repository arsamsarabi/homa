# Phase 7g: following a person's availability

Status: built, 2026-12-02. Builds on 6b (grants) and 6c (availability) in [phase-6-sharing.md](./phase-6-sharing.md).

Today, each calendar someone shares with you shows up in your views on its own. 7g lets you **follow a person**: everything of theirs you're allowed to see becomes one layer in Homa, and one private feed link you can subscribe to in another calendar app. It also adds a **per-person sharing level**, so you can show everything to one person and only free/busy to another, without setting it calendar by calendar.

## Decisions

Arsam chose 1 to 4 on 2026-12-02. The rest are calls made without him; any can be overturned.

1. **Both an overlay and a feed.** Following someone gives you a person layer in Homa's views and a private ICS link for Apple Calendar, Google Calendar and the like.
2. **No approval, but people can see their followers.** Anyone who can see at least your free/busy can follow you without asking. Settings → Sharing lists **Who follows you**, and you can remove a follower, which also stops their feed link.
3. **One feed link per followed person.** Each arrives as its own calendar in the other app, with its own colour and toggle, and can be revoked on its own.
4. **A per-person sharing level.** In Settings → Sharing you can set a level for a person: None, Free/busy or Details. It covers all your calendars, including new ones. A grant on a single calendar still overrides it.
5. **Following never widens access.** The layer and the feed show exactly what your access to each of their calendars allows, checked on every read. If they lower your level, the layer and the feed change on the next load or fetch. If you lose all access, the follow stays, but the layer and the feed come back empty.
6. **Feeds are read-only VEVENTs, not VFREEBUSY.** Apple and Google don't subscribe to free/busy objects. At free/busy, each block is an event titled "Busy" (translated by the follower's language), with `CLASS:PRIVATE`. At Details, it has the title and location, as `GET /api/occurrences` gives at `read`. Descriptions never go into a feed.
7. **Feed window**: 30 days back to 180 days ahead, all-day events included, expanded with the same occurrence reader as the views.

## Per-person sharing level

- **New table `person_grants`**: `owner_id`, `grantee_id` (both cascade), `level` in `none`, `freebusy`, `read`. Primary key on the pair. `edit` stays per calendar only, as in 6b decision 10.
- **Resolution order** (6b decision 9, with one new step):
  1. The owner.
  2. A grant to the person on this calendar.
  3. **The owner's per-person level for this person (new).**
  4. The highest grant to any of the owner's circles the person is in.
  5. The calendar's own default.
  6. The owner's sharing preset.

  The first that is set wins. A person-level `none` beats a circle grant, as a person grant of `none` does today.
- `accessibleCalendars` gains the step in its one SQL query, so every read path picks it up without other changes.
- **UI**: Settings → Sharing gets a **People** list: add a person, pick a level, remove. The per-calendar Share dialog still works and says when it overrides a person's level.

## Following

- **New table `follows`**: `follower_id`, `followee_id` (both cascade), `feed_token_hash` (unique, nullable until a link is made), `created_at`. Primary key on the pair.
- **Who can follow**: anyone with at least `freebusy` on at least one of the person's calendars at the time of following. Following someone you can't see is a 404, so following can't be used to check what people share.
- **The layer in Homa**:
  - The calendar sidebar gets a **People** section with one row per person you follow. Each row has their colour, a show/hide toggle and an **Unfollow** menu item.
  - A followed person's shared calendars are grouped under their row instead of listed one by one.
  - Blocks draw as 6b draws shared events: striped "Busy" at free/busy, the title at Details.
- **Where to follow**:
  - A **Follow** button on a person's card in People.
  - **Follow** on a shared calendar's menu.

## The feed

- `POST /api/follows/{personId}/feed` makes or replaces the link and returns its URL once. Only a SHA-256 hash of the token is stored. `DELETE` turns it off.
- `GET /feeds/{token}.ics` takes no login.
  - It returns an iCalendar with `X-WR-CALNAME` "{name} (Homa)" and a `REFRESH-INTERVAL` of one hour.
  - It works out the follower's access live on every fetch.
  - An unknown or revoked token gets a 404.
  - It is rate-limited per token and per IP, with the same limiter as sign-in.
- **Revocation**: the link dies when the follower unfollows, makes a new link, or deletes their account; or when the followee removes them as a follower or deletes their account.
- The response has `Cache-Control: private, max-age=300`, and the expanded result is cached for 5 minutes per token, so polling apps don't recompute it.

## Who follows you

- Settings → Sharing → **Who follows you** lists each follower, their effective level and when they started following.
- **Remove** deletes the follow and its feed. They can follow again later, if they can still see you. To stop that, set their level to None.
- No notifications in 7g.

## API

- `GET /api/follows` lists the people you follow, with whether a feed link exists.
- `PUT /api/follows/{personId}` and `DELETE /api/follows/{personId}` follow and unfollow.
- `POST` and `DELETE /api/follows/{personId}/feed` make and remove the feed link.
- `GET /api/followers` lists who follows you. `DELETE /api/followers/{personId}` removes a follower.
- `GET /api/person-grants`, `PUT /api/person-grants/{personId}` and `DELETE /api/person-grants/{personId}` manage per-person levels.
- `GET /api/calendars` adds `followed: boolean` to shared calendars' owners, so the sidebar can group them.

## Tests

- **Server, with a DB:**
  - The resolution order with the new step: a person level beats a circle grant; a calendar grant beats the person level; person `none` hides calendars.
  - A follow needs access.
  - The feed shows the right fields at each level and changes when the level drops.
  - The feed is a 404 after unfollow, follower removal, a new link, or account deletion.
  - Rate limiting.
- **Web:**
  - The People section in the sidebar, follow and unfollow, the feed link dialog (copy link, make a new link).
  - Settings → Sharing: per-person levels and Who follows you.
- **E2e (`@smoke`):** Bob shares free/busy. Ada follows Bob and sees Bob's layer, then makes a feed link and fetches it, and gets an `.ics` with a "Busy" event. Bob removes Ada as a follower, and the link returns 404.

## Deviations from the spec

Where the built UI differs from the text above:

- **Follow lives in Settings → People** under **Follow someone**, and on the **Shared by {name}** cards in Settings → Calendars. There is no person card to put a button on.
- **The "sidebar" is the Calendars filter** (the toolbar's **Calendars** button). The **People** group, toggles, **Get feed link** and **Unfollow** are there.
- **"Busy" uses the instance default language**, not the follower's: a feed fetch has no signed-in user, so the title can't follow the follower's language.
- **Settings → Sharing also holds the sharing default** (the preset), moved from General so all sharing controls sit in one tab. Setup still asks for it on its own step.

## Delivery

One PR on `feat/follow-availability`, containing:

- migration `0028_follows`, with `person_grants` and `follows`;
- a CHANGELOG entry;
- `docs/qa/phase-7g-follow-availability.md`;
- an update to `docs/self-hosting` noting that feed URLs need `HOMA_URL` to be reachable from the other app.

## Open questions

1. Should a followee be told when someone starts following them (in-app or by email)? 7g only lists followers.
