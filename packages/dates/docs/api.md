# Dates API

All routes live under `/api/v1/dates` with `moduleKey: "dates"`. This package
declares the two scopes the API uses:

- `dates:read`: read the caller's events and the events shared with them.
- `dates:read_write`: create, edit and delete events, manage participants and
  leave an event.

The 1.4.0 package contains the manifest, the schema (1.0.0 foundation; 1.1.0
source projection, dismissal, terna uniqueness and link trace; 1.2.0 dashboard
widgets; 1.3.0 demo hooks and dismissed-projection reminder filters; 1.4.0
closed event category catalogue), RLS and i18n foundation; the REST endpoints
are implemented in `apps/admin` on top of the package service.

## Endpoints

| Method | Path | Scope | What it does |
|---|---|---|---|
| GET | `/api/v1/dates?from&to&kind` | `dates:read` | The caller's events occupying the inclusive calendar-day range. All-day events occupy `starts_on..ends_on`; timed ranges overlap by their `[starts_at, ends_at]` interval in the event `tz`; yearly events project their `(month, day)` to the requested year (29 February clamps to 28). Optional `kind` filter over the catalogue (or `source`). |
| GET | `/api/v1/dates/upcoming?days` | `dates:read` | The caller's events starting in the next `days` (1..365, default 30), ordered by `starts_at`. |
| GET | `/api/v1/dates/categories?locale` | `dates:read` | Closed event catalogue (6 groups, 18 selectable categories, with `source` apart) with labels translated to the request locale (`locale` query or `Accept-Language`) and each group/category `color` (`--module-*` token name) and `icon`. |
| GET | `/api/v1/dates/participant-candidates?q` | `dates:read` | People with access to the `dates` module for the participant selector, read from the grants in TS (never the administration endpoints). |
| GET | `/api/v1/dates/{id}` | `dates:read` | Detail with participants, reminders and source reference, only if the caller is audience. |
| POST | `/api/v1/dates` | `dates:read_write` | Create an event with an optional `Idempotency-Key`; the caller is the creator. `kind` is one of the 18 selectable categories; a `source` cannot be created here. |
| PATCH | `/api/v1/dates/{id}` | `dates:read_write` | Edit title, category (`kind`), notes, time shape, reminders or participants (any audience; only the creator manages participants). A `source` rejects any date field or category change with `409 source_managed`. |
| DELETE | `/api/v1/dates/{id}` | `dates:read_write` | Archive a local event, or dismiss a `source` projection (any audience), cancelling its scheduled reminders. |
| POST | `/api/v1/dates/{id}/leave` | `dates:read_write` | A participant leaves; the creator gets `409 owner_cannot_leave`, a non-participant `404`. |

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

## Category catalogue

`kind` is a closed key, never free text: 6 groups (`family`, `school`,
`health`, `leisure_travel`, `home_life`, `other`) and 18 selectable categories —
`birthday`, `anniversary`, `child`, `wedding`, `school`, `extracurricular`,
`medical`, `vaccine`, `party`, `trip`, `sport`, `paperwork`, `bill`, `car`,
`home`, `reminder`, `work`, `other`. `source` stays reserved for projections
and is not accepted on create. Every group and category carries the same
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
