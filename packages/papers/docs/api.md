# Papers API

The module endpoints live under `/api/v1/papers` (`moduleKey:
"papers"`) and require one of the two scopes this module declares. Every
operation is published in the generated OpenAPI document
(`docs/api/openapi.json`); `pnpm check:openapi` keeps the route handlers and
the registry in step.

## Scopes

- `papers:read`: read your own documents, the closed category catalogue and
  your document detail without the full number. Every operation is owner-only:
  another user's document answers `not_found` (never leaking existence or
  `number_last4`).
- `papers:read_write`: create and edit documents, manage their renewal state,
  archive or delete them and turn the alerts switch on or off.

## Endpoints

All responses are JSON (error envelope ADR 0007) and all bodies are strict zod
schemas: unknown fields are a `validation_failed` (400). Reads are limited to
120 requests per minute per user and writes to 60; the number reveal keeps its
own 60-per-hour bucket.

| Method | Path | Scope | What it does |
|---|---|---|---|
| GET | `/papers` | `papers:read` | The caller's own documents filtered (`category_key`, `group_key`, `state`, `expiry_status`, `q`, `include_archived`), ordered by expiry (default) or category, with `category_key`, `category_label`, `category_color`, `category_icon`, `group_key`, `group_label`, `group_color`, `group_icon`, `title`, `subject`, `issuer`, `days_left`, `expiry_status`, `alerts_enabled`, `alert_days`, `number_last4` and cursor pagination (`limit`, `cursor`, `next_cursor`). `q` searches `title`, `subject` and the translated category label. Never returns the full number, files or a shared-visibility field. |
| POST | `/papers` | `papers:read_write` | Creates a document owned by the caller with a mandatory `category_key` (from the closed catalogue), optional `title` (trimmed 1..120), `subject`, `issuer`, dates, `number`, `alerts_enabled` and `alert_days` (1..10 unique whole days 1..365; default `[60, 30, 7]`; normalized descending); returns the document projection and `event_link` (`null` when the dates module is unavailable). A legacy `visibility` field from old Android builds is accepted and ignored. Optional `Idempotency-Key`. |
| GET | `/papers/{id}` | `papers:read` | The caller's own document without the full number (`not_found` for another user's), with the category/group labels, colours and icons, the expiry projection, `alerts_enabled`, `alert_days` and the link state (or `null` without events). |
| PATCH | `/papers/{id}` | `papers:read_write` | Edits `title`, `subject`, `issuer`, category, dates, number, the alerts switch and `alert_days` of the caller's own document (on requires an expiry and an available port; off calls `remove` first; removing the expiry turns alerts off; changing `alert_days` with alerts on pushes the new reminder offsets to the linked event). A legacy `visibility` field is accepted and ignored. Optional `Idempotency-Key`. |
| DELETE | `/papers/{id}` | `papers:read_write` | Deletes the document after unlinking the event (or keeps a pending removal when the bridge is unavailable). Optional `Idempotency-Key`; answers 204. |
| GET | `/papers/{id}/number` | `papers:read` | The only path to the full number of the caller's own document: `Cache-Control: no-store`, never logged, 60 reveals per user per hour; another user's document is `not_found`. |
| POST | `/papers/{id}/renewal` | `papers:read_write` | `{ action: "start" \| "finish" \| "cancel", expires_on?, number? }`; `finish` requires a later date and accepts an optional replacement `number` (omitted/null/empty keeps the current number). Returns `{ document: { id, state, expires_on, renewed_at, archived_at, number_last4 }, cycle }` where `cycle.number_last4` is the masked snapshot of the number in effect for the closed cycle. Optional `Idempotency-Key`. |
| POST | `/papers/{id}/archive` | `papers:read_write` | `{ archived: true \| false }`; archiving never changes `state`. Optional `Idempotency-Key`. |
| POST | `/papers/{id}/event` | `papers:read_write` | Turns alerts on: requires an expiry and `available()`, creates (or regenerates a dismissed) link and seals `alerts_enabled = true`. Optional `Idempotency-Key`. |
| DELETE | `/papers/{id}/event` | `papers:read_write` | Turns alerts off: calls `remove` and, only when it answers, deletes the link and sets `alerts_enabled = false`; a failure answers `event_link_sync_failed`. Optional `Idempotency-Key`. |
| GET | `/papers/categories` | `papers:read` | Closed catalogue (10 groups, 39 categories) with labels translated to the request locale (`locale` query or `Accept-Language`). Each group and category carries its semantic `color` (a `--module-*` token name) and `icon`; the style map is static package metadata and additive for older clients. |

Writes are idempotent through the Core `withIdempotency` contract over
`public.api_idempotency` when the client sends an `Idempotency-Key`: the same
key and payload replays the stored answer without repeating the write, and the
same key with another payload answers `conflict`.

There are **no file routes**: no endpoint accepts `multipart/form-data`, a
binary body or a file path, there is no `GET /papers/{id}/file`, and no DTO
mentions attachments. Multipart and `application/octet-stream` bodies are
refused with `validation_failed`. Document files live only encrypted on the
Android app.

The number is never in a list, detail, event title or log: listings and detail
return only `number_last4` and `GET /papers/{id}/number` is the only query
that reads `paper_numbers`. `event_link: null` means the dates module is
not available and clients render nothing for it.

Domain error codes mapped by the envelope: `expiry_not_advanced` (400),
`category_not_found` (400),
`invalid_renewal_transition` (409), `document_archived` (409),
`alerts_require_expiry` (400), `event_link_unavailable` (503),
`event_link_no_access` (403, reserved and not emitted in v1),
`event_link_invalid_input` (400), `event_link_source_mismatch` (400) and
`event_link_sync_failed` (409).

The schema enforces the closed `state` values, the mandatory category
reference, each document's mandatory owner and the date ordering checks.

## Renewal transitions

The package service (`@027apps/papers/service.js`) implements the renewal
machine behind `POST /papers/{id}/renewal` and `POST /papers/{id}/archive`:

- `start`: `pending` or `renewed` to `in_progress`, opening a cycle in
  `paper_renewals` with `started_on` set to today in `localization.timezone`.
  Documents without `expires_on` stay `pending`.
- `cancel`: `in_progress` to `pending`, closing the open cycle without a new
  expiry (`expires_after = null`).
- `finish`: `in_progress` to `renewed` with a later `expires_on`; it closes the
  cycle with `expires_before` / `expires_after`, records the pre-renewal
  `number_last4` on the cycle and sets `renewed_at`. With an optional `number`
  the full number in `paper_numbers` and `papers.number_last4` are replaced;
  without it the current number is kept. Equal or earlier dates are refused
  with `expiry_not_advanced`.
- Any other pair is refused with `invalid_renewal_transition`; an archived
  document is refused with `document_archived`.
- Archive and unarchive only set or clear `archived_at`; they never change
  `state`. Renewals never delete earlier cycles.

There are no automatic transitions: an expired document keeps its stored state
until an explicit action runs.

## Expiry projection and list

Expiry status is derived when reading, never stored as a column and never
written by a job (spec §6, §4.3.10):

- `projectExpiry(expires_on, today)` and `projectExpiryAt(expires_on, now, timezone)`
  return `days_left` (`expires_on - today` in `localization.timezone`), the
  derived `expiry_status` (`none`, `expired`, `due_7`, `due_30`, `due_60`, `ok`)
  and `band_days` (`7`, `30` or `60`; null for expired, ok and none). The
  threshold constant is `EXPIRY_BANDS_DAYS = [60, 30, 7]`.
- `expiryLabel`, `bandLabel` and `expiryText` resolve the label and band in the
  nine locales. They describe only the date (`Expires today`,
  `Expired {days} days ago`, `Up to date`, `No expiry date`, `Expiring soon`);
  none mentions events, alerts or reminders.
- `dueSoon(documents, today, windowDays = 60)` returns upcoming documents
  inside the window (`0 <= days_left <= windowDays`), soonest first, excluding
  expired, archived and no-expiry documents.
- `canOfferAlertsSwitch(document, eventLinkAvailable)` is true only with an
  expiry date, not archived, and the Core event port available.

The list projection (`@027apps/papers/list.js`) receives the caller's own
document rows and the request locale/today:

- `listDocuments(documents, options)` defaults to expiry ascending, with
  expired first and no-expiry last; `sort: "category"` orders by group
  `sort_order`, then category `sort_order`, then expiry.
- Filters: `category_key` (unknown keys are rejected with
  `category_not_found`), `group_key` (a group key or the list of its category
  keys), `state`, `expiry_status` (its bands included), `include_archived`
  (default false) and `q` over `title`, `subject` and the translated category
  label, case- and accent-insensitive.
- Each projected item carries the localized category and group labels, the
  expiry projection, its label and its visual band.

## Document numbers

The full number lives only in the separate `paper_numbers` table, which has
RLS enabled and no policy for `authenticated`: only the service role reads it.
The service normalizes it on write (trimmed, whitespace collapsed, uppercase,
1–40 characters) and stores its last four characters in `papers.number_last4`.
Since 1.8.0 each closed renewal cycle also snapshots `number_last4` in
`paper_renewals` (the number in effect for that cycle, before a replacement
number on finish); full old numbers are never stored per cycle.

- `listDocumentSummaries` and `getDocumentSummary` select only `papers`
  columns and `number_last4`; their query never touches `paper_numbers`.
- `saveDocumentNumber` upserts or clears the single number row and recomputes
  `number_last4` on write, never on read.
- `revealDocumentNumber` is the only query that reads the full number. It
  checks ownership first (another user's document is a uniform `not_found`)
  and is exposed only by `GET /api/v1/papers/{id}/number`, which requires
  `papers:read`, answers `Cache-Control: no-store`, never logs the value and
  is limited to 60 reveals per user per hour. The panel and PWA reveal actions
  spend the same hourly bucket and module gate.

## Event bridge and alerts switch

Migration `1.2.0` (`sql/003-event-links.sql`) adds `paper_event_links`
(`record_id` copied for pending removals, `document_id` nullable on delete,
`source_field = 'expires_on'`, `synced_expires_on` as the reconciliation signal,
`removal_requested_at`, `dismissed_at`, `last_error`, `created_by`, timestamps
and RLS read through the owner-only `my_papers`) and `papers.alerts_enabled`
(default false) with the check `not alerts_enabled or expires_on is not null`.

The service uses only the Core `EventLinkPort` resolved with the caller and the
use case's transaction (`@027apps/core/api/event-links.js`):

- `createDocument`, `updateDocument`, `getDocumentDetail`,
  `listDocumentSummaries`, `deleteDocument`, `enableDocumentAlerts`,
  `disableDocumentAlerts` and the renewal transitions share the bridge.
- `documentEventInput` fills `startsAt` as `expires_on` (`YYYY-MM-DD`), the
  title as `Renew: {category label}` in the caller's locale (never subject or
  number) and only the future reminders from the document's `alert_days`
  (default 60/30/7) measured from the derived 09:00 anchor of
  `localization.timezone`.
- `update` rewrites the date and the reminder spec; changing other metadata
  never pushes. Changing `alert_days` with alerts on pushes `update` with the
  new offsets, so Dates cancels stale scheduled reminders (`spec_changed`) and
  arms the new ones. A failed push still saves the document and records
  `last_error` on the link, leaving `synced_expires_on` stale for the next
  read.
- Reads probe `available()` first: detail reconciles its live link (`get`,
  compare `startsAt` with `expires_on` and the reminder offsets with
  `alert_days`, `update` only if different, seal `synced_expires_on`); list
  reconciles only changed rows up to
  `RECONCILE_PER_PAGE`. A `get` `null` tries `create` once and, still `null`,
  marks `dismissed_at` and stops retrying until the explicit switch-on
  regenerates it (`remove` clears the dismissal, then `create`). With
  `available()` false nothing is touched and `event_link` is `null`.
- Pending removals (`removal_requested_at`) drain on the next read when the
  port returns, one idempotent `remove` per row, then the link row is deleted.
- The alerts switch starts false. Enabling requires an expiry and
  `available()`, calls `create` (or `update` on a live link) before responding
  and only persists `true` on success; with the port unavailable it answers
  `event_link_unavailable`, without an expiry `alerts_require_expiry`, on an
  archived document `document_archived`. Disabling calls `remove` first and
  preserves link and switch on failure (`event_link_sync_failed`). Removing
  the expiry turns the switch off and calls `remove`, or leaves a pending
  removal when the bridge is down.
- `paper_event_links` is invisible to `authenticated` for writes and its
  read policy only exposes links of the caller's own documents; the bridge has no job,
  no notification type, no `events`/`channels`/`requires` manifest entry and
  never imports another module.

Alerts do not notify by themselves: turning the switch on creates an all-day
event in Dates (`Renew: {category label}`) whose future reminders from
`alert_days` (default 60/30/7) are delivered as `dates.reminder` push
notifications by the Dates `remind` job
(module-jobs tick). The job accepts a reminder up to 24 hours late because the
GitHub-driven module-jobs tick is sparse (Dates 1.7.0); the device must have an
active push registration and notifications enabled. The panel, PWA and Android
helper near the switch explains this in the nine locales.

## Dashboard widgets

Migration `1.3.0` (`sql/004-widgets.sql`) adds `widget_metric(uid)` for the
panel's "Renewals in window" card and `widget_summary(uid)` for the app's
"Next renewal" card. Since 1.6.0 (`sql/007-owner-only.sql`) both count or
select only documents whose `owner_id = uid`, matching the service's owner-only
rule; a null `uid` counts nothing. `widget_metric` counts the caller's own
documents expiring within 60 days (`value`), documents in progress and expired
(`params`); `widget_summary` returns the days left, the category label and
`Next renewal` for the caller's closest upcoming document, or `No expiry date`
with zero. Both are `stable` SQL functions over the module schema and return
English keys that the clients translate with the module locales. `down` of
1.6.0 restores the 1.5.0 visibility-filtered bodies; `down` of 1.4.0 restores
the 1.3.0 metric body and drops the demo hooks; `down` of 1.3.0 drops both
functions.

## Demo hooks

Migration `1.4.0` (`sql/005-demo.sql`) registers `seed_demo` and `clear_demo` in
the manifest `demo`; since 1.8.0 (`sql/010-model-renewals.sql`) the demo
documents store `Demo · Identity card`, `Demo · Vehicle inspection` and
`Demo · Travel insurance` in `title` (with `subject` null) and `clear_demo`
matches by title. Migration `1.6.1` (`sql/008-demo-operator.sql`) made the
demo documents and holders belong to the installing admin when the Core passes
`ids.operator_id` (session installs from the panel or `POST /api/v1/demo`):
`owner_id` plus `created_by`/`updated_by` take that user id, so the owner-only
lists, widgets, panel, PWA and Android app show the demo data to the admin who
installed it and never to the demo accounts or anyone else. Without
`operator_id` (old callers and service keys) each demo user keeps owning one
neutral English demo document (`Demo · Identity card`, `Demo · Vehicle
inspection`, `Demo · Travel insurance`) with one closed renewal cycle, as in
1.6.0. Subjects, categories, dates, states and the renewal row are unchanged,
with no files, numbers or personal data. Since 1.7.0 (`sql/009-remove-holders.sql`)
the seed creates no holders: the three documents belong to the operator (or
each demo user without `operator_id`), a second seed returns zero counts and
`clear_demo` deletes those fixed demo documents by subject regardless of owner,
never another user's rows. `sql/008-demo-operator.down.sql` restores the 1.6.0
seed body, `sql/009-remove-holders.down.sql` restores the 1.6.1 seed/clear with
holders, and `sql/005-demo.down.sql` drops the hooks and restores the 1.3.0
`widget_metric` body without touching the schema or tables.

## Retention, deletion and clean uninstall

Retention is a constant, not a setting: the manifest's single job `retention`
(`job_retention`, schedule `30 3 * * *`, timeout 60 s, in migration 1.1.0)
deletes the `paper_numbers` row of every document whose `archived_at` is 30
days old or older. `papers.number_last4` is left untouched and the job is
idempotent; it returns `{"purged": n}` and has no notices. Live documents and
documents archived less than 30 days ago keep their full number.

Deleting a document (`DELETE /papers/{id}`) cascades its
number and renewal history. If the document has an event link and the port is
available, `remove(source)` runs before the delete and a failure keeps the
document and the link (`event_link_sync_failed`). If the bridge is unavailable
the delete proceeds: the link keeps `record_id`, sets `document_id` to null and
stamps `removal_requested_at`; the next owned-document read drains it with one
idempotent `remove` and deletes the row when the port answers.

### User purge hook (D16 / F-04 option B)

`DELETE /api/v1/users/{id}/purge` runs the Papers pre-purge hook
`purgeUserPapers` (`@027apps/papers/purge.js`) inside the purge transaction,
before `auth.users` is deleted. The host composes it after the Google cleanup
in `apps/admin/src/lib/user-purge.ts`; both run on the same transaction client
and a failure rolls the purge back.

- It deletes every document owned by the purged user, including archived ones,
  plus ownerless rows (`owner_id is null`) whose `created_by` is the user;
  `paper_numbers` and `paper_renewals` cascade with the document. Other users'
  rows are never deleted; their `created_by`, `updated_by`, renewal `actor_id`
  and link `created_by` are nulled by the existing `on delete set null`
  foreign keys.
- For every `paper_event_links` row of those documents, and for pending-removal
  links created by the user with no document, it first calls `remove(source)`
  on the Dates port (the same operation as `deleteDocument`), then deletes the
  link row. The Dates source event is physically deleted and its source terna
  freed, so nothing keeps pointing at a deleted paper; `dismiss` is not used
  because it keeps the source row and terna. A projected event shared with
  participants is removed with the document it was projected from; events
  owned by another user are untouched even when the purged user was a
  participant (the participant row keeps its display name with `user_id` null).
- If links exist and the port is unavailable or `remove` fails, the hook throws
  and the purge rolls back instead of deleting papers with a dangling event or
  stranding a pending removal on a deleted owner. Backup copies follow the
  configured retention (`docs/security/papers-retention-d16.md`).

## Expanded category catalogue (1.5.0)

Migration `1.5.0` (`sql/006-catalogue-expand.sql`) expands the closed
catalogue from 5 groups × 17 categories to 10 groups × 38 categories. It
inserts the missing categories, remaps documents (and the demo seed) from the
five moved keys (`personal.health_card` → `health.health_card`,
`personal.vaccination_certificate` → `health.vaccination_certificate`,
`health_travel.medical_insurance` → `health.medical_insurance`,
`health_travel.visa` → `travel.visa`,
`health_travel.travel_insurance` → `travel.travel_insurance`), drops the old
keys and aligns labels, `group_key`, `sort_order` and the `other.other`
fallback. Every group and category keeps its semantic colour token and icon in
the generated static catalogue and in the nine locales.

`sql/006-catalogue-expand.down.sql` restores the 1.4.0 catalogue (5 groups × 17
categories) and the 1.4.0 `seed_demo`, and it does not fail when documents
exist in categories added by 1.5.0: the five moved keys map back and documents
on the 21 brand-new categories are reassigned to `other.other` (the always
present fallback) before the extra rows are deleted, so the
`papers.category_key → paper_categories(key)` `on delete restrict` FK never
aborts the downgrade. No document is deleted.

## Owner-only documents (1.6.0)

Migration `1.6.0` (`sql/007-owner-only.sql`) removes the
household/private visibility model entirely:

- adds `owner_id uuid references public.profiles(id) on delete set null` to
  `paper_holders` and `papers`; existing rows are backfilled from `created_by`
  and, when that is null, from the holder's linked `user_id`. A row with
  neither candidate keeps `owner_id is null` and is invisible to every user
  (RLS and service never open it);
- scopes active holder names uniquely per owner and indexes both owner columns;
- recreates `my_paper_holders` and `my_papers` as `owner_id = core_current_user_id()`
  views and read policies on holders, documents, renewals and event links;
- drops `papers.visibility`;
- rewrites `widget_metric`, `widget_summary`, `seed_demo` and `clear_demo` to
  owner-only counts, rows and per-owner demo documents.

Documents created by the service always store the actor as `owner_id`; every
read and write checks `owner_id = actor`, and a foreign row is a uniform
`not_found`. The old `private_requires_holder_user` rule and `default_visibility`
setting disappeared in 1.6.0.

`sql/007-owner-only.down.sql` restores `papers.visibility`, the old views,
policies, widget bodies and demo seed, and drops the owner columns and indexes
without deleting rows.

## Holder removal (1.7.0)

Migration `1.7.0` (`sql/009-remove-holders.sql`) removes the holder concept
introduced in 1.0.0, which added no access rule under the owner-only model:

- drops `papers.holder_id`, its index and the `paper_holders` table and read
  policy, and recreates `my_papers` as `owner_id = core_current_user_id()`
  without `holder_id`;
- keeps the select policies of documents, renewals and event links through
  `my_papers`;
- recreates `widget_metric` and `widget_summary` with the same owner-only
  bodies, and `seed_demo`/`clear_demo` without holders (documents only, owned
  by the installing operator when `ids.operator_id` is present, otherwise by
  each demo user; `clear_demo` removes the three fixed demo subjects).
- Existing documents keep their `owner_id`, numbers and renewals.

`sql/009-remove-holders.down.sql` reintroduces `paper_holders`,
`papers.holder_id`, indexes, views, policies, the 1.6.1 demo hooks and one
restored holder per owner for every existing document, so the column is
`not null` again without losing rows.

`down` reverses in strict order: 1.8.0 restores the 1.7.0 widgets/demo hooks,
reassigns `personal.card` documents to `other.other`, restores `subject` from
`title`/`subject` and drops `papers.title` and `paper_renewals.number_last4`;
1.7.0 restores the holder table/column and
1.6.1 seed hooks; 1.6.1 restores the 1.6.0 `seed_demo` body (demo-user
ownership); 1.6.0 restores the 1.5.0 visibility schema and owner columns are
dropped; 1.5.0 restores the 1.4.0 catalogue and demo seed as described; 1.4.0
drops `seed_demo` and `clear_demo` and restores the 1.3.0 `widget_metric` body;
1.3.0 drops `widget_summary` and `widget_metric`; 1.2.0 drops
`paper_event_links` and `papers.alerts_enabled`; 1.1.0 drops `job_retention`
and `paper_renewals`; and 1.0.0 drops the `my_papers` view and the remaining
tables (`paper_numbers`, `papers`, `paper_categories`). The uninstaller removes
the module's settings, translations and registry row.
Uninstalling documents never calls the dates port or another module (K5):
event projections stay in the dates schema and that module hides orphans on
read.

## Title, renewal numbers and Card category (1.8.0)

Migration `1.8.0` (`sql/010-model-renewals.sql`) separates a document's name
from its subject and adds per-cycle renewal numbers:

- `papers.title text` (nullable, trimmed 1..120) is the name shown in lists,
  detail, due-soon, folders, widgets and search. Existing rows are backfilled
  with `title = btrim(subject)` and `subject` is cleared; `subject` now means
  the person or asset the document belongs to (optional, 1..60). Clients fall
  back to the localized category label when `title` is null.
- `paper_renewals.number_last4 text` (nullable, 1..4) snapshots the number in
  effect for each cycle. Existing cycles inherit the document's current
  `number_last4` as the best available snapshot. `start` and `cancel` record
  the current last4; `finish` records the pre-renewal last4 and, when given a
  replacement `number`, replaces `paper_numbers` and `papers.number_last4`.
  The retention job still purges archived full numbers after 30 days and
  leaves both `papers.number_last4` and cycle snapshots untouched.
- The closed catalogue gains `personal.card` (Card / Tarjeta) in the personal
  group, aligned to 10 groups × 39 categories; the generated catalogue and the
  nine locales carry its colour (`cyan`) and icon (`id-card`).
- `widget_summary` returns `coalesce(nullif(btrim(title), ''), category label)`
  as its detail; `seed_demo` writes demo names in `title` with `subject` null
  and `clear_demo` matches them by title. RLS is unchanged (owner-only).

`sql/010-model-renewals.down.sql` restores the 1.7.0 widget and demo bodies,
reassigns documents on `personal.card` to `other.other`, renumbers the 38-row
catalogue, copies `title`/`subject` back into `subject` (truncated to 60) and
drops the new columns without deleting rows.

## Configurable alert days (1.9.0)

Migration `1.9.0` (`sql/011-alert-days.sql`) adds
`papers.alert_days int[] not null default array[60, 30, 7]` with the
`papers_alert_days_valid` check (1..10 unique whole days 1..365). Existing
documents keep `[60, 30, 7]`, normalized and sorted descending on write.
`alert_days` is accepted on `POST /papers` and `PATCH /papers/{id}` (and the
MCP create/update tools), returned on every document projection, and on change
with alerts on is pushed to the linked Dates event through `EventLinkPort`
`update`, which applies the new `reminder_spec` (cancelling stale scheduled
offsets and arming the new ones). Invalid arrays (empty, duplicated, non-integer,
out of 1..365 or more than 10) answer `400 validation_failed`. The panel, PWA
and Android alert forms/detail edit the list with quick presets and a custom
1..365 day; `sql/011-alert-days.down.sql` drops the column, constraint and
helper function without deleting rows.
