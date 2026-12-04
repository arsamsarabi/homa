# QA: API keys, REST docs and MCP (phase 9b)

A hand test of API keys: you make a key in Settings → Developer, scripts use it on the REST API, and AI assistants use it on the MCP server at `/mcp`. The design is in [phase-9-platform.md](../design/phase-9-platform.md#9b-api-keys-rest-docs-mcp); the user guide is [api-and-mcp.md](../guides/api-and-mcp.md).

## Before you start

- Run the dev stack on the branch you're testing and open `http://localhost:5181`. Confirm `GET /api/ready` answers.
- Have a terminal with `curl`, and a few events and tasks this week. In the commands below, `$HOMA` is `http://localhost:5181` and `$KEY` is the key you copied.
- Section 5 needs [Claude Code](https://docs.anthropic.com/en/docs/claude-code) installed. Skip it if you don't have it.

Tick each line as you go. Note anything odd next to it, with a screenshot.

## 1. Settings → Developer

- [ ] Settings has a **Developer** tab with **API keys**, links to **API reference** and **How to connect**, and "No API keys yet."
- [ ] **Create key** opens a drawer: Name, **Read** (ticked) and **Write**, and Expires (Never, 30 days, 90 days, a year).
- [ ] **Create key** is disabled with no name or no scope.
- [ ] After creating, the key shows once with **Copy** and "Copy this key now. Homa won't show it again." Copy says "Key copied".
- [ ] On plain http from another machine (no clipboard), Copy selects the key and says to copy it by hand.
- [ ] Closing and reopening the drawer starts empty; the key is gone.
- [ ] The list shows the name, the key's first characters, scope badges, created, "Never used" and the expiry.
- [ ] **Revoke** asks first ("Anything using this key stops working at once."); **Revoke key** removes it.
- [ ] App passwords (9d) are not in this list.

## 2. REST with a key

- [ ] `curl -H "Authorization: Bearer $KEY" "$HOMA/api/calendars"` with a Read key gives 200 and your calendars.
- [ ] After that call, the key's row says "Last used" today.
- [ ] A POST with a Read key (`curl -X POST -H "Authorization: Bearer $KEY" -H 'content-type: application/json' -d '{"name":"x"}' $HOMA/api/calendars`) gives 403.
- [ ] A Read key may `POST /api/availability` and `POST /api/plan/preview` (they only read).
- [ ] A Write key may create, change and delete an event.
- [ ] No key reaches `/api/auth/…`, `/api/admin/…` or `/api/api-keys` (403).
- [ ] A made-up key, a revoked key and an expired key each give 401.
- [ ] A key of a banned account gives 401.
- [ ] More than 300 requests in a minute with one key gives 429.
- [ ] With no `Authorization` header, the browser session works as before.

## 3. REST docs

- [ ] `$HOMA/api/openapi.json` loads without signing in and names the `bearerAuth` scheme.
- [ ] `$HOMA/api/docs` shows the API reference (Scalar). Its intro says how to send a key.
- [ ] "Try it" with a key in the auth box calls the API and shows the answer.

## 4. MCP over HTTP

- [ ] A POST to `$HOMA/mcp` with no key gives 401; with an app password (`dav` key) gives 403.
- [ ] `curl -X POST "$HOMA/mcp" -H "Authorization: Bearer $KEY" -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'` lists the tools: list_events, find_free_time, create_event, update_event, delete_event, list_tasks, create_task, complete_task, list_routines, mark_session, plan_tasks, confirm_plan and search.

## 5. Claude Code

- [ ] Add the server: `claude mcp add --transport http homa $HOMA/mcp --header "Authorization: Bearer $KEY"` (the guide has the same command).
- [ ] `/mcp` in Claude Code shows **homa** as connected. With a wrong key it shows as failing.
- [ ] "What's on my calendar this week?" calls `list_events` and matches the app.
- [ ] "Find me an hour free tomorrow afternoon" calls `find_free_time` and gives free times only.
- [ ] With a Write key, "Add lunch with Sara tomorrow at 1pm" creates the event; it shows in the app.
- [ ] With a Read key, the same ask is refused with a tool error, and nothing is created.
- [ ] "Mark today's gym session done" calls `mark_session`; the routine's page shows it done.
- [ ] "Plan my tasks for this week" calls `plan_tasks` and shows a proposal without writing; confirming calls `confirm_plan` and the blocks appear.
- [ ] "Search for dentist" calls `search` and gives the same hits as the palette.

## 6. Behind a proxy

- [ ] On a deployment behind a reverse proxy, `/mcp` passes the `Authorization` header and streams (see the self-hosting environment page).
