# Dates API

All routes live under `/api/v1/dates` with `moduleKey: "dates"`. This package
declares the two scopes the API uses:

- `dates:read`: read the caller's events and the events shared with them.
- `dates:read_write`: create, edit and delete events, manage participants and
  leave an event.

The 1.7.0 package contains the manifest, the schema (1.0.0 foundation; 1.1.0
source projection, dismissal, terna uniqueness and link trace; 1.2.0 dashboard
widgets; 1.3.0 demo hooks and dismissed-projection reminder filters; 1.4.0
closed event category catalogue; 1.5.0 Google Calendar sync tables and the
reserved `google` kind; 1.6.0 per-event Google selections and active-link
backfill; 1.7.0 reminder grace window for the sparse module-jobs tick), RLS
and i18n foundation; the REST endpoints are implemented in `apps/admin` on top
of the package service.

## Endpoints

| Method | Path | Scope | What it does |
|---|---|---|---|
| GET | `/api/v1/dates?from&to&kind` | `dates:read` | The caller's events occupying the inclusive calendar-day range. All-day events occupy `starts_on..ends_on`; timed ranges overlap by their `[starts_at, ends_at]` interval in the event `tz`; yearly events project their `(month, day)` to the requested year (29 February clamps to 28). Optional `kind` filter over the catalogue (or `source`). |
| GET | `/api/v1/dates/upcoming?days` | `dates:read` | The caller's upcoming events ordered by `starts_at` (at most 50). Without `days`, every future event regardless of distance; with `days` (1..365), only those starting within that window. |
| GET | `/api/v1/dates/categories?locale` | `dates:read` | Closed event catalogue (6 groups, 18 selectable categories, with `source` apart) with labels translated to the request locale (`locale` query or `Accept-Language`) and each group/category `color` (`--module-*` token name) and `icon`. |
| GET | `/api/v1/dates/participant-candidates?q` | `dates:read` | People with access to the `dates` module for the participant selector, read from the grants in TS (never the administration endpoints). |
| GET | `/api/v1/dates/{id}` | `dates:read` | Detail with participants, reminders and source reference, only if the caller is audience. |
| POST | `/api/v1/dates` | `dates:read_write` | Create an event with an optional `Idempotency-Key`; the caller is the creator. `kind` is one of the 18 selectable categories; a `source` cannot be created here. |
| PATCH | `/api/v1/dates/{id}` | `dates:read_write` | Edit title, category (`kind`), notes, time shape, reminders or participants (any audience; only the creator manages participants). A `source` rejects any date field or category change with `409 source_managed`. |
| DELETE | `/api/v1/dates/{id}` | `dates:read_write` | Archive a local event, or dismiss a `source` projection (any audience), cancelling its scheduled reminders. |
| POST | `/api/v1/dates/{id}/leave` | `dates:read_write` | A participant leaves; the creator gets `409 owner_cannot_leave`, a non-participant `404`. |
| GET | `/api/v1/dates/google/status` | `dates:read` | `{ configured, redirectUri, connection }`: whether the instance has the OAuth client, the exact redirect URI to register and the caller's connection (account email, chosen calendar, status, last sync/error). Tokens are never returned. |
| POST | `/api/v1/dates/google/connect` | `dates:read_write` | Stores a single-use 10-minute OAuth state bound to the caller and returns `{ authUrl, redirectUri }` (`access_type=offline`, `prompt=consent`). `409` when the OAuth client is not configured. |
| GET | `/api/v1/dates/google/callback` | public (state) | Google OAuth redirect target: verifies and consumes the state, exchanges the code, stores encrypted tokens and redirects (302) to `/app/dates/google?google=connected` or `?google=error&code=<bounded>`. |
| POST | `/api/v1/dates/google/disconnect` | `dates:read_write` | Revokes the refresh token at Google when possible, deletes the local connection and stops sync; synced events and links stay in Dates. `{ disconnected }`. |
| GET | `/api/v1/dates/google/calendars` | `dates:read` | The caller's writable Google calendars (`accessRole` owner/writer), primary first: `{ calendars: [{ id, summary, primary, accessRole }] }`. |
| POST | `/api/v1/dates/google/calendar` | `dates:read_write` | Body `{ calendarId }` from that list. Sets the connection's default calendar (new selections and Google→Dates import); changing it archives the caller's imported `google` events, removes their links/selections and resets the sync token, while explicit per-event selections stay on their calendars. `{ connection }`. |
| POST | `/api/v1/dates/google/sync` | `dates:read_write` | Runs the caller's sync now (bounded by a per-connection claim; a concurrent tick answers `result.status: "busy"`): pulls the default calendar and pushes only the caller's explicit selections. `{ result: { status, pushed, pulled, deleted, lastSyncAt?, lastError? }, connection }`. |
| GET | `/api/v1/dates/{id}/google` | `dates:read` | The caller's own Google sync state for one visible event: `{ configured, connection, sync: { selected, calendarId, calendarSummary, googleEventId, status, lastError, lastSyncedAt } }`. `404 not_found` when the event is not visible to the caller (creator or participant with `user_id`, active). |
| POST | `/api/v1/dates/{id}/google` | `dates:read_write` | Body `{ calendarId? }` (an empty body uses the connection's default calendar). Selects the event for the caller's own Google account on a writable calendar and pushes the copy immediately; repeating with the same calendar is idempotent, and changing the calendar moves the copy (deletes the old Google event best-effort, then inserts the new one and updates the link) without duplicates. Returns the same envelope with `sync.status` `synced`, `pending` or `error`. Other users' selections of the same shared event are independent. |
| DELETE | `/api/v1/dates/{id}/google` | `dates:read_write` | Removes only the caller's selection and Google copy (best-effort delete, link kept as a `deleted_at` tombstone) and returns the envelope with `sync.selected: false`; the local event stays for everyone. |

All writes accept an optional `Idempotency-Key`; repeating the same key with the
same payload replays the stored answer, and a different payload is `409
conflict`.

## Resource

The event resource uses camelCase for the three time shapes (`allDay`,
`startsOn`, `endsOn`, `startsAt`, `endsAt`) and carries the metadata
`created_by`, `last_edited_by`, `last_edited_at`, `created_at` and `updated_at`,
plus `tz`, `kind`, `category`, `recurrence`, `notes`, `reminders`, `participants`
and `source` (the terna `{ moduleKey, recordId, field }` for a projection,
`null` otherwise). `category` is the static style projection of `kind`:
`{ key, group_key, color, icon, group_color, group_icon }`; `source` events
carry `group_key: null`, `color: "slate"` and `icon: "link"`. Responses are
wrapped: `{ "event": … }`, `{ "events": […] }`, `{ "candidates": […] }` and
`{ "locale": …, "groups": […], "categories": […], "source": {…} }` for the
catalogue.

The caller's Google sync state is not embedded in the event resource: it is
returned by `GET/POST/DELETE /api/v1/dates/{id}/google` as
`{ configured, connection, sync }`, where `connection` is the safe Google
connection view (never tokens) and `sync` carries `selected`, `calendarId`,
`calendarSummary`, `googleEventId`, `status`, `lastError` and `lastSyncedAt`.

## Category catalogue

`kind` is a closed key, never free text: 6 groups (`family`, `school`,
`health`, `leisure_travel`, `home_life`, `other`) and 18 selectable categories —
`birthday`, `anniversary`, `child`, `wedding`, `school`, `extracurricular`,
`medical`, `vaccine`, `party`, `trip`, `sport`, `paperwork`, `bill`, `car`,
`home`, `reminder`, `work`, `other`. `source` stays reserved for projections
and is not accepted on create. `google` is reserved for events imported from
Google Calendar (1.5.0; styled like the other reserved kinds and not accepted
on create). Both reserved kinds repeat yearly only as all-day events; a
`google` event may be `none` or `yearly`, while `birthday`/`anniversary` stay
strictly yearly. Every group and category carries the same
semantic colour token (`teal`, `emerald`, `indigo`, `violet`, `amber`, `rose`,
`sky`, `slate`, `graphite`, `fuchsia`) and icon name in the package catalogue,
the panel/PWA and the Android app; the five visible chips always keep the label
visible next to the colour and icon. `GET /api/v1/dates/categories` returns the
labels translated to the request locale (falling back to English).

## Time shapes and validation

Requests use `allDay`, `startsOn`, `endsOn`, `startsAt` and `endsAt` and are
validated with the same temporal domain as the UI and the MCP tools:

- all-day: `allDay: true` + `startsOn` (and optional `endsOn >= startsOn`);
  `startsAt` and `endsAt` are rejected;
- timed instant: `allDay: false` + `startsAt`, without `endsAt`;
- timed range: `allDay: false` + `startsAt` + `endsAt > startsAt`.

`startsAt` with `allDay: true`, `endsAt <= startsAt`, `endsOn` without
`allDay` and `endsOn < startsOn` are `validation_failed` (400). A `birthday` or
`anniversary` is always `yearly` and therefore all-day; every other category is
`none`. An all-day event's `startsAt` in the response is its derived 09:00 `tz`
anchor of the next occurrence. `PATCH` with any date field replaces the time
shape completely and coherently; a date field on a `source` event is `409
source_managed` (presence alone, even if the value is unchanged). `PATCH` also
accepts the event's category (`kind`) for local events; changing a non-annual
event to `birthday` or `anniversary` requires an all-day shape (send the full
shape), and changing a yearly event to another category keeps its next
occurrence. A category change on a `source` projection is `409 source_managed`.

## Google Calendar endpoints

The Google endpoints use the module gate and scopes above. The callback is a
browser redirect route outside the door because Google cannot present a bearer
token; it authenticates by consuming the single-use state stored for 10
minutes, then redirects to the fixed `/app/dates/google` path on the instance
origin (`instance.public_url`, or the request origin in local development).

Sync is **explicit per user and per event** (1.6.0): connecting the account
and choosing a default calendar never uploads all events. The instance OAuth
client resolves from `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` in the
deployment environment first, falling back to the encrypted Core settings
`integrations.google_client_id` / `integrations.google_client_secret`; a
partial pair is treated as not configured (see `docs/settings.md`). The status
response reports only the boolean `configured` (never credentials). `POST
/api/v1/dates/{id}/google` selects one visible event (creator or participant
with a `user_id`) for the caller's own Google account and a writable calendar
(or the connection default when `calendarId` is omitted). Each user has one
selection per `(user_id, event_id)` and one link per event; several users can
select the same shared event and each gets their own Google copy and link row.
`sync.status` is `not_selected`, `pending` (selection without an active link or
a tombstoned link), `synced`, `needs_reauth`, `error` (with `lastError`) or
`not_connected`. The detail/list JSON resource is intentionally unchanged; use
`GET /api/v1/dates/{id}/google` for the caller's own state (Android item 233
uses `GET/POST/DELETE /api/v1/dates/{id}/google` plus `/dates/google/*`).

Errors map to the ADR 0007 envelope: not connected / unknown event / event
outside the caller's audience → `404 not_found`, unconfigured/needs reauth/busy
→ `409 conflict` with a `reason` detail, calendar not writable or missing →
`400 validation_failed`. Rate limits are per user (120/min status, 60/min
calendars, 20/min connect/disconnect, 30/min calendar and per-event select,
10/min sync). Sync rules, limits, conflict policy, calendar move/delete
semantics and privacy are in `docs/events.md`; the Google Cloud setup steps
and redirect URI are in `docs/settings.md`.

## Errors

- `validation_failed` (400): malformed body/query or an incoherent shape.
- `not_found` (404): unknown id, event outside the caller's audience, or a
  leave by a non-participant.
- `insufficient_scope` (403): missing module grant/scope, or a non-creator
  trying to change participants.
- `source_managed` (409): a local edit tried to change the date of a `source`
  projection.
- `owner_cannot_leave` (409): the creator tried to leave the event.
- `conflict` (409): idempotency key reused with another payload.

## Settings read by the service

- `localization.timezone`: the instance zone frozen into the event's `tz` at
  creation (default `UTC`).
- `dates.max_reminders`: maximum offsets per event (default 5, 1..10).
