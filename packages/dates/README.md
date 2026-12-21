# Dates

Family calendar with birthdays, anniversaries and reminders. The technical
module key is `dates`; the canonical API base is `/api/v1/dates`.

## Requirements

- The Core's identity helper (`public.core_current_user_id()`), installed by
  the platform.
- Nothing else: the module owns its schema (`module_dates`) and declares no
  `requires`.

## Install and activate

Installing runs the 1.0.0 migration: the dates tables with their three time
shapes (all-day, timed instant and timed range), participants, the reminder
specification and materialised reminders, the `dates_my_events` audience view
with its read-only RLS policies, then seeds settings, translations and the base
jobs. The 1.1.0 migration adds source projections (`source_*` columns), their
dismissal (`dismissed_at`/`dismissed_by`), the unique terna index that
dismissal does not free, the bridge trace `dates_event_link_ops` that survives event
deletion, and replaces the audience view so dismissed projections are hidden.
The 1.2.0 migration adds the per-user dashboard widget resolvers
(`widget_upcoming` and `widget_next`). The 1.3.0 migration adds the Core demo
hooks (`seed_demo` and `clear_demo`, registered in the manifest `demo`) and
replaces `job_remind`/`job_reconcile` so archived events and dismissed source
projections are never materialised or notified. Activating makes the module
visible to the users it is granted to. Uninstalling reverses the migrations and
drops the schema.

## Capabilities

- Events with three exclusive time shapes: all-day (`all_day` + `starts_on`,
  optional `ends_on`), timed (`starts_at`) or a timed range (`starts_at` and
  `ends_at` after it).
- Temporal domain (`src/domain`): validation of the three time shapes and
  `yearly` → all-day cross-checks, the derived 09:00 `tz` anchor of all-day
  events, annual occurrences (29 February → 28 in non-leap years), offsets in
  `hours` (exact UTC) or `days` (local calendar days across DST), and the
  `armReminders` re-arm plan; every reminder is relative to the start and a
  range never creates an end reminder.
- Audience: the creator (`created_by`) and participants with a `user_id`;
  free-text participants are informational only and grant no access.
- Reminders: `{ value, unit }` offsets in `reminder_spec`, materialised per
  occurrence in `dates_event_reminders` with one live row per offset and occurrence.
- Last edit authorship (`last_edited_by` and `last_edited_at`) on every event.
- Source projections (1.1.0): `kind = 'source'` carries the terna
  `(source_module_key, source_record_id, source_field)`, unique among source
  projections even when the projection is dismissed (`dismissed_at`/`dismissed_by`
  with `kind = 'source'`); `dates_event_link_ops` records bridge operations and its
  service-only trace survives the event deletion.
- Bridge adapter (`src/port.ts`, Core `EventLinkPort`): `create`/`update`/`get`/
  `remove` over source projections in the caller's transaction with a
  `SAVEPOINT`; `create`/`remove` are idempotent, a date-only `startsAt`
  (`YYYY-MM-DD`) is stored as an all-day event anchored at 09:00 of the
  instance `tz`, `update` rewrites only the date and re-arms the same offsets,
  and a dismissed projection is not revived until `remove` frees the terna.
  The host registers the factory in `apps/admin/src/lib/module-ports.ts`.
- Settings: `default_reminder_value`, `default_reminder_unit` and
  `max_reminders`; see `docs/settings.md`.
- Notification event `dates.reminder` and jobs `remind` and `reconcile`;
  `remind` claims due reminders in the same transaction as the returned
  notices (one per recipient, `notify: ["push"]`, batches capped at 400 notices
  counting recipients); `reconcile` advances yearly occurrences, repairs
  `reminder_spec` and prunes retention; archived and dismissed events are never
  materialised or notified; see `docs/events.md`.
- Demo hooks (1.3.0): `seed_demo(ids)` and `clear_demo()` in the manifest
  `demo` create and remove a shared, neutral English demo calendar (four events
  across the three time shapes, four reminders and linked/free-text
  participants) through Core's demo dataset only; the seed is idempotent and
  the clear removes only its fixed `Demo · …` titles.
- API `/api/v1/dates` with scopes `dates:read` and `dates:read_write`
  (range, upcoming, detail, participant candidates, create/update/delete and
  leave with audience filtering, source date protection and idempotent
  creation); see `docs/api.md`.
- MCP `/mcp/dates` with one read tool (`dates_list_upcoming`) and three write
  tools (`dates_create`, `dates_update`, `dates_delete`), `audience: user`;
  writes reuse the REST use cases (same time-shape validation, idempotency,
  audit fields and `source_managed` guard) and omit notes and participants
  from responses; see `docs/mcp.md`.
- Dashboard widgets (1.2.0): `dates.upcoming` on the panel and `dates.next` in
  the app, both resolved per user by `widget_upcoming(user_id)` and
  `widget_next(user_id)`; see `docs/events.md`.
- Panel pages (`/panel/dates` with the month calendar, detail (`?event=`),
  create/edit with the three time shapes, reminders editor, participant
  selector and linked-source read-only date; `/panel/dates/upcoming` with the
  30-day list showing the start time or "All day"), wired through the manifest
  `admin_pages`/`admin_screens` and the panel's server actions. Any audience
  edits, deletes and leaves; the creator sees the disabled leave action with
  the `owner_cannot_leave` domain error; a source keeps its date locked with
  the origin reference and link. The participant selector reads the same
  `participant-candidates` use case as the API and offers only people with
  module access; settings are edited on the module card (`/panel/modules/dates`).
