# Changelog

Changes go under `[Unreleased]`. Every release moves them into a new `## [x.y.z] - YYYY-MM-DD` section, which becomes the GitHub Release notes (see [Releasing](self-hosting/releasing.md)). Changes that need people running Homa to do something on upgrade go under `### Breaking`, with the steps to take.

## [Unreleased]

On an instance with paid plans, Settings has a **Plan** tab to buy Pro or Family, manage or switch the plan and share a Family plan's seats. Parts a free account doesn't have now say so and link to it. Self-hosted instances without billing see no change.

Homa can now run paid plans for a shared, hosted instance: set `HOMA_BILLING=true` with a way to pay (Stripe Managed Payments or RevenueCat) and free accounts get limits, with Pro and Family above them. `HOMA_PRIVATE_DIRECTORY=true` stops people who aren’t linked to each other from seeing one another. Both are off by default, so a self-hosted Homa is unchanged.

## [1.6.3] - 2027-01-02

The native mobile app can sign in to Homa again: the server accepts the app's `homa://` origin and sends the bearer token it needs for API requests.

The one-click templates for TrueNAS, CasaOS, Umbrel and YunoHost install 1.6.2 (Unraid already follows `latest`).

## [1.6.2] - 2026-12-15

While the app loads, a Homa light or dark splash plays instead of a blank screen.

## [1.6.1] - 2026-12-14

The one-click templates for TrueNAS, CasaOS, Umbrel and YunoHost install 1.6.0 (Unraid already follows `latest`).

Notification rows keep snooze and done fully visible: the time line truncates, and the two actions stay in their own column.

On a phone the calendar keeps Today, the date and the view on screen. Calendars and Quick add become buttons, New event is a plus, and week columns scroll sideways so event titles stay readable. Month cells show event marks instead of squeezed titles. Settings and Admin tabs stay on one row and scroll sideways.

## [1.6.0] - 2026-12-14

A yearly event can repeat on the Jalali, Hebrew, Korean or Indian calendar. The event keeps that calendar if you later change or turn off your second calendar, and connected calendars get the coming dates rather than a Gregorian yearly rule.

Settings → General has **Appearance**: you pick Homa, Citron, Ember, Catppuccin, Frappé, or Gruvbox in light or dark from a searchable list, and that palette stays on your account. A saved **System** preference becomes Homa light or dark from this device once. The account menu no longer has a light/dark switch.

After you mark a routine session or a task done, Homa asks **How did it go?** You can skip the note; the item stays done. You can add, edit or clear it later. Session notes show to anyone who can see the event details, and stay off free/busy. Task notes stay with you.

The current-time line on day, week and work week now runs across every visible day, is 1px on the other days, and is 3px on today.

Click the date between the previous and next buttons to open a calendar and jump to a day. **Go to date** in the command palette opens the same calendar. The command palette also has **New event**, **Routines**, **Booking**, and each Settings tab.

Settings puts each titled section in its own paper. Work week is a row of day boxes, and Second calendar is a searchable list.

**Follow someone** no longer lists everyone on this Homa. Search by name or email, then follow a match.

The account menu's first group now includes **Reminders**, and **Plan your tasks** sits in that same group. Tasks, Routines, Polls, Booking and Reminders share one page frame: the trail, the title, and the main action.

Secondary text and placeholders stay readable on every palette. On a dark palette, the current page and other light fills keep readable text. Corners use the same radius. The account menu's **Language** control is a searchable list.

Events, polls and booking types can look up a place, show a map, and use **Open in maps** to open it in Apple Maps, Google Maps or OpenStreetMap. Typing a location without picking a suggestion still saves the name. Picking a suggestion leaves the event open, and a map that can draw is not replaced by **Couldn't load the map.** Checked day and calendar chips keep readable text on a light fill.

Operators can point place search and map tiles at another Photon or tile server with `HOMA_GEOCODER_URL` and `HOMA_MAP_TILE_URL`. Both are optional and default to Photon and OpenFreeMap.

The one-click templates for TrueNAS, CasaOS, Umbrel and YunoHost install 1.5.0 (Unraid already follows `latest`).


## [1.5.0] - 2026-12-06

Date fields have a calendar button that picks the date in your second calendar, such as Jalali, Hebrew, Indian or Korean, with the Gregorian day under each day (#180).

The one-click templates for TrueNAS, CasaOS, Umbrel and YunoHost install 1.4.0 (Unraid already follows `latest`).

## [1.4.0] - 2026-12-06

Quick add reads ranges in the second calendar, such as "Trip 3-7 Kislev" or "Chuseok 8월 14일-16일". Date fields in the event editor, task time blocks, the plan's custom range and polls show the date in your second calendar under the field.

The one-click templates for TrueNAS, CasaOS, Umbrel and YunoHost install 1.3.0 (Unraid already follows `latest`).

## [1.3.0] - 2026-12-05

Six more second calendars in **Settings → Second calendar**: Hebrew (with Jewish holidays), Korean (with Seollal and Chuseok), Indian national, and Japanese era, Taiwan (Minguo) and Thai Buddhist years. A new choice, **Second calendar dates in**, writes them in your language or the calendar's own script. Quick add, on the calendar and the Tasks page, reads dates in Hebrew, Indian national and Korean too, such as "Party 25 Kislev" or "Chuseok 8월 15일".

Reloading the page during the welcome carries on from the same step instead of starting over. A development build no longer shows an update badge in the Admin footer.

The one-click templates for TrueNAS, CasaOS, Umbrel and YunoHost install 1.2.0 (Unraid already follows `latest`).

## [1.2.0] - 2026-12-05

The Admin page has a footer with the running version. When a newer Homa release is out, a badge there (**Patch**, **New features**, **Major** or **Breaking**) opens its release notes. The server checks GitHub at most every 6 hours; `HOMA_UPDATE_CHECK=false` turns it off.

**Plan your tasks** moved from the calendar toolbar and the Tasks page into the account menu.

The one-click templates for TrueNAS, CasaOS, Umbrel and YunoHost install 1.1.0 (Unraid already follows `latest`).

## [1.1.0] - 2026-12-05

New accounts get a short step-by-step welcome instead of one long settings page: **You** (home time zone, first day of the week and second calendar), **Sharing** (who sees when you're busy, with free/busy suggested) and **Calendars**, where you can connect the calendars you already use or choose **Skip for now**. The admin gets the same steps at the end of first-run setup, so setup and onboarding ask the same questions in the same words. Working days, the default reminder and shortcut hints keep their defaults and stay in Settings. Accounts created by single sign-on now land in the welcome too, instead of skipping it.

The one-click templates for TrueNAS, CasaOS, Umbrel and YunoHost install 1.0.0 (Unraid already follows `latest`).

Events Homa writes as iCalendar now include the time zone's definition (a `VTIMEZONE`), as the standard asks, so strict calendar apps place them at the right time, including across clock changes. This covers events pushed to CalDAV calendars, Homa's own CalDAV server, booking confirmations and poll invitations. For a repeating event the definition follows the zone's yearly rule; in the few zones whose clock changes follow no yearly rule (such as Cairo, Havana and Gaza), it lists the next ten years of changes.

If two people finish first-run setup at the same moment, only the first becomes the admin; the other gets an ordinary account.

Calendar feeds, CalDAV accounts, notification channels and browser push now connect to the exact address Homa checked, so a server can't pass the private-network check and then point the request at your own network (DNS rebinding).

**Public holidays** adds Canada (federal holidays and each province and territory), Germany and the US.

## [1.0.0] - 2026-12-04

The first stable release. It includes everything in [1.0.0-rc.1](https://github.com/arsamsarabi/homa/releases/tag/v1.0.0-rc.1), plus:

Tasks, Routines, Polls and Booking moved from icons in the top bar into the account menu, under **Go to**. The menu now starts with your name and email, marks the page you're on, and switches the theme and the language with two toggles. Every form opens in the same side panel (full screen on phones), with an icon and title at the top and Cancel and the main action at the bottom; the buttons stay in view while a long form scrolls, and a failed save shows its reason just above them. **Plan your tasks** opens in a wide side panel with a step bar instead of a full-screen window. Confirmations such as removing a calendar or deleting an account share one small dialog, and booking types now ask before discarding unsaved changes. The quick event editor gained **Cancel**. Web only: no API change and no migration.

## [1.0.0-rc.1] - 2026-12-04

Polls for finding a time together, under **Polls** in the top bar. An organizer proposes times, picks people (some required) and optionally a quorum and a deadline. Everyone puts the times they can make in order and the rest under "Can't make it", starting from their own calendars, and the organizer picks the time: it becomes an event in their calendar and in everyone's who ranked it. The poll fixes the event's time and place; title and description changes reach everyone's copy. **Suggest times** finds times when the required people are free, and tentative holds keep a poll's times busy while it's open. In a poll's editor, a week grid hatches when people are busy, and clicking a free half hour adds a time there. On the ballot you can drag times into order and between the groups, with the mouse or the keyboard (Space, arrows, Space). Holds show in every view: week and day, agenda, and month as dashed "Tentative: …" chips. Migration `0025_polls` adds `polls`, `poll_slots`, `poll_participants`, `poll_answers` and `poll_events`, plus `notifications.poll_id` and `poll_event`; `Occurrence` gains `pollId`, `Notification` gains `pollId` and the `poll` kind, availability counts holds as busy and takes `exceptPollId` to leave one poll's holds out.

Polls can include people without an account: add them by email ("Invite {email} by email" in the people search) or turn on a **Share link**, they answer from the link, and can then make an account to keep the poll. Each guest has **Copy link** and **New link** in the editor, and guests get emails when the poll opens, when the time is set (with an `.ics` if they ranked it) and when it's cancelled. A poll link never proves an email address, so accounts made from one still confirm their email as usual. While sign-ups are closed, a share link from an organizer who may invite lets anyone with it make an account: admins, turn share links off when they're no longer needed. Migration `0026_poll_guests` makes `poll_participants.user_id` nullable and adds `guest_email`, `guest_name`, `link_version` and `polls.join_version`; the public guest routes live under `/api/guest/`.

Polls can ask about a trip ("any 4 nights in August") or a window ("2 hours sometime in March"): people paint the days or half-hours they're free, maybe or can't, and Homa ranks the trips or times that fit (migration `0027_poll_modes`). Pick **Times**, **Trip** or **Window** at the top of the poll editor. On the poll, choose a level, then click or drag over the grid; **Mark the rest free** fills every day or half-hour you haven't marked, and days busy in your calendar start as can't. The results list the best trips or times with who's free, maybe, can't or hasn't said, and the organizer's **Pick** turns one into an all-day event for a trip or a timed event for a window, in the calendars of everyone who is free or maybe. Window times read in the poll's zone, which the hint names, and daily hours are half-hour choices up to 24:00. **Save my answer** stays off until you've marked a cell. Guests paint from their link too. `Poll` gains `mode`, `window`, `trip`, `day`, `marks`, `candidates`, `finalStart` and `finalEnd`, `PollSummary` gains `mode` and `finalEnd`, the prefill gains `cells`, and `PUT /api/polls/{id}/marks` and `PUT /api/guest/polls/{token}/marks` are new.

Polls now have **Best times**, **Calendar** and **People** tabs, and the open tab is in the address, so a link opens the same view. Calendar is a heatmap of how many can come, with your own events drawn in (guests don't get that layer), and clicking a cell lists who is free, maybe, can't or hasn't answered, with **Pick** for the organizer. People has one row per person, required people first, and an Everyone row that marks where everyone needed can come. Each person has their own colour with their initials, the same in every view, and a legend under the tabs highlights one person. **Show** on a row in Best times outlines that trip, time or slot in Calendar and People. Web only: no API change and no migration.

You can follow a person to see everything of theirs you're allowed to see. Follow someone from **Follow someone** in Settings → People, or from a "Shared by" card in Settings → Calendars; they appear under **People** in the Calendars filter with a show/hide toggle, and **Actions** there has **Get feed link** (a private `.ics` link for Apple Calendar, Google Calendar and the like, refreshed hourly, with **Make a new link** and **Turn off link**) and **Unfollow**. Free/busy shows as "Busy" and details show titles, exactly as far as your access goes: if they lower your level, the layer and the feed change on the next load. Settings → Sharing now has the sharing default (moved from General), a level per person (None, Free/busy or Details) that covers all their calendars including new ones (a grant on one calendar still wins), and **Who follows you**, where removing a follower also stops their feed link. A banned person's feed links stop working, and a banned person can't be followed. Migration `0028_follows` adds `person_grants` and `follows`. Feed links are built from `HOMA_URL`, so it must be an address the subscribing app can reach; Google Calendar fetches from the internet.

Routines are things you do a few times a week, like the gym, and Homa finds time for each session. Open **Routines** in the top bar and press **New routine**: a title, the length of a session, **Sessions a week**, the days, a **Time of day** (any, morning, afternoon, evening or your own hours), a calendar and **Ask me after each session**. Homa places the sessions as events in your free time, around your other events and their travel time, and says "Couldn't fit N sessions this week" when there's no room. It tops up the coming weeks every day. A routine's page shows **This week**, the streaks, and **Upcoming sessions** and **Past sessions** with **Done** and **Skip** (pressing one again reopens the session); the calendar's event card for a session has the same buttons. Move a session in Homa and it stays moved; delete it and Homa asks whether to **Find another time** or **Just skip it**; delete or move it in a synced calendar app and it counts as skipped. After a session ends, the nudge asks whether you did it, by every channel you've set up (in the app, email, ntfy, Gotify, webhook and push, with buttons where the channel has them). Email and push links, such as `/r/{token}/done` and `/r/{token}/skip`, are built from `HOMA_URL`, so it must be an address your phone can reach; opening one shows a page that confirms the choice, so link scanners don't act on it. You can pause, archive, re-place or delete a routine; archiving removes its upcoming sessions, and unarchiving places them again. Routines go in your own calendars only, not ones shared with you, and a session can't repeat. Deleting a session that has already ended doesn't ask about another time, and a done one stays done. Migration `0029_routines` adds `routines` and `routine_runs`, plus `events.routine_id` and `notifications.routine_run_id`.

Plan your tasks: a wizard that finds time for the tasks you haven't scheduled. Press **Plan** on the Tasks page or the calendar toolbar, or use **Plan your tasks** in the command palette. Pick today, this week, this month or custom dates, set the hours you plan in and which days (**Remember these hours** keeps them), tick the tasks, and check the proposed times on a preview calendar. Move a task 15 minutes earlier or later, place it by hand, or drop it, then choose one of your own calendars and **Add to calendar**. Every confirmed time becomes the task's time block, all or none, and a retry can't double-book. Tasks that already have a block are left out unless you turn on **Re-plan tasks that already have a block**, which moves only blocks in your own calendars. Tasks now have an optional **Estimate** (15 minutes to 4 hours, 30 minutes when empty) in the task drawer and the wizard. Settings → General → Planning holds your planning hours and **Suggest tasks without a due date when planning**, which offers undated tasks for the free time left over. Migration `0030_plan` adds `tasks.estimate_minutes`, `users.planning_hours`, `users.plan_suggest_undated` and the `plan_confirmations` table.

Search your events, tasks and routines. Type in the command palette (⌘K or Ctrl K) and results show as you type, grouped as **Events**, **Tasks** and **Routines**; **Search for “…”** opens the **Search** page (`/search?q=…`), which filters by type. Each word matches the start of a word ("dent" finds "Dentist"), a small typo in a title still matches, and Persian works the same way. Picking a result opens the event in the day view with its editor open, the task in the task drawer, or the routine's page. Events on calendars shared with you at Details or higher are found by title only; free/busy calendars are never searched. The open task is now in the address (`/tasks?task=…`). Migration `0031_search` enables the `pg_trgm` extension and adds generated `search` columns with full-text and trigram indexes on `events`, `tasks` and `routines`; `GET /api/search` is new.

API keys, API docs and an MCP server for AI assistants. Settings → **Developer** lists your keys with their scopes, when they were made, last used and expire; **Create key** takes a name, **Read** and/or **Write**, and an expiry (never, 30, 90 or 365 days), and shows the key once with **Copy**; **Revoke** stops it at once. Send a key as `Authorization: Bearer <key>` on `/api/*`: a read key may `GET` (and `POST /api/availability` and `/api/plan/preview`, which only read), a write key may also change your data, and no key reaches `/api/auth/*`, `/api/admin/*` or `/api/api-keys`. Unknown, revoked and expired keys and a banned person's keys get 401; each key may make 300 requests a minute. The API reference is at `/api/docs` (served by Homa itself, with no CDN) and the OpenAPI document at `/api/openapi.json`, both public. `/mcp` is a Streamable HTTP MCP server with tools for events, free time, tasks, routines, planning and search; write tools need a write key. See `docs/guides/api-and-mcp.md` for connecting Claude Code and other clients. Behind a proxy that forwards only some paths, forward `/mcp` too. Migration `0032_api_keys` adds the `apikeys` table; `GET`/`POST /api/api-keys` and `DELETE /api/api-keys/{id}` are new.

Booking pages: a public link where people book time with you. Open **Booking** in the top bar and press **New booking type**: a title, the link name, the length (15 minutes to 4 hours), a description, the hours and days people can book (your planning hours to start with), free time before and after, the minimum notice (4 hours to start with), how many days ahead (30), the calendar bookings go to (one of your own), **Ask me to approve** and **On**. Each type has **Copy link** for `/b/{username}/{slug}`, a page that needs no sign-in: guests pick a day in a month view, then a time shown in their own time zone (which they can change), then give a name, an email and an optional note. It offers only times when all your calendars, routine sessions, poll holds and other bookings are free, and never shows what is busy. A booking goes straight into your calendar as "{type} with {name}", and both of you get an email with an `.ics`; the guest's has a cancel link. With **Ask me to approve**, the booking waits as a tentative block in your calendar, the guest gets "Requested", and you get an email with **Approve** and **Decline** and a notification (Decline asks before it acts; if the time has filled since, Approve says so and the request stays waiting for you to decline it); a request nobody answers lapses after 48 hours (the new `bookings.expire` job) and the guest is told. **Upcoming bookings** on the Booking page has **Approve** and **Decline** for requests and **Cancel booking** for the rest. A booking type with upcoming bookings can't be deleted until they're cancelled, so every guest is told. Guests' emails never repeat their note. Everyone gets a username for these links, from their name or email (Settings → General → **Username** changes it). The public routes are rate-limited per address and per booking type. Migration `0033_booking` adds `users.username` (filled in for existing accounts), `booking_types` and `bookings`.

Homa is a CalDAV server: Apple Calendar, Thunderbird, DAVx⁵ and other calendar apps can show and change your own calendars. Settings → Developer → **Connect a calendar app** shows the server address (`<your Homa>/dav/`) and your user name (your email; your username works too), makes an **app password** (an API key that only reaches `/dav`, shown once with **Copy**, listed and revoked there instead of under API keys), and has short steps for each app. Apps find the server from `/.well-known/caldav`. Only your own native calendars are served, never shared or synced ones, and read-only ones stay read-only. Events keep their repeats, moved occurrences and reminders; changes from an app go through the same rules as in Homa, so a routine session still can't repeat and a poll's event keeps its time and place. **Also sync my tasks** (off by default) adds a **Tasks** list for Apple Reminders and other task apps: title, notes, due, done, priority, subtasks, project and tags, and repeat travel both ways where the app supports them. Objects keep the file names apps give them. Read and write keys don't work as app passwords, and 10 wrong sign-ins for one user name from one address block that user name there for 15 minutes (100 for any user names block the address). Behind a proxy that forwards only some paths, forward `/dav` and `/.well-known/caldav` too, with every method (`PROPFIND`, `REPORT` and the rest) and the `Authorization` header. Migration `0034_dav` adds `dav_changes` and `dav_task_changes` (a change log kept by triggers, filled in for existing events and tasks) and `users.dav_tasks`; `Settings` gains `davTasks`.

`HOMA_TRUSTED_PROXY` is new and optional (default `false`). If Homa sits behind a reverse proxy that appends `X-Forwarded-For`, set `HOMA_TRUSTED_PROXY=true` so the poll guest rate limits key on the real client address. Nothing to do otherwise. The Umbrel template sets it.

Reminders, travel time and repeat share one picker. Each opens a list of presets and a row for your own value, such as "Every [3] [weeks]", "[2] [hours] before" or "[45] [minutes]" of travel, with a preview before you press **Set** or **Add**. Repeat can now be every N minutes, hours, days, weeks, months or years, and weekly rules can pick their weekdays ("Every 2 weeks on Mon and Wed"), in the event editor and the Reminders page; tasks repeat by the day or longer. On Outlook calendars a repeat by the minute or hour stays in Homa, since Outlook can't store it, and the field says so. Quick add names its repeats the same way ("Every week on Mon and Wed"). Travel time takes any length up to 24 hours. Rules the picker can't build stay as they are and show as "Custom rule". Repeating events no longer stop showing after their first 10,000 occurrences, so a daily event from decades ago and an hourly one both reach today: expansion starts near the dates asked for, and rules with more than 5,000 occurrences cache a window from a day ago instead of everything from their start. Migration `0024_dense_repeat_cache` adds `events.expanded_from`.

On a demo instance, the note about the shared account and nightly reset is now a centered welcome dialog when someone signs in, instead of a box in the corner of every page. It closes with **Got it**, Esc or the close button, and comes back on the next sign-in.

Sharing follow-ups. Events show who added them, as "Added by {name}" on the event block, the read-only card and the editor, when that's someone other than you (older, synced and imported events don't say). You can pick your own color for a calendar shared with you under Settings → Calendars, and only you see it. People who sign up from your invite join your "Invited" circle, which is created when needed. Migration `0020_shared_calendar_followups` adds `events.created_by_user_id` and `shared_calendar_prefs.color`; `Occurrence` gains `createdBy`.

Settings is split into tabs: **General**, **Calendars**, **Notifications**, **People**, **Security** and **Import and export**. The open tab is in the address (`/settings?tab=calendars`), so links and the Google and Microsoft connect flows land on the right one.

The Settings tabs run down the side on wider screens, and pages other than the calendar are wider. The instance settings moved from Settings to their own **Admin** page, reached from the account menu, with tabs for **General**, **Sign-ups and invites** and **Single sign-on** (`/admin?tab=…`). First-run setup has a **Back** button on the steps after the admin account is created.

Keyboard shortcut hints: the calendar toolbar shows each button's key, such as **C** beside **New event**, **T** beside **Today**, **Q** in quick add and a key for each view, plus tooltips on the arrows. Turn them off with **Show keyboard shortcut hints** in Settings → General. They don't show on touch-only devices. Migration `0021_shortcut_hints` adds `users.show_shortcut_hints` (default on), and `Settings` gains `showShortcutHints`.

Breadcrumbs replace the "Back to the calendar" link: Settings, Admin and Reminders show a trail such as **Calendar › Settings › People**, and each step but the last is a link.

Settings → Calendars is one list of cards: **Homa calendars** first, then one card per connected account or calendar link, then one per person sharing calendars with you (**Shared by {name}**), each with its calendars' colors, show or hide, and editing for your own. A single **Add calendar** button asks where the calendar is (Google Calendar, Outlook or Microsoft 365, iCloud, Fastmail, Nextcloud, another CalDAV server, a calendar link or public holidays) and opens the right form. **Choose calendars**, **Sync now** and **Remove** moved into each connection's ⋯ menu, and a failed action shows its error in that card.

The tab names down the side of Settings and Admin line up at the start instead of being centered.

The notification bell opens a panel under it (a sheet from the bottom on phones) instead of a full-height drawer. Notifications are split into **New** and **Earlier**, with an icon for an event, a task or a reminder and a time such as "Starts in 10 minutes", and the new ones keep their dot until you close the panel. Clicking one opens its day in the calendar, today's tasks or the reminders page. Each has a snooze menu and **Done** (**Complete task** for a task), and **Clear all** empties the panel without completing tasks. A reminder that fires while Homa is open also shows a toast. `POST /api/notifications/clear` is new.

Travel time on events: a timed event can have a **Travel time** before it (5 minutes to 2 hours) in the editor. The day and week views draw it as a dashed block with a car icon above the event, such as "30 min travel time", and the agenda and event details show it too. Travel time counts as busy in availability. It syncs both ways with iCloud, so travel time set in Apple Calendar shows in Homa and the other way round. On Google, Microsoft and other CalDAV servers it stays in Homa (the field says "Only in Homa, not synced"), and all-day events can't have it. Migration `0022_travel_time` adds `events.travel_minutes`; `Event`, `EventInput`, `EventPatch` and `Occurrence` gain `travelMinutes`, and `Connection` gains `syncsTravel`. Migration `0023_icloud_travel_repull` makes the next sync download iCloud events again, so events synced before this release get their travel time.

The notification panel starts with "Yesterday" and not "yesterday", and opening it no longer shows a focus ring on **Clear all**.

Moving or deleting an event right after creating it, before the save has finished, no longer fails with an error. The change waits for the new event's id.

Fixed: in the day and week views, events, tentative holds, task blocks, routine sessions and the open event's placeholder that overlap in time now sit side by side in their own lanes instead of on top of each other. Text is clipped to its block, very short events show only their title on one line, and a short block no longer covers the start of the next one. The planning wizard's preview lays out busy time and proposed blocks the same way.

Delete your account in Settings → Security → **Delete account**: the dialog lists what goes and asks for your password (passkey and single sign-on accounts delete within 10 minutes of signing in). Your calendars, events, tasks, routines, reminders, polls you organize, booking pages, API keys and shares are deleted; guests with upcoming bookings get a cancellation email, and your answers in other people's polls stay as "Deleted account". The only admin can't delete their own account. Admins have a new **People** tab on the Admin page listing every account, where they can delete one after typing its email address. With email set up, a deleted account's address gets a notice. `POST /api/auth/delete-user` is on; `PollParticipant` gains `deleted`.

A general rate limit: one address may send 600 requests a minute to `/api`, `/mcp` and `/dav`, and gets `429` with `Retry-After` past that. `HOMA_API_RATE_LIMIT` changes the number, and `0` turns it off. Behind a reverse proxy, set `HOMA_TRUSTED_PROXY=true`, or every client shares the proxy's address and its budget.

Security fixes from the v1 review. Sign-in, sign-up and password limits now count the client address Homa resolves (the connection's, or with `HOMA_TRUSTED_PROXY=true` the proxy's last `X-Forwarded-For` entry) instead of an `X-Forwarded-For` header a client could set itself, so changing that header no longer gets around them. The first-run setup code stops taking guesses after 25 wrong tries in all, until Homa restarts. Request bodies are capped at 8 MB before any route reads them. Every answer sends `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff` and `Referrer-Policy: no-referrer`, so Homa can't be framed by another site. Changing an ntfy or Gotify channel's server now needs its token again ("Enter the token again when you change the server"), so a saved token never goes to a new server.

The self-hosting docs gain **Upgrading from 0.3 to 1.0**, **Check a backup** (restoring a dump into a scratch database) and **Deleting accounts**, and the security policy now covers the latest release.

## [0.3.0] - 2026-11-27

Settings → Security explains when adding or removing a passkey needs a recent sign-in (Better Auth's `SESSION_NOT_FRESH`), with a button to sign out and back in, instead of showing "Session is not fresh".

OIDC single sign-on and passkeys (phase 6d). Set `HOMA_OIDC_ISSUER`, `HOMA_OIDC_CLIENT_ID` and `HOMA_OIDC_CLIENT_SECRET` together (or none) for one OpenID Connect provider; optional `HOMA_OIDC_NAME` labels the sign-in button (default SSO). The redirect URI is `${HOMA_URL}/api/auth/callback/oidc`. `GET /api/instance` includes `oidc: { name, redirectUri } | null`; the admin page shows status and the URI read-only. Passkeys use `@better-auth/passkey` (no new env vars): Settings → Security lists, adds and removes them, and sign-in offers a passkey when WebAuthn is available. Migration `0019_passkeys` adds the `passkeys` table. See `docs/self-hosting/sign-in.md`.

Availability API (phase 6c). `POST /api/availability` returns permission-aware free/busy for up to 50 people over at most 92 days: the caller’s own calendars all count (hidden ones too); for anyone else only calendars at freebusy+ count, with `shared: false` when none do. Busy intervals are clipped, merged and sorted, with no titles or calendar ids; all-day events do not count. Pure helpers live in `@homa/core/availability`. Phase 7 polls will call this; no web UI here.

Sharing UI (phase 6b). The calendar filter groups shared calendars under “Shared by …”; free/busy occurrences show as Busy (striped) with a small read-only card; read opens details with the owner’s name; edit opens the editor. The event form’s calendar picker lists your calendars and those shared at edit, grouped by owner. Settings has a Sharing default (`sharingPreset`), onboarding saves the visibility choice, and each owned calendar’s drawer has a Sharing section for the default and person/circle grants.

Calendar grant checks on the API (phase 6b). `accessibleCalendars` / `calendarAccess` resolve effective access; `GET /api/calendars` returns own then shared calendars with `access` and `owner`, and a shared calendar's `hidden` is the viewer's pref. Occurrences include shared calendars at freebusy+ (titles stripped at freebusy); event read needs read+, writes need edit (same owner when moving); reminders and import stay owner-only; export stays own rows. `GET|PUT /api/calendars/{id}/grants` replaces the grant set and `defaultAccess` (owner only). Settings expose `sharingPreset`.

Calendar grants foundation (phase 6b). Migration `0018_calendar_grants` adds `calendar_grants`, `shared_calendar_prefs`, `calendars.default_access` and `users.sharing_preset` (existing accounts stay `private`). Grant resolution (`resolveAccess` in `@homa/core`) follows owner → person grant → highest circle grant → calendar default → owner preset.

Calendar UX. Work week (Mon–Fri) in the view dropdown; day and week views scroll so now sits mid-viewport; the month grid fills the available height; draft event titles update as you type and no longer shift month layout; the calendar always uses the home time zone from Settings (toolbar zone picker removed). Esc, overlay click and Close ask before discarding unsaved form edits; event reminders take an amount and unit as well as chips; saves and deletes update the UI immediately and toast on success or failure. Friendly runtime-error and 404 pages.

Invites and circles (phase 6a). Under Settings → People, an admin creates invite links: each works once, for 7 days, and can be for one address only; with email set up, Homa emails it, and signing up from the emailed link confirms the address. An invite gets past closed sign-ups, so "closed" now means invite-only. A new instance setting says whether only admins or everyone can invite (admins by default). Everyone can see the other people on the instance (`GET /api/people`) and group them into circles, which only their owner sees; circles are what calendars will be shared with in 6b. Migration `0015_people` adds the `invites`, `circles` and `circle_members` tables and `instance_settings.invites`.
One-click templates for home servers, in `deploy/templates/`: an Unraid template, a Compose file for TrueNAS 24.10 and later, a CasaOS app, an umbrelOS app package and a YunoHost package skeleton, each with a page in `docs/self-hosting/`. None has been tried on the real platform yet; the QA issues ask for help with that.
Demo mode for a public demo instance. With `HOMA_DEMO=true` the server seeds a shared demo account with made-up calendars, recurring events, tasks, projects and reminders around today (a few in Farsi), fills in its sign-in on the sign-in page, and shows a note on every page that the demo resets every night. Sign-up, account changes, connected calendars, notification channels, web push and instance settings answer `403`, and the server won't start in demo mode with email or Google or Microsoft set up. `bun apps/server/src/demo-reset.ts` wipes every account and seeds again, for a nightly job. `GET /api/instance` has a new `demo` field (null except on a demo). See `docs/self-hosting/demo.md`. No migration.


## [0.2.0] - 2026-11-22

Email confirmation and password reset. On a server with email set up (`HOMA_SMTP_URL` and `HOMA_MAIL_FROM`), new accounts confirm their address from a link before they can sign in, and "Forgot password?" on the sign-in page emails a reset link that works once, for 1 hour. Both emails are in English or Farsi. `HOMA_REQUIRE_EMAIL_VERIFICATION=false` turns confirmation off; `true` without email stops the server at startup. Without email, the sign-in page says to ask the admin, who can set a password with `bun apps/server/src/auth/set-password.ts <email>` in the `api` container. Migration `0014_verify_existing_users` marks every existing account confirmed.

`GET /api/ready` answers `200` only when the database answers and its migrations are applied, and `503` with the reason otherwise. The image's health check now uses it; point uptime monitors at it. `/api/health` stays a liveness check.

Reminder emails now use the same branded layout as the account emails, in English or Farsi, light or dark. The button opens the event's day in the calendar, the Tasks page or the Reminders page, and a note says how to change email reminders under Settings → Notification channels. The plain-text part stays, with the same link.

The CalDAV account drawer has presets for mailbox.org, Posteo and Zoho Calendar, each with its server address and an app password hint, and the calendar filter names those accounts after their service. Thanks to @nguyenmaimyan for the first outside contribution (#62).

Sign-up refused because sign-ups are closed or the setup code is wrong now answers `400` instead of `403`, with the same message.

Upgrading: nothing to do. Existing accounts stay confirmed and nobody is signed out. With email set up, people who sign up from now on must confirm their address first.

## [0.1.0] - 2026-11-22

The first release, and the first published image: `ghcr.io/arsamsarabi/homa`, for linux/amd64 and linux/arm64, signed with cosign. Compose now pulls it instead of building from source; set `HOMA_VERSION` in `deploy/docker/.env` to pin a version (see `docs/self-hosting/operations.md`). `HOMA_IMAGE` is gone. `/api/health` reports the version.

Notification channels. Under Settings → Notification channels, people can also get reminders by email, on ntfy, on Gotify, or as a signed webhook (JSON with an `X-Homa-Signature` HMAC-SHA256 header). Each channel picks event reminders, standalone reminders or both, has a "Send test" button, and shows its last error when it keeps failing. Email needs `HOMA_SMTP_URL` and `HOMA_MAIL_FROM`, and goes only to the account's own address. ntfy, Gotify and webhook channels need `HOMA_ENCRYPTION_KEY`, and their addresses must be public https unless `HOMA_NOTIFY_ALLOW_PRIVATE_NETWORKS=true`. Migration `0011_notification_channels` adds the `notification_channels` table.

Reminders. Events can have up to five reminders ("10 minutes before", "1 day before"), for every occurrence; new timed events start with a default reminder (10 minutes, changeable in Settings, or none). Standalone reminders, optionally repeating, live on a new Reminders page. Due reminders appear in a bell in the header, with snooze (5, 10 or 30 minutes, 1 hour, tomorrow) and done, and as web push notifications in browsers that turn push on (Settings → Notifications on this device). Reminders sync as `VALARM`s with CalDAV and `.ics` files, with Google's reminders, and with Outlook (which keeps only one). Reminders on read-only calendars stay in Homa. The worker must run to send them. Web push keys are generated on first start unless `HOMA_VAPID_PUBLIC_KEY` and `HOMA_VAPID_PRIVATE_KEY` are set; set `HOMA_VAPID_SUBJECT` for Safari and iOS. Migration `0010_reminders` adds the `reminders`, `notifications`, `notification_deliveries` and `push_subscriptions` tables, `users.default_reminder_minutes` and the VAPID key columns.

Quick add: type one line such as "Dentist tue 3pm 45m", "Holiday 3-7 Dec", "Team sync every Monday 10am" or "جلسه فردا ساعت ۳ عصر" in the field under the calendar toolbar (press Q to focus it). A preview shows the date, time, length, repeat and calendar; Enter creates the event in the calendar you last created one in, and Shift+Enter (or "More options") opens the full editor filled in. English and Farsi, including Persian digits and Jalali dates like "۱۵ آذر". No migration.

Microsoft accounts (Outlook.com, Microsoft 365) can be connected and synced both ways, once the instance has its own Entra ID app: set `HOMA_MICROSOFT_CLIENT_ID` and `HOMA_MICROSOFT_CLIENT_SECRET` (see `docs/self-hosting/microsoft.md`). Without them nothing changes.

A connected calendar deleted on Google or the CalDAV server (or no longer shared with the account) no longer fails its connection's sync: Settings → Connected calendars says which one went, lists it in Choose calendars as deleted, and offers to remove it from Homa. Migration `0009_calendar_remote_missing` adds `calendars.remote_missing`.

The self-hosting guide `docs/self-hosting/docker.md` is now `docs/self-hosting/quick-start.md`, with settings in `environment.md` and reverse proxy, upgrades and backups in `operations.md`.

Task reminders and time blocks. A task with a due date can have reminders (minutes before its due time, or before 09:00 on a date-only due); they arrive in the bell, by push and through channels, and Done on one completes the task. Channels get a third kind, task reminders, which existing channels that take standalone reminders get automatically. The task drawer can block time for the task on a calendar: an ordinary event linked to the task, struck through once the task is done. Migration `0013_task_reminders_and_blocks` adds `reminders.task_id`, `notifications.task_id` and `tasks.scheduled_event_id`.

Import from Todoist. Settings → Import from Todoist takes the CSV files Todoist exports per project (or every file from a Pro backup ZIP): each becomes a project, with subtasks, priorities, labels as tags, descriptions and comments as notes, and due dates read like quick add. A date it can't read is kept in the notes. Importing again adds only what is new. No migration.

Tasks. A Tasks page (the checklist icon in the header) has an Inbox, Today (with overdue tasks), Upcoming, Completed, and a list per project and per tag. Tasks have notes, a due date with an optional time, priority, tags and one level of subtasks; a repeating task moves to its next due date when completed. The field at the top of each list reads dates like the calendar's quick add ("Buy milk tomorrow"). Tasks, projects and tags are in the JSON export. Migration `0012_tasks` adds the `projects`, `tags`, `tasks` and `task_tags` tables.
