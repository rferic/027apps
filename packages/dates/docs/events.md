# Dates events

The module declares one notification event:

- `dates.reminder`: targeted at `user`, with `notify: ["push"]`. The module's
  reminder job emits one notice per recipient for each due reminder; another
  module never emits a reminder for an event.

## Source projections and bridge trace

Migration 1.1.0 adds the source projection to `dates_events`: a `source` event owns
the full terna `(source_module_key, source_record_id, source_field)`, and no
other kind carries those columns. The partial unique index
`dates_source_unique` allows one projection per terna; dismissing it
(`dismissed_at` and `dismissed_by`, only on `source`) does not free the terna,
so a repeated origin create cannot revive it. The audience view
`dates_my_events` excludes dismissed projections.

`dates_event_link_ops` records one row per bridge operation
(`source_module_key`, `source_record_id`, `source_field`, `op` in
`create`/`update`/`remove`, `actor_id`, `outcome` in `ok`/`refused`, `code`,
`created_at`). It has no foreign key to `dates_events`, so the trace survives the
event deletion; it is not exposed to `authenticated` and its retention is 365
days pruned by the bridge adapter on every operation.

The adapter (`src/port.ts`) implements Core's `EventLinkPort` inside the
caller's transaction using a `SAVEPOINT`. `create` is idempotent by terna; a
date-only `startsAt` (`YYYY-MM-DD`) creates an all-day event (`all_day = true`,
`starts_on`, instance `tz`, derived 09:00 anchor) while an ISO instant creates a
timed event (`all_day = false`, `starts_at`). `update` rewrites only the date
(and recomputes the all-day anchor) and ignores title and reminders; `get`
returns the calendar date for an all-day event or the instant otherwise.
Dismissed projections are hidden from `get`, are not revived by `create` or
`update`, and only `remove` deletes the row (dismissal included) to free the
terna. Local edits that try to change the date of a `source` event are rejected
with the domain code `source_managed` (409 in the API).

## API events

`/api/v1/dates` serves the calendar and event lifecycle over REST (sprint 27 task 08):
reads filter by the audience (creator or participant with `user_id`), any audience can
edit, delete and leave, and the creator cannot leave (`owner_cannot_leave`). Time shapes
are validated by the shared temporal domain (`allDay`/`startsOn`/`endsOn`/`startsAt`/
`endsAt`), and local edits to the date of a `source` projection are rejected with
`source_managed`. See `docs/api.md` for the endpoint table and resource shape.

## Jobs

| Job | Schedule (UTC) | Function |
|---|---|---|
| `remind` | `*/5 * * * *` | `job_remind` |
| `reconcile` | `10 0 * * *` | `job_reconcile` |

A module job cannot write the Core outbox; it returns its notices and the
dispatcher enqueues them in the same transaction. Jobs of an inactive module do
not run, and uninstalling removes them.

### `remind`

One call claims due `scheduled` reminders in `remind_at` order and returns
`{ "notices": [...] }` in the same transaction as the claim. Each notice is
`dates.reminder` for one recipient (the creator plus the participants with a
`user_id`, deduplicated), with `target: "user"`, `notify: ["push"]` and
`resource: { event_id, title, value, unit, starts_at }`. If the transaction
fails, the claimed rows stay `scheduled`.

- A reminder more than one hour late becomes `skipped` / `late`.
- A due reminder with no active event or no user audience becomes `skipped` /
  `no_recipients`.
- At most 200 rows and 400 notices (counting recipients) are claimed per call.
  A reminder is claimed whole with all its recipients; rows that would cross
  the notice cap stay `scheduled` for the next tick.
- All reminders are relative to the event start (`starts_at`, which for an
  all-day event is its derived 09:00 `tz` anchor). A range never emits an end
  reminder.

### `reconcile`

Runs once a day using each event's own `tz` for calendar dates:

- Advances expired `yearly` occurrences to the next one anchored at 09:00 `tz`
  (`29 February` clamps to `28 February` in non-leap years) and keeps the
  month/day identity of `starts_on`.
- Repairs the materialized reminders of active future events against
  `reminder_spec`: cancels stale occurrences (`date_changed`) and offsets no
  longer in the spec (`spec_changed`), and arms missing offsets whose
  `remind_at` is still in the future. `sent` and `cancelled` rows and archived
  events are left untouched.
- Prunes retention: terminal reminder history (`sent`, `cancelled`, `skipped`)
  after 365 days, and archived events with their reminders after 30 days.

## Dismissal and delivery safety

A dismissed `source` projection keeps its terna (`dismissed_at`/`dismissed_by`
is never cleared by the origin's `create` or `update`) and is hidden from the
audience view, API, MCP and widgets. Dismissing it also clears `reminder_spec`
and cancels its scheduled reminders in the service. In the database 1.3.0 job
functions, `job_remind` and `job_reconcile` ignore archived events and dismissed
projections entirely: they never claim, skip, advance, cancel or materialise
their reminders. `dates.reminder` push delivery is additionally filtered by
Core to devices whose user still has active access to the `dates` module, and a
participant who leaves stops being part of the audience before the next claim.


## Dashboard widgets

Migration 1.2.0 adds two resolvers in `module_dates`, each `(user_id uuid)
returns jsonb`. Both filter by the same audience as the API (creator or
participant with a `user_id`), exclude archived and dismissed events, and use
`starts_at` (the derived 09:00 `tz` anchor for all-day events). The functions
return numbers and English keys; the panel and the app translate them with the
module's nine locales and substitute `params`. SQL never pluralizes or composes
sentences.

| Widget | Surface | `data_fn` | Returns |
|---|---|---|---|
| `dates.upcoming` | panel | `widget_upcoming` | `value` = the caller's events starting in the next 7 days; `label` = `Upcoming events`; `detail` = `Next: {title}`; `params` = `{ title }` (omitted when empty) |
| `dates.next` | app | `widget_next` | `value` = days until the caller's next event; `label` = `Days to next event`; `detail` = `{title}`; `params` = `{ title }` (omitted when empty) |

The 7-day window does not promise the exact set of the panel's calendar month.
A resolver that fails is omitted by the Core and the dashboard keeps rendering.
