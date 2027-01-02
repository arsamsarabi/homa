# Environment variables

Homa is configured with environment variables only. With Docker Compose, put them in `deploy/docker/.env`; in development, put them in `.env.local` at the repository root (start from [`.env.example`](../../.env.example)). The server checks every value when it starts and refuses to start with a list of what is wrong.

**Required** marks a variable the server won't start without. An empty value counts as unset.

## Core

| Variable | Default | Meaning |
| --- | --- | --- |
| `DATABASE_URL` | Set by Compose | **Required.** The Postgres connection string. Compose builds it from `POSTGRES_PASSWORD`; set it yourself only when you run the server without Compose |
| `HOMA_URL` | `http://localhost:3000` | The address people use to reach Homa. Sign-ins from any other origin are refused, and the Google and Microsoft redirect URIs are built from it, so set it to your real address behind a reverse proxy. See [Reverse proxy](./operations.md#reverse-proxy) |
| `HOMA_ROLE` | `all` | `api` (HTTP only), `worker` (background jobs only) or `all` (both in one process). Compose runs one service per role. See [Roles](./operations.md#roles) |
| `PORT` | `3000` | The port the server listens on inside the container |
| `HOMA_VERSION` | Set in the image | The version reported by `/api/health` and the OpenAPI document. Release images set it to their version; images you build yourself and development report `0.0.0` |
| `HOMA_DEMO` | `false` | `true` runs a public demo: a seeded shared account, a nightly reset command, and nothing sent out. Not for normal use. See [Demo mode](./demo.md) |
| `HOMA_UPDATE_CHECK` | `true` | The server asks GitHub for newer Homa releases, at most every 6 hours, and admins see an update badge in the Admin page's footer. Only the server contacts GitHub, never people's browsers. `false` turns the check off; the demo never checks |
| `HOMA_WEB_DIR` | Set in the image | The built web app to serve, relative to the working directory. Unset in development, where Vite serves it |
| `HOMA_GEOCODER_URL` | `https://photon.komoot.io` | Photon (or a compatible geocoder) used for place search and looking up a saved location. Optional. Local Compose development runs a British Islands Photon and sets this to `http://photon:2322` unless you override it; a normal install keeps the public default |
| `HOMA_MAP_TILE_URL` | `https://tiles.openfreemap.org` | OpenFreeMap origin, or a full MapLibre style URL. Optional. Tiles are fetched by the server, so browsers never need a map API key |

## Auth

| Variable | Default | Meaning |
| --- | --- | --- |
| `BETTER_AUTH_SECRET` | (none) | **Required.** Signs sessions and tokens. At least 32 characters (`openssl rand -base64 32`). Keep it secret and don't change it, or everyone is signed out |
| `HOMA_AUTH_RATE_LIMIT` | `true` | Per-address limits on sign-in and sign-up attempts. Leave it on; `false` is for automated tests that sign up several accounts within seconds |
| `HOMA_API_RATE_LIMIT` | `600` | Requests a minute one address may send to `/api`, `/mcp` and `/dav`; more answer `429`. Behind a reverse proxy, set `HOMA_TRUSTED_PROXY=true` so each client counts on its own. `0` turns it off |
| `HOMA_TRUSTED_PROXY` | `false` | Set `true` when Homa sits behind a reverse proxy that appends the client's address to `X-Forwarded-For` (nginx's `$proxy_add_x_forwarded_for`). Poll guest rate limits then use the last address in that header; otherwise they use the connection's address. Leave it `false` when clients reach Homa directly, or they could pick their own address |
| `HOMA_REQUIRE_EMAIL_VERIFICATION` | `true` with email, else `false` | New accounts confirm their email address before they can sign in. Defaults to `true` when `HOMA_SMTP_URL` is set. `true` without `HOMA_SMTP_URL` stops the server at startup. See [Accounts and passwords](./operations.md#accounts-and-passwords) |
| `HOMA_SETUP_CODE` | Random | Pins the 4-digit first-run setup code instead of a random one printed in the log. For automated tests only; leave it unset in production |


## Single sign-on (OIDC)

| Variable | Default | Meaning |
| --- | --- | --- |
| `HOMA_OIDC_ISSUER`, `HOMA_OIDC_CLIENT_ID`, `HOMA_OIDC_CLIENT_SECRET` | (unset) | One OpenID Connect provider for sign-in. Set all three or none; the server won't start with only some. Issuer is the URL Homa reads `/.well-known/openid-configuration` from. The redirect URI to register is `${HOMA_URL}/api/auth/callback/oidc`, with scopes `openid email profile`. See [Sign-in](./sign-in.md) |
| `HOMA_OIDC_NAME` | `SSO` | The sign-in button label ("Sign in with …"). Only used when the three secrets above are set |

Passkeys need no variables: they use `HOMA_URL`'s host and origin, and the instance name.

Feed links for followed people (`/feeds/<token>.ics`) are built from `HOMA_URL` too. The app that subscribes has to reach that address: Apple Calendar from the phone or Mac that subscribes, Google Calendar from Google's servers, so Google needs a public HTTPS address. Behind a reverse proxy, set `HOMA_URL` to the public address, and see `HOMA_TRUSTED_PROXY` so the feed's rate limit keys on the real client. Without it, behind a proxy, all feed fetches share one IP bucket.

The MCP server for AI assistants is at `/mcp` and the API docs at `/api/docs` (see [API keys and MCP](../guides/api-and-mcp.md)). Like `/feeds`, `/mcp` lives outside `/api`, so a proxy that only forwards some paths must forward `/mcp` as well. It must pass the `Authorization` header through unchanged, since an API key is the only credential `/mcp` takes. Replies are plain JSON (no long-lived streams), so the proxy needs no special buffering or timeout settings.

Calendar apps connect over CalDAV at `/dav/`, and find it from `/.well-known/caldav`, which redirects there (see Settings → Developer → Connect a calendar app). Both live outside `/api`, so a proxy that only forwards some paths must forward `/dav` and `/.well-known/caldav` too. The proxy must pass every HTTP method through, not just GET and POST: calendar apps use `OPTIONS`, `PROPFIND`, `REPORT`, `PUT`, `DELETE` and `PROPPATCH`. It must pass the `Authorization` header through unchanged (an app password over HTTP Basic), and the `Depth`, `If-Match` and `If-None-Match` headers. Serve it over HTTPS: Basic auth sends the app password with every request, and Apple Calendar and DAVx⁵ expect HTTPS. Set `HOMA_TRUSTED_PROXY` so failed sign-ins are counted per real client address.

## Sync and connected calendars

| Variable | Default | Meaning |
| --- | --- | --- |
| `HOMA_ENCRYPTION_KEY` | (unset) | **Required once anyone adds a connected calendar.** Encrypts connected calendars' saved details (feed URLs, CalDAV app passwords, Google and Microsoft tokens) at rest. 32 bytes, base64: `openssl rand -base64 32`. Once there are connections the server won't start without it. Back it up with the database: changing or losing it means removing and adding every connected calendar again |
| `HOMA_SYNC_INTERVAL_MINUTES` | `30` | How often each connected calendar is synced, 5 to 1440. The worker checks every 5 minutes; local changes to CalDAV, Google and Microsoft calendars are pushed within about a minute either way |
| `HOMA_SYNC_ALLOW_PRIVATE_NETWORKS` | `false` | Lets people subscribe to feeds and connect CalDAV servers on loopback and private networks (a Radicale or Nextcloud on your LAN). Off by default, so a feed URL can't make the server reach its own network or a cloud metadata address |

## Google

| Variable | Default | Meaning |
| --- | --- | --- |
| `HOMA_GOOGLE_CLIENT_ID`, `HOMA_GOOGLE_CLIENT_SECRET` | (unset) | Your own Google OAuth client, so people can connect Google Calendar accounts. Set both or neither; without them the Google option is hidden. Needs `HOMA_ENCRYPTION_KEY`, and the client's redirect URI must be `${HOMA_URL}/api/connections/google/callback`. See [Google Calendar](./google.md) |

## Microsoft

| Variable | Default | Meaning |
| --- | --- | --- |
| `HOMA_MICROSOFT_CLIENT_ID`, `HOMA_MICROSOFT_CLIENT_SECRET` | (unset) | Your own Microsoft Entra ID app, so people can connect Outlook.com and Microsoft 365 calendars. Set both or neither; without them the Outlook option is hidden. Needs `HOMA_ENCRYPTION_KEY`, and the app's redirect URI must be `${HOMA_URL}/api/connections/microsoft/callback`. The secret expires (at most 24 months): renew it before then. See [Microsoft](./microsoft.md) |

## Reminders and web push

| Variable | Default | Meaning |
| --- | --- | --- |
| `HOMA_VAPID_PUBLIC_KEY`, `HOMA_VAPID_PRIVATE_KEY` | (unset) | The web push keys reminders are sent with, as `bunx web-push generate-vapid-keys` prints them. Set both or neither. Without them the first process that starts generates a pair and keeps it in the database, so it survives restarts and restores. Changing them makes every browser turn push on again |
| `HOMA_VAPID_SUBJECT` | `HOMA_URL` if https, else `mailto:admin@localhost` | A `mailto:` or `https:` address push services can contact about this server. Apple's push service refuses `localhost` addresses, so set it for Safari and iOS |
| `HOMA_NOTIFY_ALLOW_PRIVATE_NETWORKS` | `false` | Lets notification addresses (browser push services, and people's ntfy, Gotify and webhook channels) be plain `http` and on loopback, private and link-local networks, for an ntfy or Gotify on your LAN. Off by default, so a user-supplied address can't make the server reach its own network or a cloud metadata address. Push and public ntfy work without it |
| `HOMA_SMTP_URL`, `HOMA_MAIL_FROM` | (unset) | The SMTP server Homa sends email through (`smtp://user:pass@host:587` with STARTTLS, or `smtps://user:pass@host:465`) and the sender (`Homa <homa@example.com>`): email reminders, address confirmation and password reset links. Set both or neither; without them email isn't offered and forgotten passwords are reset on the server (see [Accounts and passwords](./operations.md#accounts-and-passwords)). See [Notifications](./notifications.md) |

## Paid plans (hosted instances)

Leave all of these unset on your own Homa: everything is unlimited.

| Variable | Default | Meaning |
| --- | --- | --- |
| `HOMA_BILLING` | `false` | Free accounts get limits; needs the Stripe or RevenueCat values |
| `HOMA_PRIVATE_DIRECTORY` | `false` | For strangers sharing an instance: you see only people linked to you, and find others by their exact email |
| `HOMA_STRIPE_SECRET_KEY`, `HOMA_STRIPE_WEBHOOK_SECRET` | | Stripe Managed Payments. Point a webhook at `${HOMA_URL}/api/billing/webhooks/stripe` for `customer.subscription.*` and `checkout.session.completed` |
| `HOMA_STRIPE_PRICE_PRO_MONTH`, `_PRO_YEAR`, `_FAMILY_MONTH`, `_FAMILY_YEAR` | | The four price ids. Set all six Stripe values or none |
| `HOMA_REVENUECAT_SECRET_KEY`, `HOMA_REVENUECAT_WEBHOOK_AUTH` | | App store purchases. The webhook goes to `${HOMA_URL}/api/billing/webhooks/revenuecat` and sends the second value as `Authorization` (it can't start with `Bearer`) |
| `HOMA_REVENUECAT_SANDBOX_USERS` | | User ids whose test purchases count, comma-separated |

## Quick add

Quick add has no settings: the parser runs in the browser.

## Docker Compose only

These are read by [`deploy/docker/compose.yaml`](../../deploy/docker/compose.yaml), not by the server.

| Variable | Default | Meaning |
| --- | --- | --- |
| `POSTGRES_PASSWORD` | `homa` | The database password. Set it before the first start; changing it later needs the same change inside Postgres |
| `HOMA_PORT` | `3000` | The port published on the host. `127.0.0.1:3000` publishes it on loopback only, for a reverse proxy on the same machine |
| `HOMA_VERSION` | `latest` | The release of `ghcr.io/arsamsarabi/homa` to pull and run, such as `0.1.0`. Pin one; see [Upgrades](./operations.md#upgrades). The container reports the version baked into its image, not this value |
