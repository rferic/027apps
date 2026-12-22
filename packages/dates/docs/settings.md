# Dates settings

| Key | Type | Default | Meaning |
|---|---|---|---|
| `default_reminder_value` | int (1–365) | `1` | Default offset value for a new reminder. |
| `default_reminder_unit` | string (select) | `days` | Default offset unit: `hours` or `days`. |
| `max_reminders` | int (1–10) | `5` | Maximum reminders per event. |

None of the settings is secret or public. The event timezone lives on each
event (`tz`), captured from the instance timezone at creation time.


## Google Calendar OAuth client (Core instance settings)

The Google OAuth client belongs to the instance, not to the module settings
category. It lives in the Core settings catalog under the hidden
`integrations` category and is editable only by a `super_admin`:

| Key | Type | Secret | Meaning |
|---|---|---|---|
| `integrations.google_client_id` | string | no | Web client ID from Google Cloud Console. |
| `integrations.google_client_secret` | string | yes | Client secret of the web client (encrypted with `SETTINGS_ENCRYPTION_KEY`). |

Only a super admin sees or writes these keys in the panel settings page. The
secret is write-only over the API: reads return `configured: true/false` and
never the plaintext. No environment-variable fallback is used.

### Exact redirect URI

Register this exact URI in the Google Cloud web client (the PWA Google
Calendar screen and the status endpoint also show it for the current origin):

```
<instance origin>/api/v1/dates/google/callback
```

`<instance origin>` is `instance.public_url` when configured (recommended),
otherwise the origin of the request (useful for local development at
`http://localhost:3003`). A trailing slash is never part of the URI.

### Google Cloud setup (owner steps)

1. In Google Cloud Console create (or choose) a project.
2. Enable **Google Calendar API** (APIs & Services → Library).
3. Configure the **OAuth consent screen**: External, app name and support
   email. While the app is in **Testing** mode, add every user who will connect
   as a **test user** (up to 100 users); only test users can grant the scopes
   until the app is verified or published.
4. Create an **OAuth client ID** of type **Web application**. Under
   **Authorized redirect URIs** add the exact URI above (for example
   `https://<your-domain>/api/v1/dates/google/callback`; for local testing add
   `http://localhost:3003/api/v1/dates/google/callback`).
5. Copy the **Client ID** and **Client secret** into Panel → Settings →
   Integrations (`integrations.google_client_id` and
   `integrations.google_client_secret`). The settings form masks the secret.
6. In `/app/dates` open **Google Calendar** and press **Connect Google
   Calendar**; approve the consent screen, pick a calendar and run **Sync now**
   (or wait for the next 5-minute module-jobs tick).

### Scopes and privacy

The app requests only `openid email` (to display the connected account),
`https://www.googleapis.com/auth/calendar.events` (read/write events) and
`https://www.googleapis.com/auth/calendar.calendarlist.readonly` (list the
user's calendars to choose one). It does not request the broader `calendar`
scope, does not send Google invitations or attendees and ignores Google
attendees: participant emails never leave Dates. Disconnecting revokes the
refresh token at Google when possible and deletes the local connection; synced
events and their links stay in Dates. See `docs/events.md` for the token
storage details and the sync rules.
