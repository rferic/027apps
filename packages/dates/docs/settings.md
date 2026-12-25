# Dates settings

| Key | Type | Default | Meaning |
|---|---|---|---|
| `default_reminder_value` | int (1–365) | `1` | Default offset value for a new reminder. |
| `default_reminder_unit` | string (select) | `days` | Default offset unit: `hours` or `days`. |
| `max_reminders` | int (1–10) | `5` | Maximum reminders per event. |

None of the settings is secret or public. The event timezone lives on each
event (`tz`), captured from the instance timezone at creation time.


## Google Calendar OAuth client (env-first, Core settings fallback)

The Google OAuth client belongs to the deployment/instance, not to the module
settings category. Resolution is centralized in
`packages/dates/src/google/config.ts` and follows this precedence:

1. **Deployment environment variables** — `GOOGLE_CLIENT_ID` and
   `GOOGLE_CLIENT_SECRET`. Managed deployments (staging and production) set
   them once per environment in Vercel; each user only clicks **Connect
   Google Calendar** in the PWA, and nothing is configured in the panel. When
   both are non-empty they win over the stored settings.
2. **Core settings fallback (self-hosted)** — the encrypted settings
   `integrations.google_client_id` (non-secret string) and
   `integrations.google_client_secret` (secret, encrypted with
   `SETTINGS_ENCRYPTION_KEY`), editable only by a `super_admin` under Panel →
   Settings → Integrations. Deployment environment variables override them:

Partial configuration is never treated as configured: if only one of
`GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` is set, or only one stored setting
exists, the client resolves as not configured and the health check reports
`google_oauth_client_partial`. The environment pair is authoritative whenever
either variable is non-empty, so a partial environment pair does not silently
fall back to stored settings. Credential values are never returned by any API,
log or page: `/api/v1/dates/google/status` reports only the boolean
`configured`, the exact redirect URI and the caller's safe connection view.
When the client is not configured the PWA shows a neutral "Google Calendar is
not available on this instance." notice.

### Managed deployment env vars (staging and production)

Set the pair in Vercel → Project → Settings → Environment Variables, then
redeploy the affected environment so it picks up the new values:

| Variable | Scope | Type | Meaning |
|---|---|---|---|
| `GOOGLE_CLIENT_ID` | Preview (staging) and Production | Plain | Web client ID from Google Cloud Console. |
| `GOOGLE_CLIENT_SECRET` | Preview (staging) and Production | Sensitive | Client secret of the web client. |

This repository assigns the long-lived `staging` branch to Vercel's **Preview**
environment and `main` to **Production**. Use one web client per environment
(recommended) or one client with both redirect URIs registered. A running
deployment does not see newly added variables until it is redeployed.

### Exact redirect URI

Register this exact URI in the Google Cloud web client (the status endpoint
also exposes it for the current origin):

```
<instance origin>/api/v1/dates/google/callback
```

`<instance origin>` is `instance.public_url` when configured (recommended),
otherwise the origin of the request (useful for local development at
`http://localhost:3003`). A trailing slash is never part of the URI.

Exact callback URLs to register for the managed deployments:

- Staging: `https://027apps-git-staging-eric-rf.vercel.app/api/v1/dates/google/callback`
- Production: `https://027apps.ericrf.com/api/v1/dates/google/callback`
- Local development (optional): `http://localhost:3003/api/v1/dates/google/callback`

### Google Cloud setup (owner steps)

1. In Google Cloud Console create (or choose) a project.
2. Enable **Google Calendar API** (APIs & Services → Library).
3. Configure the **OAuth consent screen**: External, app name and support
   email. While the app is in **Testing** mode, add every user who will connect
   as a **test user** (up to 100 users); only test users can grant the scopes
   until the app is verified or published.
4. Create an **OAuth client ID** of type **Web application**. Under
   **Authorized redirect URIs** add the exact URI(s) above (for example
   `https://027apps.ericrf.com/api/v1/dates/google/callback` for production and
   `https://027apps-git-staging-eric-rf.vercel.app/api/v1/dates/google/callback`
   for staging; add `http://localhost:3003/api/v1/dates/google/callback` only
   if you test locally).
5. Copy the **Client ID** and **Client secret** into the deployment
   environment: `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in Vercel
   (Preview scope for staging, Production scope for production) and redeploy.
   Self-hosted instances can alternatively store them in Panel → Settings →
   Integrations (`integrations.google_client_id` and
   `integrations.google_client_secret`); the settings form masks the secret
   and deployment environment variables override it.
6. In `/app/dates` open **Google Calendar** and press **Connect Google
   Calendar**; approve the consent screen and pick the default writable
   calendar (used for Google→Dates import and as the default when selecting an
   event). No panel configuration is needed for regular users.
7. Connecting does not upload every event. Open each event you want to sync,
   in the **Google Calendar** section press the compact **Sync with Google
   Calendar** action (a secondary row with the Google logo; it never replaces
   the screen's primary action), choose one of your writable calendars and
   confirm (repeat per event; each user selects independently, including
   participants of a shared event). A synced event shows a status card with
   the account, calendar, state and last sync, plus compact **Change calendar**
   and **Stop syncing** actions. **Sync now** on the Google Calendar screen (or
   the next 5-minute module-jobs tick) pushes selected events and pulls the
   default calendar. Use **Change calendar** to move one event's Google copy or
   **Stop syncing** to remove only your copy.

### Scopes and privacy

The app requests only `openid email` (to display the connected account),
`https://www.googleapis.com/auth/calendar.events` (read/write events) and
`https://www.googleapis.com/auth/calendar.calendarlist.readonly` (list the
user's calendars to choose one). It does not request the broader `calendar`
scope, does not send Google invitations or attendees and ignores Google
attendees: participant emails never leave Dates. Sync is explicit per user and
per event (1.6.0): unselected events are never uploaded, changing an event's
calendar moves only that user's copy, and several users can sync a shared
event to their own accounts/calendars. Disconnecting revokes the refresh token
at Google when possible and deletes the local connection; synced events,
links and selections stay in Dates. See `docs/events.md` for the token
storage details and the sync rules.
