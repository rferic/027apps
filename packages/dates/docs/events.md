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
timed event (`all_day = false`, `starts_at`). `update` rewrites the date (and
recomputes the all-day anchor) and the validated `reminders` spec: the event's
`reminder_spec` is replaced and `armReminders` cancels stale scheduled offsets
with `spec_changed` while arming the new ones (the title stays owned by
`create`); `get` returns the calendar date for an all-day event or the instant
otherwise.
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

- A reminder more than 24 hours late becomes `skipped` / `late`. The window is
  deliberately wider than the 5-minute schedule because the platform's
  module-jobs dispatcher runs from a sparse GitHub tick (observed hours apart,
  see `docs/flows/cicd.md`): the first tick within a day still delivers it,
  while a day-old reminder is not sent with stale wording.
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
functions (with the 1.7.0 24-hour `remind` grace), `job_remind` and
`job_reconcile` ignore archived events and dismissed projections entirely: they
never claim, skip, advance, cancel or materialise their reminders. `dates.reminder` push delivery is additionally filtered by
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


## Google Calendar sync (1.5.0 + per-event opt-in 1.6.0, owner decision 232 / item 238)

Each user connects their own Google account and picks a default writable
Google calendar (used for Google→Dates import and as the default when
selecting an event). Sync is **explicit per user and per event**: connecting
the account never uploads existing events. Any event visible to the user (as
creator or participant with a `user_id`) can be selected for that user's own
Google account and any of their writable calendars from the event detail (PWA
and `/api/v1/dates/{id}/google`); unselected events are never pushed. Several
users can sync the same shared event independently, each to their own Google
copy and calendar. The sync runs on the existing 5-minute module-jobs tick
(the maintenance endpoint claims each due connection independently, so late or
concurrent ticks never overlap; stale claims expire after 15 minutes) and on
demand through `POST /api/v1/dates/google/sync` or the PWA "Sync now" button.

### Tables and token storage

- `dates_google_connections` stores safe metadata per user (unique `user_id`,
  Google account email, default `calendar_id`/`calendar_summary`, status
  `connected|needs_reauth`, `last_sync_at`, `last_error`). RLS allows SELECT of
  the caller's own row and has no write policy; the API writes with the
  service role.
- `dates_google_credentials` stores the encrypted refresh token, optional
  encrypted access token and expiry, the Google `sync_token` and the
  `claimed_at` sync claim. RLS is enabled with **no policy**, so authenticated
  clients can neither read nor write it. Tokens are encrypted with the Core
  `SETTINGS_ENCRYPTION_KEY` port under the per-user slot
  `dates_google_connection.<user_id>` and are never returned by any API, log
  or redirect URL.
- `dates_google_oauth_states` stores single-use OAuth state tokens (10-minute
  expiry, bound to the user), service-only like credentials.
- `dates_google_event_selections` (1.6.0) stores each user's explicit opt-in:
  unique `(user_id, event_id)`, chosen `calendar_id`/`calendar_summary`,
  `state` (`selected` or `error`), bounded `last_error` and timestamps. RLS
  allows SELECT of the caller's own rows and has no write policy.
- `dates_google_links` maps a selected Dates event 1:1 to a Google event per
  user and calendar (unique `(user_id, event_id)` and
  `(user_id, calendar_id, google_event_id)`) with `google_etag`,
  `google_updated_at`, `synced_hash` and a `deleted_at` tombstone. RLS allows
  SELECT of the caller's own rows and no writes.

The 1.6.0 migration backfills every active (non-tombstoned) 1.5.0 link as a
selection for the same user and calendar, so events that were already synced
keep syncing; tombstoned links remain tombstones without a selection. A
selection without an active link is pending and is pushed on the next sync.

A rejected/expired refresh token (`invalid_grant`) marks the connection
`needs_reauth` with `last_error = reauth_required`; the UI translates it and
offers Reconnect. Other Google errors are recorded as a bounded code
(`google_error_<status>`) on the connection and on the failing selection
(`state = error`) and never crash the tick.

### Scope and mapping

- **Only explicitly selected events are pushed.** An event is eligible when
  the user is its creator or a participant with a `user_id`; selecting writes
  one selection row for that user, so the creator and each participant may
  sync the same shared event to separate Google copies/calendars. Google
  attendees are ignored and participants are never sent as Google
  attendees/invitations, so no emails are leaked either way.
- **Dates → Google**: title → `summary`, notes → `description`, all-day events
  and inclusive ranges → Google dates (Google end date is exclusive), timed
  instants → a one-hour Google event in the event `tz`, timed ranges → their
  exact start/end in the event `tz`. Reminders map offsets to popup overrides
  in minutes; Google accepts up to 5 overrides and 4 weeks (40320 minutes), so
  extra offsets are kept in Dates but not sent to Google. Yearly all-day
  `birthday`, `anniversary` and imported `google` events become
  `RRULE:FREQ=YEARLY` keeping the original date (the next occurrence anchor
  stays in Dates). Source projections (`kind = 'source'`) are pushed as
  copies and are **authoritative**: Google-side edits or deletions of their
  copy are overwritten/recreated from Dates on the next sync.
- **Google → Dates**: the connection's default calendar is imported as before.
  Single events, all-day ranges and timed ranges import with the reserved
  `google` kind (`kind = 'google'`, styled in the catalogue);
  `description` → notes (truncated to the 2000-character limit); explicit
  reminder overrides convert to hours/days when divisible (others are skipped;
  Google calendar defaults are not imported); the event `timeZone` (valid IANA)
  or the instance timezone becomes the event `tz`. Imported events are linked
  and selected automatically; editing or deleting them in Dates syncs back to
  Google. Google→Dates import covers only the connection's default calendar:
  an event copied to a different per-event calendar keeps receiving Dates
  edits and resolves Google-side edits on the next local change (last write
  wins via `getEvent`), but pure Google-side edits in that other calendar are
  not polled. Changing the default calendar re-imports from the new one.
- **Import window**: non-recurring Google events are imported only when they
  overlap the past 1 year to next 2 years of the sync; yearly all-day
  recurrences are always accepted because they recur in the window. Events
  already linked keep syncing even if moved outside the window.
- **Unsupported shapes are skipped, never corrupted**: weekly/daily/custom
  RRULEs (`FREQ=YEARLY` with another part than optional `INTERVAL=1`), yearly
  timed events, recurring exceptions (`recurringEventId`) and malformed dates
  are not imported. If a linked local event is edited in Google into an
  unsupported shape (for example a non-recurring local event into a weekly
  series) the update is skipped and the local event is left intact.

### Conflict policy, echoes and deletions

- **Last write wins**: when both sides changed, Dates compares the local
  `last_edited_at` (falling back to `updated_at`) with the Google `updated`
  timestamp; the newer one wins and is applied to the other side. Each link
  stores the canonical `synced_hash` of the last synced Dates fields and the
  last observed Google `updated`; our own writes update both, so the echo
  returned by Google on the next tick is skipped (incoming `updated` not newer
  than the stored one, and unchanged local hash means no push).
- **Per-event calendar change**: selecting an event on another calendar moves
  only that user's copy: the old Google event is deleted best-effort (404/410
  are treated as already gone, any other failure aborts before inserting so no
  duplicate is created), then the new copy is inserted in the chosen calendar
  and the same link row is repointed. Repeating the selection on the same
  calendar is idempotent.
- **Unselect**: removing a selection deletes only that user's Google copy
  (best-effort; works locally even when reauth is needed) and tombstones the
  link so a stale Google echo cannot resurrect or re-import it. The local
  event stays unchanged for everyone else; any other user's selection and link
  are untouched. Re-selecting later creates a fresh Google copy.
- **Local delete / leave**: archiving or dismissing an event deletes every
  selected user's Google copy (best-effort), tombstones their links and
  removes their selections; the local event remains the shared record. A
  participant who leaves stops being in the audience, so their selection is
  removed and their copy deleted on the next sync while the event stays for
  the others.
- **Google-side deletions**: a Google cancellation archives the local event
  (cancelling scheduled reminders), removes the selection and tombstones that
  user's link; removing a participant clears their own audience rights so
  their other selections clean up on the next tick. Tombstoned links are never
  resurrected by a cancellation or a stale Google echo; a local edit newer than
  a Google deletion recreates the event for that selection.
- **Idempotency/concurrency**: a single connection is claimed atomically
  (`claimed_at`; 15-minute stale window) so a user "Sync now" during a tick
  answers `busy`; Google pagination is bounded (10 pages of 250 events) and a
  truncated scan drops the sync token so the next tick rescans; an expired
  sync token (HTTP 410) falls back to a full scan. At most 100 Google writes
  run per connection per tick; the rest continue on the next tick.

### Default calendar change and disconnect

- **Changing the connection's default calendar** resets the import only:
  previously imported `google` events owned by the user are archived
  (cancelling reminders), their links and selections are removed and the sync
  token is cleared, so the new calendar is scanned and imported within the
  window. Explicit per-event selections stay on their chosen calendars.
- **Disconnect** revokes the refresh token at Google when possible, deletes the
  local connection and credentials and stops sync. Synced events, links and
  selections are kept (documented behavior), so reconnecting resumes the same
  chosen calendars without duplicating copies; the user can unselect or delete
  events in Dates at any time.
