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
   Calendar**; approve the consent screen and pick the default writable
   calendar (used for Google→Dates import and as the default when selecting an
   event).
7. Connecting does not upload every event. Open each event you want to sync,
   in the **Google Calendar** section press **Sync with Google Calendar**,
   choose one of your writable calendars and confirm (repeat per event; each
   user selects independently, including participants of a shared event).
   **Sync now** (or the next 5-minute module-jobs tick) pushes selected events
   and pulls the default calendar. Use **Change calendar** to move one event's
   Google copy or **Stop syncing** to remove only your copy.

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
