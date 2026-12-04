# API keys, the REST API and MCP

Homa has a REST API, which the web app uses too, and an MCP server so AI assistants can read and change your calendar, tasks and routines. Both sign in with an API key.

## Make a key

1. Open **Settings → Developer**.
2. Choose **Create key**. Give it a name you'll recognise later, such as "Laptop scripts".
3. Pick its scopes:
   - **Read**: look at your data (every `GET`, plus finding free time and previewing a plan).
   - **Write**: also create, change and delete your data.
4. Pick when it expires: never, or after 30, 90 or 365 days.
5. Copy the key. Homa shows it only once; if you lose it, revoke it and make another.

The list shows each key's name, its first characters, scopes, when it was made, when it was last used and when it expires. **Revoke** stops a key at once.

What a key can't do, whatever its scopes:

- Reach sign-in, your account, sessions, passkeys or two-factor settings (`/api/auth/…`).
- Reach the admin routes (`/api/admin/…`).
- Make, list or revoke keys (`/api/api-keys`).
- See anyone else's data beyond what they share with you.

Each key may make 300 requests a minute; past that it gets `429 Too many requests`. A key stops working if its owner is banned.

## Use the REST API

Send the key in the `Authorization` header:

```sh
curl -H "Authorization: Bearer homa_…" "https://cal.example.com/api/occurrences?from=2030-03-01T00:00:00Z&to=2030-03-08T00:00:00Z"
```

- The API reference is at `https://<your Homa>/api/docs`, and the OpenAPI document at `/api/openapi.json`. Neither needs a key.
- A key that isn't allowed to do something gets `403`. An unknown, revoked or expired key gets `401`.
- Errors are JSON: `{ "error": "…" }`.

## Connect an AI assistant (MCP)

Homa's MCP server is at `https://<your Homa>/mcp` (Streamable HTTP). Use a **read** key to let an assistant only look, or a **write** key to let it make changes too.

### Tools

| Tool | What it does | Needs write |
| --- | --- | --- |
| `list_events(from, to)` | Event occurrences in a range, from your calendars and shared ones | |
| `find_free_time(from, to, minutes, people?)` | Gaps when you, and the people listed by user id, are all free | |
| `create_event`, `update_event`, `delete_event` | Change events (default calendar: your first own one) | Yes |
| `list_tasks(completed?)` | Your open tasks, or recently completed ones | |
| `create_task`, `complete_task` | Add a task, tick one off | Yes |
| `list_routines` | Your routines, each with its next session | |
| `mark_session(id, done \| skipped)` | Mark a routine session | Yes |
| `plan_tasks(from, to, taskIds?)` | Preview time blocks for your due tasks; changes nothing | |
| `confirm_plan(blocks, calendarId?)` | Book the blocks as events | Yes |
| `search(q)` | Find your events, tasks and routines | |

A read key calling a write tool gets an error saying the key is read-only.

### Claude Code

```sh
claude mcp add --transport http homa https://cal.example.com/mcp \
  --header "Authorization: Bearer homa_…"
```

Run `/mcp` in Claude Code to check that it connects. `claude mcp add` doesn't check the key, so a mistyped key only shows up there.

### Claude Desktop and other clients

Any MCP client that can call a Streamable HTTP server and send a custom `Authorization` header works: give it the `/mcp` address and the header above.

Clients that only start local (stdio) servers can reach Homa through a bridge such as [`mcp-remote`](https://www.npmjs.com/package/mcp-remote). For Claude Desktop, that is an entry in `claude_desktop_config.json` like this:

```json
{
  "mcpServers": {
    "homa": {
      "command": "npx",
      "args": ["mcp-remote", "https://cal.example.com/mcp", "--header", "Authorization: Bearer ${HOMA_KEY}"],
      "env": { "HOMA_KEY": "homa_…" }
    }
  }
}
```

Check your client's own documentation for how it adds remote servers; this changes often.

## Self-hosting

Behind a reverse proxy, forward `/mcp` as well as `/api`, and pass the `Authorization` header through. See [Environment](../self-hosting/environment.md).
