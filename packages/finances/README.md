# Finances

Shared groups, bank accounts, statement imports, learned rules and yearly cost
per envelope. The technical module key is `finances`, the public name is **Finances**
(localized as **Finanzas** in Spanish), the public slug is `finances` and its
API lives at `/api/v1/finances`. MCP tools live at `/mcp/finances` with the
`finances_` prefix.

**Terminology.** The panel, PWA and Android call the shared container a group
(Spanish «Grupo», English «Group»). The API, JSON fields (`account_id`,
`account`, `accounts`) and database tables keep the `accounts` names. A real
bank account is always «Cuenta bancaria» (Bank account).

## Name field capitalization

User-entered name-like fields capitalize the first letter of every word without
changing the rest, both in the mobile/web keyboard default and in the saved
value. The value is trimmed; existing uppercase letters and acronyms stay as
typed (`IBERDROLA`, `BBVA`), accented initials are uppercased (`águeda` →
`Águeda`) and hyphens or spaces start a new word (`maría-josé` → `María-José`).
This applies to new edits and submissions only; stored data is not migrated.

- **Panel:** new group name and bank account name/institution
  (`finances-accounts-panel.tsx`), the same fields in the import creation
  dialogs (`finances-import-creation-dialogs.tsx`), the envelope name in the
  envelopes page (`finances-envelopes-manager.tsx`) and the editable member
  display name (`member-profile-form.tsx`).
- **PWA:** new group name and bank account name/institution in the home and
  import flows (`home-forms.tsx`, normalized again by the server actions in
  `app/app/finances/actions.ts`).
- **Android:** group name and bank account name/institution in the creation
  sheets (`FinancesAccountSheets.kt`), with
  `KeyboardOptions(capitalization = KeyboardCapitalization.Words)`.

Email addresses, amounts, dates, IBAN last four digits, search/filter fields,
category keys, rule patterns and bank concepts are not changed. Beneficiary is a
closed picker (no free-text input) and Android/PWA have no envelope
creation/edit form, so they have no envelope name field to normalize. Shared
helpers: `capitalizeName` in
`apps/admin/src/lib/name-case.ts` and `financesCapitalizeName` in
`FinancesState.kt`.

## Requirements

- The Core's identity helper (`public.core_current_user_id()`), installed by the
  platform, and the Core's `currencies`, `profiles`, `settings`,
  `api_idempotency` and module tables.
- For AI interpretation (CSV, XLSX and PDFs, including scanned PDFs without a
  text layer): a Core AI connector configured in Administración → IA
  (`public.ai_connectors`) and the connector/model selected in the module's
  `finances.ai` setting. Without a connector, CSV, XLSX and PDFs with a text
  layer are parsed deterministically and a scanned PDF fails with
  `pdf_requires_vision`.
- `SETTINGS_ENCRYPTION_KEY`: signs the 2-hour review token and is reused by the
  Core to encrypt connector keys. Missing or malformed keys fail closed.
- The module owns its schema (`module_finances`) and never reads another
  module's tables.

## Install and activate

Install it from the panel (`Modules → Install`) and activate it. The module is
private (`is_public: false`) and granted per member or category. Installing
runs, in order:

> **Pre-release identity correction (2026-12-15):** the technical key was
> corrected from `finanzas` to `finances` before any production install. The
> pre-release migrations 1.0.0–1.6.0 were edited in place (the manifest is now
> 1.14.0 after the owner-approved recurring expenses, missing-statement
> reminder, group-scoped home widget, expanded shopping categories and external
transfers changes). An environment that installed the old key (for example
> staging) must uninstall `finanzas` with the previous build and then install
> and activate `finances`; there is no in-place upgrade path from the old key.
> An already-installed `finances` needs the module updated/reinstalled to apply
> the 1.8.0 palette, 1.9.0 monthly budgets, 1.10.0 recurring overrides, 1.11.0
> statement reminders, 1.12.0 group-scoped home widget, 1.13.0 shopping
> category and 1.14.0 external transfers migrations; never edit the staging database by hand.

- `1.0.0` (`sql/001-init.sql`): shared accounts, members and membership audit
  (`member_events`), bank accounts (only `iban_last4`, never a full IBAN),
  envelopes, the closed catalogue (14 groups; 60 leaves seeded by 1.0.0 and 69
  after the additive 1.13.0 shopping and 1.14.0 transfers migrations; including the `banca`
  savings/investment root and keeping `finance.fees` in `finance`) and the five
  closed attribute domains, with RLS on every table.
- `1.1.0` (`sql/002-rules.sql`): learned/manual rules, durable amount-anchored
  exceptions and `learned_from` traceability, with RLS.
- `1.2.0` (`sql/003-imports.sql`): confirmed `imports`, `movements` with their
  batch occurrence ordinal, and `movement_decisions`, with RLS.
- `1.3.0` (`sql/004-concepts.sql`): `concept_patterns`, seeded with 27 variable
  generic patterns, with read-only RLS for authenticated callers.
- `1.4.0` (`sql/005-widgets.sql`): `widget_imports(uid)` for the panel metric
  `finances.metric`.
- `1.5.0` (`sql/006-summary.sql`): `widget_summary(uid)` for the app home
  widget `finances.summary`.
- `1.6.0` (`sql/007-demo.sql`): the `seed_demo(ids)` and `clear_demo()` hooks
  for the Core demo dataset.
- `1.7.0` (`sql/008-category-icons.sql`): adds `color_slot` and `icon` to
  `category_groups` and `icon` to `categories`, and reapplies the curated
  icon/colour seed to an existing installation (the generated `down` drops the
  columns; fresh 1.0.0 installs already create them).
- `1.8.0` (`sql/009-category-palette.sql`): widens the `category_groups`
  `color_slot` check from the eight envelope tokens to 14 group tokens and
  assigns one distinct colour to each of the 14 groups; the `down` restores the
  eight-token check and the 1.7.0 mapping. `envelopes.color_slot` keeps its own
  eight-token check and is untouched.
- `1.10.0` (`sql/011-recurring.sql`): `recurring_series_overrides` keyed by
  `(account_id, series_key)` with `status` `confirmed`/`muted`, `updated_by`
  and timestamps, RLS read policy by membership and a `down` that drops only
  that table and policy. No movement or budget table changes.
- `1.11.0` (`sql/012-statement-reminders.sql`): adds
  `bank_accounts.statement_reminder_enabled` (default `true`),
  `statement_reminder_log` (one row per bank account and previous month,
  `(bank_account_id, month)` primary key, RLS read policy by membership), the
  `statement_reminders_at(now, days, timezone)` core used by tests and the
  dispatcher entry point `job_statement_reminders()`. The `down` drops the two
  functions, the log table and policy and the added column only.
- `1.12.0` (`sql/013-widget-summary-group.sql`): scopes `widget_summary(uid)` to
  the first active group by name so its month spending, imports, recent imports
  and budgets all belong to the same group; the `down` restores the 1.11.0
  definition from `010-budgets.sql`.
- `1.13.0` (`sql/014-shopping-categories.sql`): adds eight shopping leaves
  (`shopping.home`, `shopping.sports`, `shopping.toys`, `shopping.books`,
  `shopping.gifts`, `shopping.jewelry`, `shopping.pets`, `shopping.general`)
  after `shopping.personal_care` with `insert ... where not exists`, so the
  upgrade is additive and idempotent and never renumbers existing rows; the
  `down` removes only those eight keys when no rule or movement references
  them. The 1.13.0 catalogue has 14 groups × 68 leaves with the same 74 icons.
- `1.14.0` (`sql/015-other-transfers.sql`): adds the external-transfers expense
  leaf `otros.transferencias` under the `otros` group with `insert ... where
  not exists`, separated from the internal own-account transfer; the `down`
  removes only that key when no rule or movement references it. The catalogue
  is now 14 groups × 69 leaves with the same 74 icons.

Then it seeds its seven settings (`default_currency`, `ocr_enabled`,
`max_file_mb`, `max_pages`, `ai`, `statement_reminder_enabled` and
`statement_reminder_days`); activation makes the
module visible to the users it is granted to. Because `finances.ai` was added
without changing the module version (1.6.0 at the time), a staging environment
with an already-installed Finances must reinstall the module to seed that
setting; the 1.7.0 icon/colour, 1.8.0 palette, 1.9.0 budgets, 1.10.0 recurring,
1.11.0 reminder, 1.12.0 widget-scope and 1.13.0 shopping-category and 1.14.0 external-transfer migrations
are applied by updating/reinstalling the module in staging (never by editing
the staging database by hand).
Uninstalling reverses the migrations and drops the schema; `clear_demo()` runs
first so demo data does not block the uninstall.

## Capabilities

- **Panel pages:** `overview` is the module home and group chooser (the
  group's "Inicio" overview was removed); entering a group opens its
  `movements` tab by default. `bank-accounts` (`/panel/finances/bank-accounts`:
  the group's bank accounts with add-bank flow, per-bank missing-statement
  reminder switch, empty state, viewer read-only and the owner's clear-data /
  archive-group actions), `members` (roles, email invitations, last-owner
  protection, super_admin owner assignment for orphaned accounts), `imports`
  (confirmed records only: period, account, created/skipped, connector/model,
  checksum), `import` (upload + in-memory review + movements list and
  correction), `movements` (`/panel/finances/movements`: filters, detail,
  classification correction), `recurring` (`/panel/finances/recurring`:
  recurring expenses and upcoming charges with estimated monthly/annual cost,
  confirm/silence/restore), `budgets`, `rules` (`/panel/finances/rules`: create
  manual rules and edit/silence/delete them as owner or member, the variable
  concepts section backed by `concept_patterns`, viewer read-only),
  `envelopes` (`/panel/finances/envelopes`: list
  the group's report envelopes and create or edit their name and colour through
  `POST/PATCH /envelopes`, viewer read-only), `report` (filters,
  spending by envelope/category/beneficiary, category drill-down, yearly cost
  per envelope, work/banca/income/internal blocks and CSV export) and
  `categories` (`/panel/finances/categories`: read-only, searchable list of the
  14 groups with their colour tile and icon and the 69 nested leaves with
  icons, showing key, localized label and colour accent).
- **Catalogue colours and icons (1.7.0, 14 distinct slots since 1.8.0):** each
  of the 14 groups has its own `color_slot` from the 14-token palette (teal,
  cyan, amber, orange, rose, emerald, violet, fuchsia, blue, sky, slate, red,
  indigo, lime; home teal, utilities cyan, food amber, vehicle orange, health
  rose, family emerald, leisure violet, shopping fuchsia, finance blue, banca
  sky, internal slate, income lime, otros red, trabajo indigo), with distinct
  light and dark tokens in panel/PWA CSS (`--module-*`, `.fin-slot-*`) and
  Android (`FinancesIcons.kt`). Envelopes keep their own eight-token check.
  Every group and leaf carries a stable icon key from the shared icon registry
  (`packages/core/src/icons/registry.json`, exposed as `@027apps/core/icons`;
  `@027apps/finances/icons.js` keeps the Finances helpers as thin aliases).
  The spec §5.1 table is the curated source; `scripts/generate-catalogue.mjs`
  validates every icon key against the registry and regenerates the TS
  catalogue, the locale files (preserving UI copy), the 1.13.0 shopping
  migration and down, and manifest digests. The applied 1.0.0 seed, 1.7.0
  icon/colour migration and 1.8.0 palette migration are frozen and only their
  digests are verified. The eight 1.13.0 shopping leaves reuse existing
  registry icons. Panel and PWA paint the shared `Icon` component, and Android
  mirrors the same names and paths through the generated `AppIcons.kt`
  (`FinancesIcons.kt` aliases it and keeps the 14 slot colours). The API
  returns `group.color_slot`, `group.icon` and
  `leaf.icon` in `/catalogue` and `/categories`; panel, PWA and Android show
  icons/colours in pickers, movements and reports (the full category list
  screen lives in the panel; PWA/Android show them in pickers and report).
- **Settings:** `finances.default_currency`, `finances.ocr_enabled`,
  `finances.max_file_mb` (1..4, default 4), `finances.max_pages` (default 60),
  `finances.ai` (connector + model + prices + token limits, with ordered
  fallbacks, edited on the standard module settings page with a connector →
  model control loaded from the provider through the connector and a link to
  Settings → AI to create connectors), `finances.statement_reminder_enabled`
  (global missing-statement reminder switch, default true) and
  `finances.statement_reminder_days` (1..31, default 14). Connectors (provider
  account and credential) come from the Core's Administración → IA
  (`ai_connectors`); the module never stores a key. There is **no**
  `finances.ai_connectors` setting and no separate settings page. There is no
  storage setting: statements are never persisted.
- **Missing statement reminder (1.11.0):** the scheduled job
  `statement_reminders` (`*/30 * * * *`, timeout 30 s) checks each active bank
  account of each active group. When the previous calendar month (instance
  timezone, `localization.timezone`, UTC fallback) is not covered by a
  confirmed import (`period_start <= month start` and `period_end >= month end`)
  and the local date is at least `finances.statement_reminder_days` (default
  14) days after that month's last day, every active owner of the group gets a
  push notice `finances.statement_missing` (target `user`, resource naming the
  bank account, group and `YYYY-MM` month). No reminder is sent without import
  history, for archived bank accounts or groups, for ownerless groups, or when
  the global switch or the bank account's `statement_reminder_enabled` switch
  is off; `statement_reminder_log` guarantees at most one notice per bank
  account and previous month across runs and restarts. The per-bank switch is
  exposed in the bank-account management UI of panel, PWA and Android (owner or
  member can change it, a viewer reads it disabled) through
  `PATCH /api/v1/finances/accounts/{id}/bank-accounts/{bankId}` and the new
  Android 0.26.22 notification category. Reset group data (#460) keeps both the
  per-bank switch and the dedupe log. The job reads its settings and the
  instance timezone from the Core dispatcher's `app.module_settings` and
  `app.instance_timezone` session values; the job schedule is frequent so the
  sparse external ticker still finds a due slot and the pass itself verifies
  the calendar. Docs: `docs/settings.md` and `docs/api.md`.
- **MCP tools (read-only):** `finances_list_accounts`,
  `finances_list_movements` and `finances_report`, all requiring
  `finances:read`, served at `/mcp/finances` from
  `apps/admin/src/lib/mcp/finances.ts` and reading through
  `@027apps/finances/accounts.js`, `movements.js` and `report.js` with active
  membership filtering. There is no write tool in v1; see `docs/mcp.md`.
- **Group-first entry and bank-account filter (panel, PWA and Android):**
  opening Finances starts on the list of the caller's accessible groups instead
  of a mixed workspace; choosing a group opens its private workspace on the
  Movimientos tab by default (Movimientos, Informe/Report, Presupuestos,
  Recurrentes, Cuentas bancarias, Miembros and the panel's
  imports/rules/categories pages), with a clear "Groups"/"Change group" path
  back and deep links/push notifications that open the named group directly on
  Movimientos. Importing is a general **Import statement** action inside a
  group (Android module header/group row, PWA group bar, panel module tab
  row), not a module tab: the import route (`/panel/finances/import`,
  `/app/finances/import` and the Android import destination) stays reachable
  by URL, notification, deep link and that action, while the Finances manifest
  `admin_pages` keeps the page for routing and the panel nav hides it. Returning
  from the import destination goes back to the previous tab (with the discard
  confirmation when a review is active), and the import subpage shows only its
  header with Back and no tab row. The
  old group "Inicio"/overview tab is gone: its bank-account management moved to
  the Cuentas bancarias tab, its member block stays in Miembros, and legacy
  group overview links redirect to Movimientos (or the group list). Panel
  routes use `/panel/finances` as the chooser and
  `/panel/finances/<page>?account=<groupId>` for the workspace; PWA uses
  `/app/finances` without `account` as the chooser and `?account=<groupId>` on
  its workspace pages (a missing or invalid group redirects to the chooser; a
  legacy `/app/finances?account=<id>` redirects to Movimientos); Android starts
  in the chooser and enters the selected group's workspace on Movimientos.
  Panel admins list every group in the chooser and can open the read-only bank
  accounts and members pages of groups they do not belong to (read-only group
  data, member management, and super_admin orphaned-group owner assignment);
  group data routes remain membership-scoped. Inside a group with more than one active bank account,
  Informe/Report, Movimientos, Presupuestos and Recurrentes share a "Bank
  account" filter (all bank accounts or one), persisted while moving within the
  group and cleared when switching group; with one or zero bank accounts the
  filter is hidden. The API scopes the same reads server-side with optional
  `account_id` and validated `bank_account_id` query parameters on report
  (and CSV export), movements (and bulk reclassification filters), budgets and
  recurring; a foreign or unknown bank account answers `not_found`, a malformed
  id `validation_failed`, without leaking another group's data.
- **Monthly budgets by category group (1.9.0):** optional per-account budget
  for a personal-spending group (`home`, `utilities`, `food`, `vehicle`,
  `health`, `family`, `leisure`, `shopping`, `finance`, `otros`) in base
  currency minor units; `GET /budgets` returns each configured budget with the
  month's `spent_minor` (same netting as personal spending in the report),
  `remaining_minor`, `percent` and `status` (`ok`, `warning` at >=80 %,
  `exceeded` at >=100 %, exact integer comparison), `PUT /budgets/{groupKey}`
  upserts (`owner`/`member`) and `DELETE` removes idempotently (`viewer` is
  `forbidden`; non-personal or unknown groups fail with `invalid_group`).
  Confirmation (`POST /imports`) adds `budget_alerts` when the new movements
  push a budgeted group and month to a strictly worse status (`ok` to
  `warning`/`exceeded`, `warning` to `exceeded`); groups already over the
  threshold or lowered by a refund stay quiet. `POST /accounts/{id}/reset`
  keeps budgets (configuration) untouched. Panel report, PWA report and
  Android report show progress bars with 80/100 % warnings, add/edit/remove
  controls for editors and read-only progress for viewers, plus import alerts.
  Budget warnings are in-app only (no push notifications).
- **Recurring expenses and upcoming charges (1.10.0):** deterministic
  detection from confirmed personal-spending movements (no AI), grouped by
  normalized concept, with `source` `detected`/`marked` and `status`
  `detected`/`confirmed`/`muted`. Marked series (`recurring = 'yes'`, nature
  `subscription` or category `leisure.subscriptions`) always surface even with
  one occurrence; auto-detected series need at least 2 occurrences with a
  monthly (or weekly/biweekly/quarterly/annual) cadence and jitter tolerance,
  exclude generic bank keys and irregular categories (`shopping`,
  `food.groceries`, `food.restaurants`, `food.cafes`). Each series carries
  label, category/group keys, average and last amount, occurrence count,
  first/last seen dates, frequency and nominal interval, estimated next date,
  monthly/annual cost, and a >10 % price-change signal. `GET /recurring`
  returns totals excluding muted series; `PUT /recurring/{seriesKey}` stores a
  confirmed/muted override idempotently in `recurring_series_overrides` (owner
  or member; viewer forbidden; non-member not found; archived conflict);
  `DELETE /recurring/{seriesKey}` restores to detected. Reset clears
  overrides because they were derived from the wiped movements. Panel
  (`/panel/finances/recurring`), PWA (`/app/finances/recurring`, Recurring tab)
  and Android (Recurring tab) show summary totals, rows ordered by next
  estimated date, badges (estimated/price change/status), confirm, silence,
  restore and a show-silenced toggle; viewers read only. The missing-statement
  reminder switch lives on each bank-account row (editable for owner/member,
  disabled for viewers).
- **Dashboard widgets:** `finances.summary` (app; migrations 1.5.0, 1.9.0 and
  1.12.0, one group's month spending, recent imports and the current month's top
  budgets by warning/exceeded state) and `finances.metric` (panel; migration
  1.4.0, imports this month and monthly consumption spend).
- **REST API:** accounts and bank accounts, members and roles, statement
  extraction, import confirmation (with additive `budget_alerts`) and history,
  movement listing and correction, catalogue/categories, concept dictionary,
  rules (including manual creation), monthly budgets, recurring expenses (list
  and status overrides), report and CSV export, and report envelopes
  (including creation and editing). See `docs/api.md` for every route, scope,
  idempotency requirement and error reason.
- **Privacy — the statement never persists:** files, copies and raw model
  responses are discarded in the request; only confirmed imports, movements and
  rule decisions are stored. The review token carries metadata only (account,
  bank account, user, period, currency, checksum outcome, row count and AI
  connector/model when AI ran; never rows or amounts) and expires in 2 hours.
  Only `iban_last4` is stored; a full IBAN is rejected and the extraction
  prompt asks the model to omit it. Connector keys never leave the Core and are
  never returned by this module.
- **Domain rules engine** (`@027apps/finances/domain/rules.js`): versioned
  concept normalisation, deterministic rule priority with explicit tie
  reporting, per-movement exceptions anchored to account + bank account +
  normalised concept + amount + date, and confirmation feedback that creates or
  updates rules without rewriting confirmed movements. The `concept_patterns`
  dictionary marks variable concepts (Bizum, transfers, card settlements,
  direct debits...); those never create a concept rule, while explicit rules
  with an amount or counterparty anchor still apply. Their review confidence
  never goes above `medium`. The flag can be toggled from the review or the
  panel/API (`GET /concepts`, `PATCH /concepts/{id}`), recording reason, actor
  and timestamp.
- **Statement extraction** (`@027apps/finances/extraction.js`): parses one
  uploaded statement in memory.
  - **AI-first interpretation:** when `finances.ocr_enabled` is true and
    `finances.ai` selects a connector/model, every format goes to the Core
    gateway first with the shared prompt v5 (any bank or language, decimal
    comma or dot, thousands separators, currency symbols/suffixes, multiple
    date formats, preamble/footer lines, any row order, never invent data, and
    a per-movement `model_estimate` confidence calibrated from how
    identifiable the merchant or concept is) and the spec §8.3 zod schema.
    PDFs are attached; CSV is sent as decoded text; XLSX visible rows are
    converted to bounded TSV (never the raw file). Large CSV/XLSX statements
    are split into chunks sized from the selected model's `maxOutputTokens`
    (20–80 rows per chunk), repeating the preamble and header rows in each
    part. Each part asks the model to keep the movements in the exact order
    they appear in that part (without reordering or reversing them, even when
    a date repeats) and to fill `opening_balance_minor`,
    `closing_balance_minor`, `total_in_minor` and `total_out_minor` only when
    the part literally labels them as statement-level values; it must never
    derive them from row balances, the running `Saldo` column or an
    available-balance header such as `Saldo disponible`. The parts are
    interpreted in parallel under a bounded pool (at most
    five chunks in flight), so a 380-row statement takes about the wall time of
    a single model call. Each part retries once and splits in half on an
    invalid/truncated answer (left before right); results merge in original
    chunk order regardless of completion order (rows, source offsets, metadata
    opening/closing, checksum and deduplicated warnings). Merged opening and
    closing are kept only when every non-null part value agrees, and totals
    only when every part reports the same non-null value; differing, summed or
    partial per-slice metadata is dropped to null so the checksum derives the
    opening/closing and running-balance continuity from the rows instead of
    fabricating a mismatch. A chunk that still
    fails throws the AI error after the in-flight chunks settle, and the service
    falls back deterministically with the `deterministic_fallback` warning. A
    statement over `MAX_AI_MOVEMENTS` (500) fails cleanly into the deterministic
    fallback. The review keeps `format`
    (`csv`/`xlsx`/`pdf`), records connector/model/prompt version in the token,
    drops invalid rows (`ai_rows_dropped:N`) and applies the calculated
    confidence. For an AI-proposed row with a concrete category and no matched
    rule, `model_estimate >= 0.8` with an ok checksum is `high`, an explicit
    estimate `0.5..< 0.8` or a `null`/absent estimate is `medium`, an explicit
    estimate `< 0.5` is `low`, and an unverifiable checksum caps it at
    `medium`; checksum mismatch, OCR, unknown category or missing concept stay
    `low`. A row without an AI category proposal is never raised by the
    estimate, matched rules win over AI proposals and keep the rule
    confidence, and a variable-category row never goes above `medium`. Only a
    scanned PDF without a text layer gets the `ocr`/low confidence reason.
  - **Stateless chunked phases (CSV/XLSX clients):** the panel, PWA and Android
    app no longer ask one invocation to run every chunk. They call
    `POST /extractions` (plan), then one `POST /extractions/part` per chunk
    with at most three in flight (each part retried once on a network/5xx/AI
    unavailability failure), then `POST /extractions/complete`, which merges
    and runs the same finalization as `/extract`. The process identity is a
    signed 30-minute `plan_token` binding the uploaded file's chunk hashes and
    the caller/account/bank/currency/locale; each part returns a signed
    `part_token` binding its canonical outcome hash; the server stores nothing
    (no statement, chunks or extraction rows, so there is nothing to clean and
    no cleanup job). PDFs, `mode: "single"` plans and over-limit statements
    keep the legacy `/extract` path; a part that still fails after its retry
    falls back to `/extract?deterministic=1` and returns the deterministic
    review with `deterministic_fallback`. The progress modal shows
    "Interpreting batch X of Y" while chunks run.
  - **Deterministic fallback:** if the AI call fails, CSV/XLSX and text-layer
    PDFs fall back to the deterministic parser when it succeeds and the review
    gets the `deterministic_fallback` warning, shown as a compact notice at the
    top of every review step in the panel, PWA and Android app (categories may
    be missing); otherwise the AI error is surfaced. Corrupt/empty/unsupported/
    oversized files fail before any provider call.
  - **Without AI configured:** CSV and XLSX use a stored or detected bank
    profile (delimiter, encoding, date and decimal formats, signed amount or
    debit/credit columns); a PDF with a visible text layer is read locally with
    `unpdf` and goes through the same tabular pipeline; a PDF without a real
    text layer fails with `pdf_requires_vision`. Encrypted PDFs fail with
    `pdf_encrypted`.
  - Every path applies the account rules, verifies the statement checksum
    (`ok` / `mismatch` / `unverifiable`), computes per-row confidence (the
    `ocr` reason applies only to a scanned PDF without a text layer, not to AI
    interpretation of text statements; AI-proposed categories use the model
    estimate as described above; variable-category concepts keep a `medium`
    ceiling with `category_variable`). Before building the review it compares
    the parsed rows with the bank account's stored movements using the same
    dedupe key and occurrence ordinal as confirmation: already-imported rows
    are excluded from `rows` and counted in `already_imported_count`
    (`already_imported_all` when none remain), each remaining row carries its
    `occurrence` ordinal and `identical_in_batch` is recalculated over the new
    rows only. Checksum, rules, confidence and AI metadata describe the full
    parsed statement. It returns the review plus an HMAC-SHA256 token (2 h)
    carrying metadata only; an all-existing statement returns HTTP 200 with
    empty rows and a zero-row token that cannot confirm anything. The module
    writes nothing during extraction: only
    the Core gateway records `ai_usage` on an AI path. The XLSX reader is
    built on Node's `zlib`; the PDF text-layer reader is `unpdf` 3.1.0 (MIT,
    with its bundled serverless PDF.js build under Apache-2.0 and its
    sub-licences in the package), with no native binary and no network access of
    its own.
- **Panel import review** (`admin/import`): the module page loads the caller's
  accounts, bank accounts, envelopes, localized catalogue and latest confirmed
  movements, and the panel wrapper injects the client review screen and the
  movements list. Extraction orchestrates `POST /api/v1/finances/extractions`
  → bounded parallel parts → `complete` for CSV/XLSX (legacy `/extract` for
  PDFs and `mode: single`, with `?deterministic=1` fallback) and the progress
  modal shows the current batch of chunks; the review
  lives only in React memory (a banner warns that closing or reloading loses
  it; no storage API, cookie or URL carries the rows). The table edits
  category, the five attributes, envelope, row selection, per-row `learn_rule`
  and drops rows; identical rows warn with a shortcut to drop one; a
  `mismatch`/`unverifiable` checksum shows the declared versus calculated
  values and requires explicit acknowledgement before confirming. The review
  Partial already-imported statements show a notice with the skipped count and
  only new rows in the review; a fully already-imported statement never opens
  the review but shows a clear notice on the upload screen and clears the
  picked file. Rows are grouped for review by normalised concept and direction
  (debit and credit stay separate so credits never inherit a charge decision);
  each concept card shows the actual concept text, count, selected total,
  confidence summary and whether a rule will be learned or updated; its *See
  movements* action opens a modal on top of the review (panel/PWA dialog,
  Android full-screen or bounded-width dialog whose open concept survives
  recomposition with `rememberSaveable`) with the concept header (name,
  direction, count and total) and the same read-only movement list with
  per-row selection, identical-row warning and drop controls. Escape/Back,
  Close and backdrop dismiss the modal without changing the review or its
  scroll position; there is no inline expansion under the cards. The review has adaptive steps: **step 1 — blocking
  concepts** lists only concept groups with blocking issues (missing category or
  attributes, mixed proposals) plus the checksum acknowledgement, and one card
  resolves every occurrence of its concept; a mixed concept blocks until the
  reviewer applies one classification to all its rows or sends it to individual
  resolution. **Step 2 — confirmations** shows the summary (destination, period,
  currency, concepts, movements, total, omitted/dropped rows, rules to learn or
  update, concepts matched to an existing rule, individual movements, identical
  rows, confidence and checksum) followed by one card per non-blocking concept
  with one learn-rule control (default on for new non-variable concepts, off for
  existing matched rules shown as "Existing rule", off for variable categories),
  the variable-category toggles and a concept-level classification editor that
  applies to every row of the concept; editing a concept (or an individual
  movement in step 3) opens a modal with explicit *Save changes* and *Cancel*
  instead of inline fields, and Cancel, Escape or backdrop closes the draft
  without saving. While extraction or confirmation is in flight a full-screen
  blocking progress dialog shows the existing progress message and cannot be
  dismissed with Escape or backdrop; the Android review composes its concept
  cards lazily with a `LazyColumn` (only visible cards), every client
  memoizes the derived review snapshot (statuses, concept groups, blockers,
  summary, step totals) once per immutable state copy so Back/step changes
  stay immediate on 375-row statements, and confirmation sets its submitting
  state synchronously (blocking double submits) before building the payload:
  Android builds the payload off the main thread, and panel/PWA render the
  blocking overlay before preparing the request. *Confirm import* is disabled with an
  inline reason if an edit creates a blocker and *Back* returns to step 1 with
  all edits intact. Review cards (blocking, confirmation and the individual
  step 3 cards) and edit modal headers show the classification as prominent
  chips: the category chip carries the catalogue leaf icon and group colour
  (or a visible *No category* warning when uncategorised; the PWA/panel
  translate it as «Sin categoría») and every closed attribute — nature,
  recurrence, cost type, beneficiary, reimbursable and envelope — is its own
  labelled chip with an icon, wrapping freely with no horizontal scroll. The
  category control in the classification editor is a searchable picker
  (PWA/panel modal dialog, Android bottom sheet): a combobox trigger showing
  the current icon, colour and label opens a search box that filters leaves
  and group labels case- and diacritic-insensitively, hides groups without
  matches, keeps the uncategorised/unchanged option reachable, shows a *No
  results* message and restores icons/colours in every row; keyboard arrow
  keys, Enter and Escape work with listbox/combobox ARIA and focus management.
  `nature = one_off` is labelled **Regular expense** (Spanish «Gasto
  ordinario», in all nine languages) so it no longer contradicts a recurring
  ordinary expense, and a subscription is always recurring `yes` and fixed
  cost: the shared pure helper `normalizeClassificationCoherence`
  (`packages/finances/src/coherence.ts`) enforces
  `nature = 'subscription' => recurring = 'yes' && cost_type = 'fixed'` on
  every classification change, concept copy, confirm payload and PWA edit
  patch (Android mirrors it in `financesNormalizeCoherence`), and extraction
  review rows, confirmation and movement corrections normalise contradictory
  AI proposals or legacy rows server-side without a migration or stored-value
  rename. Choosing Subscription in the editor auto-sets and locks Recurring to
  "Yes (subscription)" and Cost type to "Fixed (subscription)" with the helper
  copy «A subscription is always recurring and fixed cost.»; contradictory
  options are disabled and leaving Subscription unlocks them keeping the last
  valid values. `recurring = yes` with the renamed ordinary expense remains
  valid. While a review is active the PWA and Android hide the
  group row, module tabs and bank filter so the concept cards start on the
  first screen. Outside a review the module tabs stay in one single sliding
  row that scrolls horizontally instead of wrapping onto a second line; the review header is a single row (title, step chip, discard
  action) plus one group · bank · period line, the in-memory and
  already-imported notices are compact note lines, the blocker summary is one
  inline line above the concept cards, a passing checksum collapses to one
  green line whose detail table expands on demand (mismatch/unverifiable keep
  the full acknowledgement card), and the step 2 confirmation summary is a
  compact expandable line with its key totals as chips. **Step 3 — individual
  movements** appears only when a
  concept is marked "Do not remember", is a variable category or was sent to
  individual resolution: its selected movements are edited one by one with the
  full classification editor and never learn a rule (`learn_rule = false`);
  when there are none the step is skipped and Confirm runs from step 2 (step
  indicator adapts between 2/2, 2/3 and 3/3). Toggling a concept back to
  concept-level review preserves its edits where sensible. One action confirms the selected batch with a
  fresh `Idempotency-Key`, then reports created rows, skipped rows with their
  reason and a link to the movements. The
  movements list on the same screen opens a correction dialog that calls
  `PATCH /api/v1/finances/movements/{id}`. The upload step rejects files over
  4 MB before requesting with the `file_too_large_over_4mb` reason (the panel,
  app and PWA show the localized 4 MB message).
- **Import confirmation** (`@027apps/finances/confirm.js`, `confirmImport`):
  the only writer of confirmed movements. It verifies the signed review token
  (signature, expiry, user, account and bank account), validates the edited
  rows with zod, requires explicit checksum acknowledgement for `mismatch` and
  `unverifiable`, deduplicates only against already stored movements while
  keeping identical rows of one batch distinct by occurrence ordinal, and
  writes the import record, movements and learned rules (or updates) in one
  transaction with rollback on any failure. It uses the Core
  `withIdempotency` contract over `public.api_idempotency` with endpoint
  `finances/imports`, so the same `Idempotency-Key` replays the previous answer
  without duplicating the import. `learn_rule = false` skips rule learning and
  changing a category updates the rule for future imports without rewriting
  earlier movements. Rule learning is applied once per normalised concept;
  when confirmed movements of one concept carry conflicting destinations the
  confirmation skips learning that concept instead of overwriting one rule, and
  rows marked `learn_rule = false` (including the individual step 3) never
  create or update a rule. Per-row `category_variable` marks or unmarks the
  concept in `concept_patterns`.
- **Movement correction and bulk reclassification**
  (`@027apps/finances/movements.js`, `correctMovement` / `bulkUpdateMovements`):
  single correction patches only the classification of a confirmed movement
  (category, the five closed attributes and envelope), checks active membership
  and rejects a `viewer`, validates the catalogue and cross-field invariants,
  records an audited `override` decision with before/after classification and
  replays a repeated `Idempotency-Key` without writing a second decision.
  `POST /api/v1/finances/movements/bulk` previews (`dry_run`) or applies one
  partial classification to the movements of one group matching the exact list
  filters (shared `movementFilterConditions` builder so list and bulk cannot
  drift): `dry_run` returns the matched count, a bounded 20-row sample and
  `distinct_concepts`/`learn_rule_possible` without writing; the real call
  validates every merged row, updates only changed rows and inserts one audited
  `override` decision per changed row in one transaction (reapplying the same
  changes is a counted no-op with no duplicate decision), caps at 5000 rows
  (`too_many_movements`) and, when `learn_rule` is true with every affected
  movement sharing one `normalized_concept`, upserts the active exact
  account-scope confirmation rule (`confirmation`, `created_by` actor, hits
  behavior of confirmation rules); several concepts fail with
  `multiple_concepts` and no writes. Viewers are `forbidden`, non-members
  `not_found`. Panel, PWA and Android expose the action as a two-step dialog
  or sheet: choose partial changes (leave fields unchanged), preview the
  affected movements, confirm, see the updated count and optionally update the
  merchant rule only when the preview reports one shared concept.
  `listMovements` and `listImportOptions` feed the panel's movements list and
  import selectors through active membership.
- **Android app:** the Finances module starts on the group chooser and entering
  a group opens its Movimientos tab by default (the old group Home/Inicio tab
  is gone); the Cuentas bancarias tab lists the group's bank accounts with the
  add-bank flow, empty state and per-bank missing-statement reminder switch
  (read-only for viewers), with shortcuts back to Movimientos and Informe, and
  the Miembros tab keeps members, roles, invitations, leaving and reset; import
  extracts a PDF/CSV/XLSX (CSV/XLSX through the stateless plan/part/complete
  phases with bounded concurrency, one retry per part, deterministic fallback
  and batch progress in the modal; PDFs keep the legacy path)
  and keeps the review in memory with the same concept-grouped
  adaptive flow (step 1 resolves blocking concepts and checksum
  acknowledgement, step 2 confirms concept cards with one learn-rule control
  each, and optional step 3 edits no-record, variable or individually resolved
  movements without learning a rule; Back preserves the ViewModel state),
  using a full-screen Compose Dialog while extracting or confirming (blocking
  and non-dismissable with Back) and for the concept/movement editor (Back
  cancels without saving, Save disabled while invalid); the import destination
  opens from the group's general Importar/Import statement action
  (`finances-open-import`), a compact icon-and-label action in the group row
  next to Change group (not a full-width button), with no module tabs, Back returns to the previous
  tab and the result actions switch to Movimientos or Presupuestos and close
  it; import shows a notice for omitted already-imported movements and, when
  the whole statement already existed, keeps the upload screen with a clear
  notice and no review; Movimientos supports filters, detail and
  classification correction plus the bulk reclassification sheet (choose
  partial changes, preview, confirm, optional rule update for one shared
  concept) hidden for a viewer; movement and report filters include "No
  envelope", and a failed initial load offers Retry instead of the empty-group
  state; the report supports filters, category and leaf drill-down
  (a leaf row opens its own detail with its total, share of the parent group
  and movement count, filters preserved, and back returns to the group detail
  then the full report; Android system Back follows the same path) and yearly
  cost; the report tab includes the monthly budgets section with
  progress bars, thresholds and add/edit/remove controls (read-only for a
  viewer), and the import result lists budget alerts with a shortcut to
  budgets; category pickers, filter sheet, movements and report show each
  category's icon and group colour (palette mirrored in `FinancesIcons.kt`);
  the app home widget `finances.summary` shows month spending, recent imports
  and up to three budget bars of the current month; the Recurring tab shows
  recurring expenses with estimated monthly/annual totals, average and last
  amount, next estimated date, price-change/estimated/status pills and
  confirm/silence/restore (read-only for viewers, with a show-silenced toggle);
  the Bank accounts tab (Cuentas bancarias) lists the group's bank accounts
  with the add-bank flow, empty state and each bank account row's
  missing-statement reminder switch (owner or member can add/toggle it; a
  viewer sees it read-only), and tapping the `finances.statement_missing` push
  opens Finanzas on the affected group's Movimientos tab.
- **PWA** (`/app/finances`, `/app/finances/movements`, `/app/finances/report`,
  `/app/finances/budgets`, `/app/finances/recurring`, `/app/finances/import`,
  `/app/finances/bank-accounts`, `/app/finances/members`): `/app/finances` is
  the caller's group chooser and entering a group opens Movimientos; the
  Cuentas bancarias tab lists the group's bank accounts, adds bank accounts
  with an empty state and exposes the per-bank reminder switch (read-only for
  viewers), and the Miembros tab keeps member management (an owner adds
  members by email, changes roles, removes them and may leave, while the last
  owner is protected). Every group page's group bar carries the general
  Importar/Import statement action linking to
  `/app/finances/import?account=<id>` (plus `bank_account` when a bank filter
  is active); on the import page there is no tab row, no selected Import pill
  and a clear back link to Movimientos, and the review focus mode still hides
  the module chrome while a review is active. The import screen accepts CSV, XLSX or PDF up to 4 MB
  (CSV/XLSX run the stateless plan/part/complete phases with batch progress and
  deterministic fallback; PDFs keep the legacy path)
  (60 pages), applies the same already-imported notices and review filtering as
  the panel, and keeps the review in memory with the same category, closed
  attributes, envelope, beneficiary/reimbursable, remove-row, `learn_rule`,
  variable-category toggle (`category_variable` variable / "always this
  category, remember it") and checksum acknowledgement controls as the panel,
  with the same concept-grouped adaptive review (blocking concepts first,
  concept confirmation cards with one learn-rule control each and an optional
  step 3 for no-record, variable or individually resolved movements without
  learning a rule; Back preserving edits), with the same full-screen modal
  editor (Cancel/Escape discard) and blocking full-screen progress overlay
  while extracting or confirming; the
  movements list includes the same two-step bulk reclassification sheet
  (preview count/sample, rule checkbox only for one shared concept, refresh
  after apply) and hides it for a viewer; category
  and group labels come
  localized from the request locale. Movimientos
  lists confirmed movements with date-range, multi-category, attribute and
  envelope filters (a compact Filters button with removable chips) and
  corrects classification through `PATCH /api/v1/finances/movements/{id}` with
  an idempotency key. The report is read-only with the same filters and shows
  personal spend (excluding internal, work and savings),
  envelope/category/beneficiary breakdowns, the twelve monthly envelope
  buckets, the work block and the savings block. Category rows are grouped by
  the localized closed catalogue and open a drill-down with leaf subcategory
  amounts and shares plus the report filtered to that category, preserving the
  date range and other filters and recomputing the totals, with back
  navigation. Leaf rows in the group detail are links (`detail=<leafKey>` plus
  `categories=<leafKey>` and the rest of the active query) that open the leaf
  detail: icon, leaf label, parent group context, total, share of the parent
  group, movement count and the report filtered to that leaf, with a back link
  to the group detail (`category=<groupKey>`) and deep-link/refresh support.
  Category pickers, filters, movements and report show the
  catalogue icon and group colour; the full category list screen is panel-only.
  The report also carries the monthly budgets card (progress, thresholds,
  add/edit/remove for owners/editors, read-only for viewers), the app home
  card shows compact budget progress for the current month, and the import
  result lists budget alerts with a link to monthly budgets. The recurring tab
  (`/app/finances/recurring`) shows recurring expenses and upcoming charges
  with estimated monthly/annual totals, next estimated date, badges and
  confirm/silence/restore (viewers read-only, show-silenced toggle). Each bank
  account row on the Cuentas bancarias tab exposes the missing-statement
  reminder switch through a server action (owner/member editable, viewer
  read-only). The app home screen renders the same `finances.summary`
  dashboard card as the app (formatted in the request locale); no FCM,
  connector configuration or rules editing appear in the PWA.
- **Account, bank-account, filter and report use cases**
  (`@027apps/finances/accounts.js`, `@027apps/finances/filters.js` and
  `@027apps/finances/report.js`): active-membership account reads with the
  `orphaned` flag, creation of a shared account (enabled instance currency,
  caller as first owner) and its bank accounts (same base currency, only the
  IBAN last four), the shared movement filter (date range, categories, the
  five closed attributes and envelope), read-only envelope lists and the pure
  report aggregation over a date range plus a calendar year. The report
  excludes `internal.*`, `trabajo.*`, `banca.*` and `income.*` from personal
  spending, reports work, banca, income and internal in their own blocks, and
  supports grouping by category, envelope or beneficiary.
- **Envelopes:** `GET /envelopes` exposes the account's active envelopes to
  the clients and import review; `POST /envelopes` and `PATCH /envelopes`
  (panel `/panel/finances/envelopes`) create and edit them for owners/members
  with `Idempotency-Key`, keeping viewers read-only. Android and PWA keep
  consuming the envelope list read-only. The schema, RLS, seed/demo data and
  report filters support them.
- **Manual rules:** `POST /rules` (panel `/panel/finances/rules`, owners and
  members, `Idempotency-Key`) creates an account-scoped manual rule with the
  same normalised pattern and classification coherence as learned rules;
  Android and PWA keep their existing rule consumers and do not add a creation
  form in this change.
- **What is an envelope («sobre»)?** Envelopes are optional budget pots for a
  goal such as holidays or Christmas. A movement is assigned to one during
  review or with a rule; the report groups spending and the yearly cost by
  envelope and keeps movements without one under «No envelope» so totals add
  up. The report, its empty states and the envelope pickers on Android, PWA
  and the panel explain this with the localized hint so the concept is not
  assumed. The report now orders categories and leaf subcategories by absolute
  share descending and draws a share progress bar on each category row on all
  three clients; it also adds `by_cost_type`, `by_nature`, `by_recurring` and
  `by_reimbursable` breakdowns (rows `{ key, amount_minor, count }`, ordered by
  absolute amount descending, keys localized client-side, `none` = «Not set»)
  rendered in Android, PWA and the panel with label, amount, share and bar.
  The existing attribute filters apply to those breakdowns like the rest of
  the report. The report also exposes `monthly_categories` (`{ month,
  total_minor, by_group: [{ key, amount_minor, count }] }`): personal spending
  per month stacked by catalogue category group over the report range,
  zero-filled and capped to the last 24 months, respecting every active filter
  (so filtering `nature=subscription` over the last year shows each month's
  subscription evolution). Android, PWA and the panel draw it as a stacked
  monthly bar chart with the catalogue group colours, a wrapped legend,
  accessible per-month labels and a collapsible monthly data table; an empty or
  all-zero range shows the existing empty state. The monthly chart now carries a
  y-axis with 3–4 compact rounded ticks (e.g. `0 €`, `50 €`, `100 €` or
  `1,5 mil €`, localized and masked on Android) and subtle horizontal
  gridlines behind the bars. Each month column is an interactive button
  (keyboard focusable, Enter/Space and Escape on web; button semantics with
  selected state on Android) that previews on hover/focus and pins on
  tap/click or toggles off when tapped again; the detail card/region under the
  chart (or the Android selected card) shows the long month name, the total and
  the per-category-group breakdown with icon/colour and amount, plus a clear
  action. The yearly envelope mini charts (PWA and Android) scale each envelope
  to its own 0..max axis with compact ticks, and each of the twelve month bars
  is tappable/clickable to show `month · amount` under the bar row (masked on
  Android); the panel's yearly block stays a table that already prints every
  month and the total. Category drill-down has two levels on all three
  clients: leaf rows in the group detail are interactive, and opening one
  shows the leaf detail (icon, leaf label, parent group, total, share of the
  parent group and movement count) with the report filtered to that leaf,
  active filters and period preserved, back navigation leaf → group → report
  and category breakdown hidden below the leaf. Panel URLs use
  `detail=<leafKey>` with `categories=<leafKey>`; the PWA accepts `detail` and
  `category` and resolves the key against the catalogue groups and leaves, so
  a leaf deep link reloads on both web clients.

## Demo data

Migration `1.6.0` registers `seed_demo(ids)` / `clear_demo()` in the manifest's
`demo` block. When `demo.enabled` is on (and never in production unless
`ALLOW_DEMO_DATA=true`), `POST /api/v1/demo` creates the demo users and the
`Familia Demo` shared account (owner Ana, member Luis, viewer Marta) with two
Spanish bank accounts (`Cuenta nómina` and `Tarjeta`), four envelopes
(`Coche`, `Casa`, `Vacaciones`, `Colegio`), one learned Mercadona rule, one
confirmed import and ten realistic Spanish movements covering personal
spending, income, savings (`banca`), work (`trabajo`) and an internal transfer.
`clear_demo()` deletes only the `Familia Demo` account and cascades its
movements/imports/rules; a second seed is a no-op returning zero accounts.

## Verification

- Package unit tests: `pnpm --filter @027apps/finances test`.
- Database suites (require the local Supabase stack): `pnpm --filter db-tests
  test src/modules/finances.test.ts src/modules/finances-confirm.test.ts
  src/demo/service.test.ts`.
- Full local verification including the Finances happy path:
  `scripts/verify-local.sh`.
