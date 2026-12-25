# Papers

Personal papers and when each one expires. The technical module key is `papers`,
the public name is Papers (es Papeles), its branding is cyan (`#0E7490` /
`#22D3EE`) with the P folder icon, and its panel route is `/panel/papers`.

Documents are strictly **owner-only**: every row belongs to one user
(`owner_id`), and only that owner can list, read, update, archive, delete,
renew, reveal, toggle alerts or see it in widgets, folders, due-soon lists,
panel pages and MCP tools. There is no shared or household visibility setting
and no holder concept: a paper belongs directly to its owner.

## Requirements

- The Core's identity helper (`public.core_current_user_id()`), installed by the
  platform.
- Nothing else: the module owns its schema (`module_papers`) and never reads
  another module's tables or declares a dependency on another module.

## Install and activate

Install it from the panel (`Modules → Install`) and activate it. Installing
runs the 1.0.0 DDL (the initial 5 × 17 category catalogue, documents, renewal
state, the separate document number table and RLS), the 1.1.0 DDL
(`paper_renewals`, the append-only cycle history with its RLS, and the daily
`job_retention` function), the 1.2.0 DDL (`paper_event_links` and
`papers.alerts_enabled` with the `alerts_enabled => expires_on is not null`
check), the 1.3.0 DDL (`widget_metric` and `widget_summary`), the 1.4.0 DDL
(the Core demo hooks `seed_demo`/`clear_demo`), the 1.5.0 DDL (the expanded
closed 10 × 38 category catalogue remapping the five moved keys), the 1.6.0
DDL (`owner_id` on documents backfilled from `created_by` and the legacy
holder's linked `user_id`, owner-only views/policies, owner-only widgets and
demo hooks, and the removal of `papers.visibility`), the 1.6.1 DDL
(`seed_demo` assigns the demo documents to the installing admin carried in
`ids.operator_id`, falling back to the demo users when absent), the 1.7.0
DDL (drops the legacy `paper_holders` table and `papers.holder_id` column,
recreates the owner-only views/policies, widgets and holder-less demo hooks,
preserving every document, owner, number and renewal), the 1.8.0 DDL (`title`,
per-cycle renewal numbers and `personal.card`) and the 1.9.0 DDL
(`papers.alert_days` with its 1..10 unique whole-day 1..365 constraint,
defaulting existing documents to 60/30/7).
Activation makes it visible to the users it is granted to. Uninstalling
reverses the migrations in reverse order (1.9.0 → 1.8.0 → 1.7.0 → 1.6.1 → 1.6.0 → 1.5.0 →
1.4.0 → 1.3.0 → 1.2.0 → 1.1.0 → 1.0.0), drops the tables, views and widget
functions without leaving anything behind, and calls no other module.

Rows that predate 1.6.0 and have neither `created_by` nor a legacy holder
linked to a user keep `owner_id is null`: RLS and the service treat a null
owner as belonging to nobody, so a legacy orphan is never silently shared.
Profile deletes keep `on delete set null` (module FK convention); the Core
purge hook `purgeUserPapers` (`@027apps/papers/purge.js`) runs in the purge
transaction and physically deletes the purged user's documents (active and
archived), numbers, renewals and event links and removes their Dates
projections (D16 option B; see
[`docs/security/papers-retention-d16.md`](../../docs/security/papers-retention-d16.md)).

## Capabilities

- Closed category catalogue: 10 groups and 39 categories seeded in the module
  schema (Personal and identity, Family and children, Health, Work, Home,
  Vehicle, Education, Travel, Pets and Other); 1.8.0 adds `personal.card`
  (Card / Tarjeta), with `other.other` as the
  fallback that always exists. Migration 1.5.0 expands the 1.4.0 5 × 17 seed
  and maps the five moved keys (`personal.health_card` →
  `health.health_card`, `personal.vaccination_certificate` →
  `health.vaccination_certificate`, `health_travel.medical_insurance` →
  `health.medical_insurance`, `health_travel.visa` → `travel.visa`,
  `health_travel.travel_insurance` → `travel.travel_insurance`). The generated
  catalogue also carries each group and category's semantic `color` (an
  existing `--module-*` token name) and `icon` name, exposed by
  `/api/v1/papers/categories` and on document projections.
- Documents carry a mandatory category, optional title (document name, max
  120, fallback to the category label), subject (person or asset, max 60),
  issuer, dates, renewal state, number metadata, a per-document alerts
  switch and `alert_days` (configured reminders in days before expiry, default
  `[60, 30, 7]`, 1..10 unique whole days 1..365 normalized descending).
- Renewal state machine (`pending` / `in_progress` / `renewed`): explicit
  `start`, `cancel` and `finish` transitions only, no automatic transition;
  archiving never changes the state. `paper_renewals` keeps every cycle and a
  renewal that does not advance the expiry is refused with
  `expiry_not_advanced`.
- Document numbers in a separate table with no read policy for authenticated
  callers: listings and details expose only `number_last4`, and the full number
  is revealed only by `GET /api/v1/papers/{id}/number` (`Cache-Control:
  no-store`, 60 reveals per user per hour) for the document's owner.
- Expiry as a read-time projection (`@027apps/papers/expiry.js`):
  `days_left` from `expires_on` and today in `localization.timezone`, the visual
  60/30/7 bands, the due-soon block, the `none` state for documents without an
  expiry and the alerts-switch offer rule (expiry, not archived and event port
  available). The label is never persisted and no job writes it; nothing
  in these strings mentions events or promises reminders.
- Documents list projection (`@027apps/papers/list.js`): expiry order by
  default (expired first, no-expiry last), ordering by category (group order,
  category order, expiry), filters by category, group (key or its categories),
  state and expiry status, and `q` over title, subject and the translated
  category name.
- Event bridge and alerts switch (`@027apps/papers/event-bridge.js` and the
  service): the optional EventLinkPort creates, updates, reads and removes the
  event linked to a document's expiry. The expiry travels as a date-only
  `startsAt` (`YYYY-MM-DD`) so the event is all-day with its derived 09:00
  anchor in `localization.timezone`; only future reminders from the document's
  `alert_days` (default 60/30/7) are sent and the title is
  `Renew: {category label}` without subject or number.
  `alerts_enabled` starts off; enabling requires an expiry and `available()`
  and creates/updates the event before responding; the host injects
  `resolveHostEventLinkPort` (which registers the Dates factory in the current
  runtime before resolving, because serverless route bundles do not share the
  instrumentation hook's module instance) as `resolveEventLinkPort` in
  `documentsDeps()` and `handleDocuments()`; disabling or removing the
  expiry calls `remove(source)` (a failure keeps the link and switch, or leaves
  a pending removal when the expiry is removed). Changing `alert_days` while
  alerts are on pushes `update` with the new reminder spec so Dates cancels
  stale scheduled offsets and arms the new ones; `expires_on` changes keep the
  configured days. Reads reconcile lazily (detail always, list only changed
  rows up to `RECONCILE_PER_PAGE`) when the date or reminder spec differs, mark
  a link dismissed when `get` stays null after one `create`, and drain pending
  removals when the bridge returns. The bridge adds no job and no cross-schema
  FK; the module never imports `packages/dates` and never declares `events`,
  `channels` or `requires`. With the port unavailable `event_link` is null and
  no operation reaches it. The alerts form carries a helper in all nine
  locales explaining that turning alerts on lets Dates remind you before expiry
  and each configured day is one reminder; the detail shows a read-only summary
  of the switch state, link status and configured days, while the switch and
  days are only editable in the create/edit form. The message is only rendered
  while the dates port is available. On Android, turning alerts on asks for
  notification permission when it is not granted yet, and a document with
  alerts on warns when Android has notifications blocked with a shortcut to the
  system settings. Delivery is Dates' push (`dates.reminder`), so the device
  needs an active push registration and the notification master switch on.
- Retention, deletion and clean uninstall: the manifest declares a single daily
  job (`retention`, `30 3 * * *`, `job_retention`) that purges the full number
  of every document archived for 30 days or more while `number_last4` stays.
  Deleting a document with a link calls `remove` first when the bridge is
  available (a failure keeps the document and answers `event_link_sync_failed`);
  when the bridge is down the delete proceeds and leaves a pending removal
  (`removal_requested_at`, `document_id` null) drained on the next read when
  the port returns. Purging a Core user runs the pre-purge hook
  `purgeUserPapers` (`@027apps/papers/purge.js`): it deletes the user's
  documents (active and archived), numbers, renewals and event links, removes
  their Dates projections through `remove(source)`, and rolls back on port
  failure; other users' data and shared events are preserved (D16 option B,
  `docs/security/papers-retention-d16.md`). The panel detail carries the retention notice
  (`DocumentRetentionNotice`); the PWA and Android surfaces do not. Garbage
  collection of events is the dates module's job: uninstalling documents calls
  nobody (K5) and only its own `down` migrations remove its schema objects.
- Panel pages (`/panel/papers`, `/panel/papers/papers`): every page shows only
  the signed-in user's own documents. The overview shows the 60-day due-soon
  block, what is in progress and what is expired; the documents page filters by
  category, group, state and expiry band, orders by expiry or category, shows
  `days_left`, the localized expiry band and only the masked number, and opens
  the detail (`?document=<id>`) with category/group/subject, the reveal
  button, renewal history, renewal/archive/delete actions and a read-only alert
  summary with the state, link status and configured reminder days only with an
  expiry and an available event port; the create/edit form holds the alerts
  switch and reminder days editor (quick presets plus a custom 1..365 day) with
  a helper explaining Dates sends them and that each day is one reminder;
  the create/edit forms require a category
  grouped by the ten catalogue groups and ask about the event only when the
  port is available. Every page uses the module service
  (same owner-only rules as the API), mentions events only when the port is
  available, and states that files are stored only on the Android app: the
  panel manages metadata, never files.
- Folder view and remembered view (panel, PWA and Android): the list's
  `All | By category` selector keeps the flat filtered list or browses the
  closed 10 × 39 catalogue as folders (groups → categories with colour, icon
  and own count; opening a category shows its filtered rows; breadcrumbs
  go up). Counts and rows reuse the caller's own filtered summaries, so no API
  change is needed. The panel/PWA persist the last view and opened folder in
  `localStorage` (`027apps.papers.view`) and Android in its `papers.view`
  preference; missing, malformed or catalogue-missing values fall back to `All`.
  The preference stays on the device and is never sent to the server.
- Dashboard widgets (1.3.0, owner-only since 1.6.0; `widget_metric` for the
  panel and `widget_summary` for the app): both count or select only documents
  whose `owner_id = uid`. The panel metric reports the caller's own documents
  in the 60-day window, in progress and expired; the app summary returns the
  caller's next renewal with its days left and category label. Both return
  English keys translated by the module locales and never mention files or
  promise reminders. With a null uid nothing is counted.
- Demo hooks (1.4.0, owner-based since 1.6.0, operator-owned since 1.6.1,
  holder-less since 1.7.0): `seed_demo(ids)` and `clear_demo()` create and
  remove three neutral fictional documents (identity card, vehicle inspection
  and travel insurance) and one closed renewal cycle; the demo names live in
  `title` (subject null) and `clear_demo` matches by title; no files, numbers
  or personal data are seeded. Since 1.6.1 the documents belong to the installing
  admin (`ids.operator_id`) when the Core passes one, so the admin sees them in
  the owner-only panel, PWA and Android app while the demo accounts see
  nothing; without `operator_id` the 1.6.0 per-demo-user ownership is kept.
  The seed is idempotent and the clear removes only the fixed demo subjects,
  never a real user's rows.
- MCP tools (`papers_list`, `papers_get`, `papers_create`, `papers_update`
  and the optional `papers_delete`): read tools use `papers:read`, write tools
  use `papers:read_write`, all go through the same use cases as the API (zod
  validation, category catalogue check, actor trace, idempotency, alerts switch
  and the optional dates bridge), only ever touch the caller's own documents,
  and none accepts or returns files or reveals the full number. The HTTP/MCP
  create and update schemas tolerate a legacy `visibility` field from older
  Android builds and ignore it. See [`docs/mcp.md`](docs/mcp.md).
- Settings: none (`manifest.settings` declares no module settings; the old
  `papers.default_visibility` setting was removed in 1.6.0).
- Locales: English, Spanish, Catalan, Italian, French, German, Portuguese,
  Galician and Basque labels for categories, states, expiry copy and panel
  pages, including the short list label and the `≤ 7/30/60` band labels.

The API routes live under `/api/v1/papers` with `papers:read` and
`papers:read_write`, strict zod validation, the ADR 0007 envelope, optional
`Idempotency-Key` replay through Core `withIdempotency`, cursor pagination for
the paper list, a strict JSON-only contract with no file routes and an OpenAPI
registry kept in step by `pnpm check:openapi`. See
[`docs/api.md`](docs/api.md).

## Configurable alert days (1.9.0)

Migration `1.9.0` (`sql/011-alert-days.sql`) adds
`papers.alert_days int[] not null default array[60, 30, 7]` and the immutable
`paper_alert_days_valid(int[])` function with the `papers_alert_days_valid`
check constraint: 1..10 unique whole days between 1 and 365 (empty, duplicated,
0 or >365 are rejected; the API additionally normalizes the list in descending
order). Existing documents keep the 60/30/7 cadence through the default.
`sql/011-alert-days.down.sql` drops the constraint, column and function without
deleting any document, renewal or event link.

- `@027apps/papers/alert-days.js` exposes `DEFAULT_ALERT_DAYS = [60, 30, 7]`,
  `normalizeAlertDays` and `sameAlertDays`; `create`/`update` accept
  `alert_days`, default to 60/30/7 on create and reject invalid lists with
  `validation_failed` (`field: "alert_days"`). The document projection includes
  `alert_days` on list, detail, create and edit responses and over MCP.
- The bridge builds `reminders` from `alert_days` (future offsets only) and
  pushes `update` when `alert_days` changes with alerts on. Dates applies the
  new `reminder_spec` on `update`, cancelling stale scheduled offsets with
  `spec_changed` and arming the new ones; `create`, delete and disabling alerts
  work as before. Dates' `dates.reminder` push job still delivers the reminders
  (24-hour grace).
- Panel (`/panel/papers`) and PWA (`/app/papers`) show a read-only summary of
  the alerts state, link status and configured days on the detail, while the
  create/edit form offers the alert days editor when alerts are on (toggle plus
  removable chips, quick presets and a custom 1..365 day, maximum 10; mobile-
  friendly, nine locales). Android does the same: the detail is read-only and
  the create/edit form holds the switch and days editor. The helpers explain
  that alerts turn on the expiry notice and that each configured day is one
  reminder sent by Dates before expiry.
