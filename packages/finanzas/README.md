# Finances

Shared bank accounts, statement imports, learned rules and yearly cost per
envelope. The technical module key is `finanzas`, the public slug is `finances`
and its API lives at `/api/v1/finances`.

## Requirements

- The Core's identity helper (`public.core_current_user_id()`), installed by the
  platform.
- Nothing else: the module owns its schema (`module_finanzas`) and never reads
  another module's tables.

## Install and activate

Install it from the panel (`Modules → Install`) and activate it. Installing
runs the 1.0.0 DDL (shared accounts, members, bank accounts, envelopes and the
closed 14 × 60 category catalogue, including the `banca` savings/investment
root), the 1.1.0 rules table (learned rules, durable amount-anchored exceptions,
RLS and `learned_from` traceability) and
the 1.2.0 confirmation tables (`imports`, `movements` with their batch
occurrence ordinal and `movement_decisions`, all with RLS), the 1.3.0
concept dictionary (`concept_patterns`, seeded with 27 variable generic
patterns, with RLS) and the 1.4.0 dashboard widget function
(`widget_imports`), then seeds its settings; activation makes it visible to the
users it is granted to. Uninstalling reverses the migrations and drops the
schema.

## Capabilities

- Panel pages: overview, members, imports, import, movements, rules (including
  the variable-concepts section backed by `concept_patterns`) and report.
- Settings: `finanzas.default_currency`, `finanzas.ocr_enabled`,
  `finanzas.max_file_mb` (1..4, default 4) and `finanzas.max_pages`. AI
  connectors come from the Core's Administración → IA (`ai_connectors`), using
  the ordered active global connectors with the gateway fallback; there is no
  per-module connector setting.
- MCP tools (read-only): `finances_list_accounts`, `finances_list_movements`
  and `finances_report`, all requiring `finanzas:read`, served at `/mcp/finances`
  from `apps/admin/src/lib/mcp/finanzas.ts` and reading through
  `@027apps/finanzas/accounts.js`, `movements.js` and `report.js` with active
  membership filtering; see `docs/mcp.md`.
- Dashboard widgets: `finanzas.summary` (app; resolved by `widget_summary(uid)`
  installed in migration 1.5.0, with month spending and recent imports) and
  `finanzas.metric` (panel, imports this month and monthly consumption spend
  through `widget_imports`, migration 1.4.0).
- Read API for clients: `GET /accounts` and `GET /envelopes` (accounts, bank
  accounts and envelopes), `GET /movements` (filters by account, date range,
  categories, the five closed attributes and envelope, paginated) and
  `GET /report` (spending by envelope/category/beneficiary, yearly cost per
  envelope, separate work, savings and internal blocks).
- The statement never persists: files, copies and raw model responses are
  discarded in the request; only confirmed imports and movements are stored.
- Domain rules engine (`@027apps/finanzas/domain/rules.js`): versioned concept
  normalisation, deterministic rule priority with explicit tie reporting,
  per-movement exceptions anchored to account + bank account + normalised
  concept + amount + date, and confirmation feedback that creates or updates
  rules without rewriting confirmed movements. The `concept_patterns`
  dictionary marks variable concepts (Bizum, transfers, card settlements,
  direct debits...); those never create a concept rule, while explicit rules
  with an amount or counterparty anchor still apply. The flag can be toggled
  from the review or the panel/API (`GET /concepts`, `PATCH /concepts/{id}`),
  recording reason, actor and timestamp.
- Deterministic CSV/XLSX/PDF extraction (`@027apps/finanzas/extraction.js`):
  parses one uploaded statement in memory. CSV and XLSX use a stored or
  detected bank profile (delimiter, encoding, date and decimal formats, signed
  amount or debit/credit columns); a PDF with a visible text layer is read
  locally with `unpdf` and goes through the same tabular pipeline and per-bank
  profile, so it costs no AI tokens. A PDF without a real text layer
  (scanned/image or only hidden text) is sent through the Core AI gateway with
  the PDF attached; the model's answer is validated with zod against the spec
  §8.3 schema, invalid rows are dropped and counted (`dropped_rows` +
  `ai_rows_dropped:N` warning), and an unknown category becomes `null` (never
  guessed). Encrypted PDFs fail with `pdf_encrypted` and a scanned PDF without
  a configured connector fails with `pdf_requires_vision`. Every path applies
  the account rules, verifies the statement checksum (`ok` / `mismatch` /
  `unverifiable`), computes per-row confidence (including `ocr` on the vision
  path and a `medium` ceiling with `category_variable` for variable-category
  concepts) and marks `identical_in_batch` rows without dropping them, and
  returns
  the review plus an HMAC-SHA256 token (2 h) carrying metadata only (connector
  id, model and prompt version included when AI ran). The module writes
  nothing: only the Core gateway records `ai_usage` on the vision path, and
  the document bytes, rows and raw model answer are discarded with the
  request. The XLSX reader is built on Node's `zlib`; the PDF text-layer
  reader is `unpdf` 3.1.0 (MIT, with its bundled serverless PDF.js build under
  Apache-2.0 and its sub-licences in the package), with no native binary and no
  network access of its own.
- Panel import review (`admin/import`): the module page loads the caller's
  accounts, bank accounts, envelopes, localized catalogue and latest confirmed
  movements, and the panel wrapper injects the client review screen and the
  movements list. Extraction calls `POST /api/v1/finances/extract`, the review
  lives only in React memory (a banner warns that closing or reloading loses
  it; no storage API, cookie or URL carries the rows), the table edits
  category, the five attributes, envelope, row selection, per-row
  `learn_rule` and drops rows, identical rows warn with a shortcut to drop one,
  and a `mismatch`/`unverifiable` checksum shows the declared versus calculated
  values and requires explicit acknowledgement before confirming. One action
  confirms the selected batch with a fresh `Idempotency-Key`, then reports
  created rows, skipped rows with their reason and a link to the movements. The
  movements list on the same screen opens a correction dialog that calls
  `PATCH /api/v1/finances/movements/{id}`.
- Import confirmation (`@027apps/finanzas/confirm.js`, `confirmImport`): the
  only writer of confirmed movements. It verifies the signed review token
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
  earlier movements.
- Variable-category concepts never create a concept rule on confirmation unless
  the review unmarks them (`category_variable: false`) and asks to remember the
  category; explicit rules anchored to an amount or a counterparty still apply.
- Movement correction (`@027apps/finanzas/movements.js`, `correctMovement`):
  patches only the classification of a confirmed movement (category, the five
  closed attributes and envelope), checks active membership and rejects a
  `viewer`, validates the catalogue and cross-field invariants, records an
  audited `override` decision with before/after classification and replays a
  repeated `Idempotency-Key` without writing a second decision. `listMovements`
  and `listImportOptions` feed the panel's movements list and import selectors
  through active membership.

- PWA (`/app/finanzas`, `/app/finanzas/import`, `/app/finanzas/movements`,
  `/app/finanzas/report`): the app's Finanzas screen lists the caller's shared
  accounts with their bank accounts, recent imports and members; an owner adds
  members by email, changes roles, removes them and may leave, while the last
  owner is protected. The import screen accepts CSV, XLSX or PDF up to 4 MB
  (60 pages) and keeps the review in memory with the same category, closed
  attributes, envelope, beneficiary/reimbursable, remove-row, `learn_rule`,
  variable-category toggle (`category_variable` variable / "always this
  category, remember it") and checksum acknowledgement controls as the panel;
  category and group labels come localized from the request locale. Movimientos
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
  navigation. No widgets, FCM, connector configuration or rules editing appear
  in the PWA.
- Account, bank-account, filter and report use cases
  (`@027apps/finanzas/accounts.js`, `@027apps/finanzas/filters.js` and
  `@027apps/finanzas/report.js`): active-membership account reads with the
  `orphaned` flag, creation of a shared account (enabled instance currency,
  caller as first owner) and its bank accounts (same base currency, only the
  IBAN last four), the shared movement filter (date range, categories, the
  five closed attributes and envelope) and the pure report aggregation over a
  date range plus a calendar year.
