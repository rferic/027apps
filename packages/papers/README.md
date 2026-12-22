# Papers

Family papers, their holders and when each one expires. The technical module
key is `papers`, the public name is Papers (es Papeles), its branding is cyan
(`#0E7490` / `#22D3EE`) with the P folder icon, and its panel route is
`/panel/papers`.

## Requirements

- The Core's identity helper (`public.core_current_user_id()`), installed by the
  platform.
- Nothing else: the module owns its schema (`module_papers`) and never reads
  another module's tables or declares a dependency on another module.

## Install and activate

Install it from the panel (`Modules → Install`) and activate it. Installing
runs the 1.0.0 DDL (holders, the initial 5 × 17 category catalogue, documents,
renewal state and visibility, the separate document number table and RLS), the
1.1.0 DDL (`paper_renewals`, the append-only cycle history with its RLS,
and the daily `job_retention` function) and the 1.2.0 DDL
(`paper_event_links` and `papers.alerts_enabled` with the
`alerts_enabled => expires_on is not null` check), the 1.3.0 DDL
(`widget_metric` and `widget_summary`), the 1.4.0 DDL (the Core demo hooks
`seed_demo`/`clear_demo` and the visibility-filtered `widget_metric`) and the
1.5.0 DDL (the expanded closed 10 × 38 category catalogue, remapping the five
moved keys and keeping `seed_demo` on `travel.travel_insurance`), and
seeds its settings and nine locales; activation makes it visible to the users
it is granted to. Uninstalling reverses the migrations in reverse order
(1.5.0 → 1.4.0 → 1.3.0 → 1.2.0 → 1.1.0 → 1.0.0), drops the six tables, their views and
widget functions without leaving anything behind, and calls no other module.

## Capabilities

- Closed category catalogue: 10 groups and 38 categories seeded in the module
  schema (Personal and identity, Family and children, Health, Work, Home,
  Vehicle, Education, Travel, Pets and Other), with `other.other` as the
  fallback that always exists and never gets deleted. Migration 1.5.0
  expands the 1.4.0 5 × 17 seed, moves the five categories that change group
  (`personal.health_card` → `health.health_card`,
  `personal.vaccination_certificate` → `health.vaccination_certificate`,
  `health_travel.medical_insurance` → `health.medical_insurance`,
  `health_travel.visa` → `travel.visa`,
  `health_travel.travel_insurance` → `travel.travel_insurance`) and remaps
  existing documents; its `down` restores the 1.4.0 catalogue, maps the five
  moved keys back and reassigns documents on brand-new categories to
  `other.other` before deleting the extra rows, so the `on delete restrict`
  FK never blocks a rollback. The generated
  catalogue also carries each group and category's semantic `color` (an
  existing `--module-*` token name) and `icon` name; both are static package
  metadata exposed by `/api/v1/papers/categories` and on document projections
  (`category_color`, `category_icon`, `group_color`, `group_icon`) and painted
  consistently by the panel, PWA and Android clients.
- Holders with an optional linked user, documents with a mandatory category, an
  optional subject and issuer, dates, renewal state and `household`/`private`
  visibility. A `private` document is visible only to the user linked to its
  holder, and changing a holder's linked user (to another user or to null) while
  it owns a private document is refused with `private_requires_holder_user`, so
  ownership cannot be transferred by relinking.
- Renewal state machine (`pending` / `in_progress` / `renewed`): explicit
  `start`, `cancel` and `finish` transitions only, no automatic transition;
  archiving never changes the state. `paper_renewals` keeps every cycle and
  a renewal that does not advance the expiry is refused with
  `expiry_not_advanced`.
- Document numbers in a separate table with no read policy for authenticated
  callers: listings and details expose only `number_last4`, and the full number
  is revealed only by `GET /api/v1/papers/{id}/number` (`Cache-Control:
  no-store`, 60 reveals per user per hour).
- Expiry as a read-time projection (`@027apps/papers/expiry.js`):
  `days_left` from `expires_on` and today in `localization.timezone`, the visual
  60/30/7 bands, the due-soon block, the `none` state for documents without an
  expiry and the alerts-switch visibility rule (expiry, not archived and event
  port available). The label is never persisted and no job writes it; nothing
  in these strings mentions events or promises reminders.
- Documents list projection (`@027apps/papers/list.js`): expiry order by
  default (expired first, no-expiry last), ordering by category (group order,
  category order, expiry), filters by category, group (key or its categories),
  state and expiry status, and `q` over holder, subject and the translated
  category name.
- Event bridge and alerts switch (`@027apps/papers/event-bridge.js` and the
  service): the optional EventLinkPort creates, updates, reads and removes the
  event linked to a document's expiry. The expiry travels as a date-only
  `startsAt` (`YYYY-MM-DD`) so the event is all-day with its derived 09:00
  anchor in `localization.timezone`; only future 60/30/7 reminders are sent and
  the title is `Renew: {category label}` without holder, subject or number.
  `alerts_enabled` starts off; enabling requires an expiry and `available()`
  and creates/updates the event before responding; disabling or removing the
  expiry calls `remove(source)` (a failure keeps the link and switch, or leaves
  a pending removal when the expiry is removed). Reads reconcile lazily
  (detail always, list only changed rows up to `RECONCILE_PER_PAGE`), mark a
  link dismissed when `get` stays null after one `create`, and drain pending
  removals when the bridge returns. The bridge adds no job and no cross-schema
  FK; the module never imports `packages/dates` and never declares `events`,
  `channels` or `requires`. With the port unavailable `event_link` is null and
  no operation reaches it.
- Retention, deletion and clean uninstall: the manifest declares a single daily
  job (`retention`, `30 3 * * *`, `job_retention`) that purges the full number
  of every document archived for 30 days or more while `number_last4` stays.
  Deleting a document with a link calls `remove` first when the bridge is
  available (a failure keeps the document and answers `event_link_sync_failed`);
  when the bridge is down the delete proceeds and leaves a pending removal
  (`removal_requested_at`, `document_id` null) drained on the next read when
  the port returns. The panel detail carries the retention notice
  (`DocumentRetentionNotice`); the PWA and Android surfaces do not. Garbage
  collection of events is the dates module's job: uninstalling documents calls
  nobody (K5) and only its own `down` migrations remove its schema objects.
- Panel pages (`/panel/papers`, `/panel/papers/papers`,
  `/panel/papers/holders`): the overview shows the 60-day due-soon block,
  what is in progress and what is expired; the documents page filters by
  category, group, holder, state and expiry band, orders by expiry or category,
  shows `days_left`, the localized expiry band and only the masked number, and
  opens the detail (`?document=<id>`) with category/group/subject, the reveal
  button, renewal history, renewal/archive/delete actions and the alerts switch
  only with an expiry and an available event port; the create/edit forms
  require a category grouped by the ten catalogue groups and ask about the
  event only when the port is available. The holders page creates, renames,
  links, archives and deletes empty holders. Every page uses the module service
  (same visibility rules as the API), mentions events only when the port is
  available, and states that files are stored only on the Android app: the
  panel manages metadata, never files. The generic module settings page shows
  `default_visibility` and names no bridge when there is none.
- Folder view and remembered view (panel, PWA and Android): the list's
  `All | By category` selector keeps the flat filtered list or browses the
  closed 10 × 38 catalogue as folders (groups → categories with colour, icon
  and visible count; opening a category shows its filtered rows; breadcrumbs
  go up). Counts and rows reuse the visible documents already filtered by the
  non-folder filters, so no API change is needed. The panel/PWA persist the
  last view and opened folder in `localStorage` (`027apps.papers.view`) and
  Android in its `papers.view` preference; missing, malformed or
  catalogue-missing values fall back to `All`. The preference stays on the
  device and is never sent to the server.
- Dashboard widgets (1.3.0, `widget_metric` for the panel and `widget_summary`
  for the app): both count or select only documents visible to the caller
  (`household` or the caller's own `private` documents), matching the service
  and the B5 panel rule. The panel metric reports the visible documents in the
  60-day window, in progress and expired (visibility-filtered since 1.4.0); the
  app summary returns the next visible renewal with its days left and category
  label. Both return English keys translated by the module locales and never
  mention files or promise reminders.
- Demo hooks (1.4.0): `seed_demo(ids)` and `clear_demo()` in the manifest
  `demo` create and remove three neutral fictional documents (identity card,
  vehicle inspection and travel insurance) with three demo holders and one
  closed renewal cycle; no files, numbers or personal data are seeded, the seed
  is idempotent and the clear removes only its fixed `Demo · …` rows and demo
  holders.
- MCP tools (`papers_list`, `papers_get`, `papers_create`, `papers_update`
  and the optional `papers_delete`): read tools use `papers:read`, write tools
  use `papers:read_write`, all go through the same use cases as the API (zod
  validation, category catalogue check, actor trace, idempotency, alerts
  switch and the optional dates bridge), and none accepts or returns files or
  reveals the full number. See [`docs/mcp.md`](docs/mcp.md).
- Settings: `papers.default_visibility`.
- Locales: English, Spanish, Catalan, Italian, French, German, Portuguese,
  Galician and Basque labels for categories, states, expiry copy, panel pages
  and widget strings, including the short list label and the
  `≤ 7/30/60` band labels.

The API routes live under `/api/v1/papers` with `papers:read` and
`papers:read_write`, strict zod validation, the ADR 0007 envelope, optional
`Idempotency-Key` replay through Core `withIdempotency`, cursor pagination for
the paper and holder lists, a strict JSON-only contract with no file routes
and an OpenAPI registry kept in step by `pnpm check:openapi`. See
[`docs/api.md`](docs/api.md).
