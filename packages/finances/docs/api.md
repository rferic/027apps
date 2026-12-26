# Finances API

## Terminology

The user interface calls the shared container a **group** (Spanish «Grupo», English
«Group»): it holds members, rules, envelopes and reports. The API, JSON fields
(`account_id`, `account`, `accounts`) and database tables keep the `accounts`
name. The real bank account is always **Cuenta bancaria** (Bank account); it is
never renamed to group.

The module endpoints live under `/api/v1/finances` (`moduleKey: "finances"`) and
require one of the two scopes this module declares. Every read is filtered by
membership; an active member reads, while `owner`/`member` write and a `viewer`
only reads. Errors use the Core ADR 0007 envelope and never echo statement
content or personal data; malformed ids are `validation_failed` (or `not_found`
on a single-resource read) and hidden resources answer `not_found`.

## Navigation and scopes

The clients are group-first. Entering Finances opens the list of the caller's
accessible groups (membership and role rules unchanged) instead of one mixed
screen; only after choosing a group does the workspace open with its Informe,
Movimientos, Presupuestos, Recurrentes, Importar and group settings/reset
views. Every read and write stays scoped to that selected group.

- **Panel:** `/panel/finances` is the group chooser; the workspace pages are
  `/panel/finances/<page>?account=<groupId>` (for example
  `/panel/finances/report?account=…`, `/panel/finances/movements?account=…`,
  `/panel/finances/rules?account=…`, `/panel/finances/envelopes?account=…`)
  with `?bank_account=<bankId>` carrying the bank-account filter on data views.
  Navigating tabs keeps the selected group, and "Groups" returns to the list.
  Panel admins see every group in the chooser (including non-member and
  orphaned groups) and can open the bank-accounts and members pages of a non-member
  group read-only to manage members or assign an owner; group data routes stay
  membership-scoped.
- **PWA:** `/app/finances` without `account` is the group chooser; the
  workspace pages are `/app/finances`, `/app/finances/report`,
  `/app/finances/movements`, `/app/finances/recurring` and
  `/app/finances/import` with `?account=<groupId>` (and `?bank_account=<bankId>`;
  a missing or invalid group redirects to `/app/finances`)
  for the filter). Deep links and push notifications that carry a group open
  that group directly.
- **Android:** the module root lists the groups; choosing one enters its
  workspace tabs, the header offers "Change group" back to the list, deep links
  and push taps with a group id open that group's workspace, and the bank
  filter lives in the ViewModel so it persists while moving between the
  group's data tabs and resets when the group changes.

When the entered group has **more than one active bank account**, panel, PWA
and Android show a shared "Bank account" filter (default all bank accounts plus
each bank account) on Informe/Report, Movimientos, Presupuestos and Recurrentes;
changing it recalculates totals, charts, progress and lists server-side through
`bank_account_id`. With exactly one or zero bank accounts the filter is not
rendered.

## Scopes

- `finances:read`: read accounts, members, bank accounts, categories, concepts,
  imports, movements, rules and reports; also the three read-only MCP tools.
- `finances:read_write`: every write, including member management, imports,
  concept flag toggles and movement corrections.

## Read endpoints for clients

- `GET /accounts` (`finances:read`) and `GET /envelopes` (`finances:read`):
  the shared accounts with their bank accounts and the active report envelopes
  (`id`, `account_id`, `name`, `color_slot`), used by the panel, app, PWA and
  review/filter pickers. Only `iban_last4` is returned for a bank account;
  `import_profile` and `opening_balance_minor` are never part of this response.
- `GET /movements` (`finances:read`): confirmed movements visible to the caller,
  newest first, paginated with `limit`/`offset` (limit clamped 1..100, default
  25). Optional filters: `account_id`, `bank_account_id`, `from`, `to`,
  `concept` (literal case- and accent-insensitive substring of the movement
  concept), `category` (comma-separated leaf keys), `nature`, `recurring`, `cost_type`,
  `beneficiary`, `reimbursable`, `envelope_id` and `no_envelope` (`true`/`1`).
  A supplied `bank_account_id` is validated before any movement read: a
  malformed id is `validation_failed`, and a bank account the caller cannot see
  or one belonging to another group than `account_id` is `not_found`. Returns
  `{ movements, total, totals }` where `totals` sums `amount_minor` per
  currency over the filtered set.
- `GET /report` is the report use case below; its `categories` filter accepts a
  category group key (for example `food`) or leaf keys, which powers the app's
  two-level category drill-down (category group then leaf subcategory) while
  keeping the same date range and filters. Optional
  `account_id` scopes the report to one shared group and optional
  `bank_account_id` scopes it to one bank account of that group (both validated
  against active membership; a foreign or unknown bank account is `not_found`,
  a malformed id `validation_failed`). `GET /report/export` accepts the same
  query and preserves both scopes in the CSV.
- `widget_summary(uid)` is not an HTTP route: migration `1.5.0` installs the
  module's SQL resolver for the `finances.summary` app home widget (month
  spending and recent imports), extended with budgets in `1.9.0` and scoped to
  the first active group by name in `1.12.0`. The closed catalogue gains the
  eight shopping leaves in `1.13.0` (`014-shopping-categories.sql`) and the external transfers leaf in `1.14.0` (`015-other-transfers.sql`).
  `widget_imports(uid)` (migration `1.4.0`) feeds
  the panel metric `finances.metric` (imports this month and monthly
  consumption spend).

## Member endpoints

- `GET /accounts/{id}/members` (`finances:read`): members and roles of the
  account visible to the caller.
- `POST /accounts/{id}/members` (`finances:read_write`): an `owner` adds a
  registered person by `{ email, role? }`. The answer is generic and never
  reveals whether the address belongs to an account.
- `PATCH /accounts/{id}/members/{memberId}` (`finances:read_write`): an `owner`
  changes a member's role (`owner`|`member`|`viewer`). The last effective owner
  cannot be demoted (`conflict`, `details.reason = "last_owner"`).
- `DELETE /accounts/{id}/members/{memberId}` (`finances:read_write`): an `owner`
  removes a member; the last effective owner cannot be removed.
- `POST /accounts/{id}/leave` (`finances:read_write`): an `owner`/`member`
  leaves the account; the last effective owner must transfer first.

Every write leaves a row in `member_events` (`added`, `role_changed`, `removed`,
`left`, `owner_assigned`).

## Extraction and import endpoints

- `POST /extract` (`finances:read_write`): multipart `account_id`,
  `bank_account_id` and `file` (PDF, CSV or XLSX; limited by
  `finances.max_file_mb` and `finances.max_pages`). It runs the extraction use
  case, returns the review rows, checksum, confidence and the signed two-hour
  `review_token`, and writes nothing to the module tables (only the Core
  `ai_usage` row when a statement is interpreted by AI). The extraction bucket
  is limited to 10 requests per hour per user. Before the review, extraction
  compares the parsed movements with the bank account's stored movements using
  the same dedupe key and occurrence ordinal as confirmation: rows that already
  exist are excluded from `rows`, `row_count` is the number of new rows,
  `already_imported_count` counts the skipped rows and `already_imported_all` is
  true when every parsed movement already existed. In that all-existing case
  the answer is still HTTP 200 with `rows: []`, `row_count: 0` and a signed
  token whose `row_count` is 0, so it cannot confirm anything. Each review row
  carries `occurrence` (its ordinal among rows with the same dedupe key in the
  full statement, already-imported rows included) and batch-only fields such as
  `identical_in_batch` are recalculated over the remaining new rows. Checksum,
  rules, confidence and AI metadata still describe the full parsed statement.
  `?deterministic=1` (same auth and scope, client-only) skips AI and returns
  the deterministic parse with the `deterministic_fallback` warning; the new
  clients call it when a chunked extraction cannot be recovered. PDFs and old
  app builds keep the single-call contract unchanged.
- `POST /extractions`, `POST /extractions/part` and `POST /extractions/complete`
  (`finances:read_write`): the stateless three-phase extraction for CSV/XLSX
  statements. The server never stores the statement, its chunks or extraction
  rows, so there is nothing to clean and no cleanup job exists; only the Core
  gateway's `ai_usage` rows are written by the part phase.
  - `POST /extractions` is multipart (`account_id`, `bank_account_id`, `file`,
    same `finances.max_file_mb` limit). It validates access, detects the
    format and returns HTTP 200 `{ mode: "single" }` for PDFs, when no AI is
    configured, or when the chunks are too large to send back (a part over
    700 KiB or more than 3 MiB of chunk JSON). For CSV/XLSX it builds the same
    chunk plan as `/extract` (`aiRowsPerChunk` from the selected model's
    `maxOutputTokens`, `splitStatementForAi`, `MAX_AI_MOVEMENTS` check) and
    returns `{ mode: "chunked", extraction_id, plan_token, expires_at,
    chunk_count, chunks: [{ index, text }], baseline? }`, where each chunk text
    is exactly the planned chunk text. When the deterministic parser reads the
    file with an `ok` checksum, `baseline` carries those structural rows and
    metadata and its SHA-256 hash is bound in the plan token; clients echo it
    to complete, where it replaces damaged AI rows (for example a duplicated
    row or a misread amount) while AI category proposals are matched onto it
    and preserved. A baseline omitted or tampered with falls back to the AI
    rows or fails with `chunk_mismatch`. The `plan_token` is HMAC-signed with a key derived
    via HKDF from `SETTINGS_ENCRYPTION_KEY` under `finances.extraction.plan`
    (never the review context) and expires in 30 minutes; it binds the purpose,
    extraction id, account id, bank account id, user id, format, currency,
    locale, chunk count and the SHA-256 hash of every chunk text. A missing or
    malformed master key fails closed with `review_token_unavailable`. The
    bucket is 20 requests per hour per user. Part and complete read the
    membership, bank account, rules, concepts and (for part) AI selection fresh
    from the database, like `/extract` does for a single call.
  - `POST /extractions/part` takes JSON `{ plan_token, index, text }` (body
    capped at 1 MB by the door and bounded by the route schema), is limited to
    60 requests per hour per user and may run an AI call (300 s max duration).
    It verifies the plan token signature, expiry, purpose and caller binding
    (`conflict` with `extraction_token_invalid`, `extraction_expired` or
    `forbidden`), checks `index` is an integer in `0..chunk_count-1`
    (`chunk_index_invalid`) and compares `sha256(text)` with the signed chunk
    hash in constant time (`conflict` `chunk_mismatch`). It runs one chunk with
    the existing prompt, schema, parser and the retry + half-split semantics
    (`runStatementChunk`), rebuilding the chunk header/rows from the chunk text
    so a split half matches the legacy plan. It returns `{ index, outcome,
    part_token, expires_at }`: `outcome` carries the parsed `answers` (one per
    half, each with `connectorId`, `model` and the validated
    `ParsedAiStatementPart`), and `part_token` is HMAC-signed under
    `finances.extraction.part` binding the extraction id, index, chunk hash and
    `sha256(canonical JSON of outcome)` with a 30-minute expiry. AI errors
    keep their existing codes and reasons (`ai_unavailable`, `ai_key_unavailable`,
    `ai_cap_exceeded`, `ai_invalid_output`, `statement_too_large_for_connector`).
  - `POST /extractions/complete` takes JSON `{ plan_token, parts: [{ index,
    outcome, part_token }], baseline? }`, is limited to 20 requests per hour per
    user and returns the same `StatementReview` JSON as `/extract`. When the
    plan token binds a baseline hash, the echoed baseline must match it or the
    call fails with `chunk_mismatch`; a verified baseline replaces the AI rows
    (keeping proposals) when the AI result's own structure is damaged, while a
    statement that is internally consistent but disagrees with its declared
    totals keeps the AI rows so the mismatch reaches the review. It verifies the plan
    and every part token (signature, expiry, purpose, extraction id, index,
    chunk hash) and the outcome hash, rejects missing, duplicate or
    out-of-range indexes (`parts_incomplete` / `parts_invalid`), re-validates
    every outcome with zod (`invalid_part_outcome`), orders the parts by index
    regardless of client order and merges them with the legacy `mergeParts`.
    It then calls the same `finalizeExtraction` as `/extract` (rules,
    confidence, checksum, already-imported counts, review token), so identical
    parts yield the identical review.
- `POST /imports` (`finances:read_write`): confirms the reviewed rows and review
  token in one transaction. The `Idempotency-Key` header is **mandatory**; the
  same key and payload replay the stored `{ import_id, created, skipped }`
  result, where `skipped` lists `{ row_id, reason: "already_imported" }` for
  rows already stored (a race inserted between extraction and confirmation is
  still skipped; review rows carry their `occurrence` ordinal so identical rows
  keep their position). Confirmation rejects empty rows and more rows than the
  token's `row_count`, so an all-already-imported token cannot create anything.
  It uses the Core `withIdempotency` contract over
  `public.api_idempotency` with endpoint `finances/imports`. The panel, PWA
  and Android present the in-memory review in two or three client-side steps
  (step 3 appears only for movements resolved individually): step 1 shows and
  resolves only the blocking concepts (uncategorised rows, missing attributes,
  mixed proposals) plus the checksum acknowledgement, and step 2 shows the
  compact confirmation summary with the remaining non-blocking concept cards
  before sending this same payload; the server contract is unchanged. While a
  review is active the PWA and Android hide the module tabs and group chrome so
  the concept cards lead the screen.
- `GET /imports` (`finances:read`): confirmed imports visible to the caller
  through active membership, newest first; optional `account_id` filter.
- `GET /imports/{id}` (`finances:read`): one import with its
  `movements_created`, `movements_skipped` and `movements_count`; an unknown or
  hidden id is `not_found`.

## Movement correction and bulk reclassification

- `PATCH /movements/{id}` (`finances:read_write`): corrects the classification
  of an already confirmed movement. The body accepts only `category_key`,
  `nature`, `recurring`, `cost_type`, `beneficiary`, `reimbursable` and
  `envelope_id` (at least one); amount, date and concept are immutable. The
  `Idempotency-Key` header is mandatory and the same key and payload replay the
  stored result. An active `owner`/`member` writes; a `viewer` is `forbidden`,
  and a movement outside the caller's accounts is `not_found`. Every real
  change updates the movement and inserts a `movement_decisions` row
  (`action = "override"`, `before`/`after` classification, `overrode_rule_id`
  when a rule matched) in one transaction; it never rewrites a rule or an
  earlier movement, and it does not reopen the import or the accepted checksum.
- `POST /movements/bulk` (`finances:read_write`): previews or applies one
  partial classification update to every movement of one group that matches the
  movements-list filters. The body is strict:
  `{ account_id, filters: { from?, to?, concept?, bank_account_id?, categories?,
  nature?, recurring?, cost_type?, beneficiary?, reimbursable?, envelope_id?,
  no_envelope? }, changes: { category_key?, nature?, recurring?, cost_type?,
  beneficiary?, reimbursable?, envelope_id? }, learn_rule?, dry_run? }`.
  `filters` uses the exact predicates and validation of `GET /movements`
  (dates, concept search, multiple categories, the five closed attributes,
  envelope or no envelope and optional `bank_account_id`) and is always scoped to
  `account_id`; nothing in `filters` can reach another group, and a foreign or
  unknown `bank_account_id` is `not_found`.
  `changes` follows the same catalogue/cross-field/envelope validation as
  `PATCH /movements/{id}` (at least one field; unknown values are
  `validation_failed` with details). The caller must be an active `owner` or
  `member` (`member` is the editor role); a `viewer` receives `forbidden` and a
  non-member `not_found`.
  - `dry_run: true` computes the preview and writes nothing (no movement, audit
    or rule change): `{ dry_run: true, matched_count, updated_count: 0,
    rule_updated: false, distinct_concepts, learn_rule_possible, truncated,
    sample }`, where `sample` is the newest up to 20 matched movements
    (`id`, `occurred_on`, `concept`, `amount_minor`, `currency`,
    `category_key`, `normalized_concept`).
  - The real call (`dry_run` omitted or false) validates every merged row
    first, then in one transaction updates only the rows whose classification
    actually changes and inserts one `movement_decisions` `override` audit row
    per changed movement (actor, timestamp, `before`/`after`,
    `overrode_rule_id`). Unchanged rows write nothing, so reapplying the same
    changes is idempotent-ish: it still reports the matched/updated count and
    inserts no duplicate decision. Returns
    `{ dry_run: false, matched_count, updated_count, rule_updated,
    distinct_concepts, learn_rule_possible, truncated, sample }`.
  - `learn_rule: true` requires all affected movements to share one
    `normalized_concept`; more than one distinct concept returns
    `validation_failed` with `details.reason = "multiple_concepts"` and
    `details.count` (the distinct count), and nothing is written. With zero
    matches no rule is created (`updated_count: 0`, `rule_updated: false`,
    HTTP 200). With one shared concept the active exact account-scope rule
    (`account_id`, `bank_account_id = null`, `pattern = normalized_concept`,
    `match = "exact"`, `amount_minor = null`) is upserted with the new merged
    classification using the confirmation rule schema: new rules get
    `origin = "confirmation"`, `created_by` the actor, `hits = 0`,
    `last_hit_at = null` and `learned_from` pointing at the first affected
    movement; an existing rule of that signature is updated with the new
    target, `active = true`, `hits + 1`, `last_hit_at` and `updated_at` now.
    Bank-account-scoped or amount-anchored rules are never created here.
  - One bulk call is capped at 5000 affected movements; above the cap the
    endpoint returns `validation_failed` with
    `details.reason = "too_many_movements"`, `details.count` and
    `details.max` (also for the dry-run preview). The route rate limit is 30
    writes per minute per identity and does not require an `Idempotency-Key`:
    unchanged rows are no-ops and write no second audit decision.

The import confirmation use case (`@027apps/finances/confirm.js`,
`confirmImport`) validates the rows with zod, verifies the token (signature,
expiry, user, account and bank account), deduplicates against stored movements
keeping identical rows of a batch as distinct occurrences, and writes the
import record, its movements and the learned rules in one transaction. A
missing acknowledgement for `mismatch` or `unverifiable` is `conflict`
(`details.reason = "checksum_ack_required"`); a row without category is
`conflict` with `uncategorised_movements` and its `row_ids`; an expired or
foreign review token is `conflict` with `review_expired` or `forbidden`.

The statement extraction use case (`@027apps/finances/extraction.js`,
`extractStatement`) detects the format by signature. When
`finances.ocr_enabled` is true and `finances.ai` selects a connector/model, the
AI interprets every statement first through the Core gateway operation
`extract_statement`: PDFs (with or without a text layer) are attached, CSV is
sent as decoded text (BOM/encoding handled) and XLSX as the visible workbook
rows converted to TSV (bounded), never the raw CSV/XLSX file. All formats use
the same extraction prompt v5 (any bank or language, decimal comma or dot,
thousands separators, currency symbols or suffixes, `dd/MM/yyyy` or other
dates, preamble/footer lines, newest-first or oldest-first rows, never invent
data) and the same zod validation. Prompt v5 requires each movement's
`model_estimate` as the model's own confidence (0..1) in its proposed category
and attributes, calibrated from how identifiable the merchant or concept is.
For a chunked statement each part asks the model to keep movements in the
exact order they appear in that part (including repeated dates, without
reordering or reversing) and to fill `opening_balance_minor`,
`closing_balance_minor`, `total_in_minor` and `total_out_minor` only when the
part literally labels them as statement-level values, never from row balances,
the running `Saldo` column or an available-balance header such as
`Saldo disponible`, otherwise returning null. Large
CSV/XLSX statements are split into chunks sized from the selected model's
`maxOutputTokens` (20–80 rows per chunk), repeating the preamble and header
rows in each part. Parts are interpreted in parallel under a bounded pool (at
most five chunks in flight), so a 380-row statement takes about the wall time
of a single model call. Each part retries once and splits in half on an
invalid/truncated answer (left before right); results merge in original chunk
order regardless of completion order (rows, source offsets, metadata
opening/closing, checksum and deduplicated warnings). Merged opening/closing
are kept only when every non-null value across parts agrees, and totals only
when every part reports the same non-null value; differing or partial
per-slice metadata drops to null instead of being summed, so the checksum
derives balances from the rows and checks running-balance continuity without
fabricating a mismatch. A chunk that still fails
throws the AI error after in-flight chunks settle, and the service falls back
deterministically with the `deterministic_fallback` warning. A statement over
`MAX_AI_MOVEMENTS` (500) fails cleanly into the deterministic fallback.
The review keeps the original `format` (`csv`, `xlsx` or `pdf`), records the
connector, model and prompt version in the signed token, drops invalid rows
(`ai_rows_dropped:N`) and applies the calculated confidence. Only a scanned
PDF without a text layer gets the `ocr` confidence reason and low confidence.
For an AI-proposed row with a concrete category and no matching rule,
`model_estimate` determines confidence when no low reason applies: `>= 0.8`
with checksum `ok` is `high` (`ai_estimate_high`); `>= 0.8` with an
unverifiable checksum, `0.5..< 0.8`, or a `null`/absent estimate stays
`medium` (`ai_estimate_medium` for an explicit mid estimate); an explicit
estimate below `0.5` is `low` (`ai_estimate_low`). Checksum mismatch, OCR,
unknown category, missing concept, parse ambiguity and dates outside the
period stay `low` regardless of the estimate, and a row without an AI category
proposal is never raised by it. Matched account rules win over the AI category
proposal and keep the rule confidence (`high` with an ok checksum); a concept
flagged `category_variable` never goes above `medium` even with a high
estimate. If the AI call fails, CSV/XLSX and text-layer PDFs fall back to the
deterministic parser when it succeeds and the review carries the
`deterministic_fallback` warning, which the panel, PWA and Android app show as
a compact notice at the top of every review step (categories may be missing);
otherwise the AI error is surfaced. Without
AI configured, CSV/XLSX and text-layer PDFs are parsed locally as before and a
scanned PDF fails with `pdf_requires_vision`. Empty, corrupt, legacy
`.xls`/password-protected and oversized files are rejected before any provider
call. Every path parses in memory, applies the account rules, computes the
checksum and confidence, returns the review with a signed two-hour
metadata-only token (connector id and model included when AI ran), and writes
nothing to the module tables; only the Core gateway records `ai_usage` when a
statement is interpreted by AI. A concept marked variable in
`concept_patterns` (Bizum, transfer, card settlement, direct debit...) is
flagged `category_variable` and its confidence never goes above `medium`, even
when an amount-anchored rule matches. The file bytes and the raw model answer
are discarded with the request.

## Catalogue

- `GET /catalogue` (`finances:read`): the closed catalogue with 14 groups and
  69 leaves localized in the request locale (`Accept-Language` or `?locale=`),
  including the `banca` savings/investment root, leaving `finance.fees` in
  `finance` and, since Finances 1.13.0, adding `shopping.home`,
  `shopping.sports`, `shopping.toys`, `shopping.books`, `shopping.gifts`,
  `shopping.jewelry`, `shopping.pets` and `shopping.general` after
  `shopping.personal_care`, plus the five closed attribute domains (`attribute_domains`:
  `nature`, `recurring`, `cost_type`, `beneficiary`, `reimbursable`). Every
  group also carries `color_slot` (one of `teal`, `cyan`, `amber`, `orange`,
  `rose`, `emerald`, `violet`, `fuchsia`, `blue`, `sky`, `slate`, `red`,
  `indigo`, `lime` — 14 tokens, one distinct per group; envelopes keep their
  own eight-token palette) and `icon`; every leaf carries its own `icon` and
  inherits its group's colour. Icon keys are stable names from the shared
  single-tone palette (keys such as `house`, `shopping-cart`, `piggy-bank`),
  mirrored by the panel/PWA icon component and the Android
  `FinancesIcons.kt` map. The response carries the leaves under both `leaves`
  and `categories` for client compatibility.
- `GET /categories` (`finances:read`): alias of the same catalogue response,
  including `group.color_slot`, `group.icon` and `leaf.icon`.

## Concept dictionary

- `GET /concepts` (`finances:read`): the `concept_patterns` dictionary with
  `pattern`, `match` (`exact`|`prefix`), `category_variable`, `reason`,
  `source`, `updated_by`, `created_at` and `updated_at`; optional
  `?category_variable=true|false` filter. The 27 seeded generic patterns are
  variable by default.
- `PATCH /concepts/{id}` (`finances:read_write`): toggles `category_variable`
  (and optional `reason`), recording the caller in `updated_by` and the timestamp
  in `updated_at`; returns `{ concept }`. `POST /imports` can also set the flag
  per row with `category_variable: true` (mark variable) or `false` (remember
  the category and create the rule).

## Accounts and bank accounts

- `GET /accounts` (`finances:read`): the caller's shared accounts through
  active membership, with their role, orphaned flag and bank accounts. The
  public route never returns non-member accounts, even for a panel admin, so
  every client only lists households the caller can open. Panel server loaders
  that explicitly need the instance-wide list for orphaned-account rescue call
  `listAccountsForPanel` with `includeAll` directly.
- `POST /accounts` (`finances:read_write`, `Idempotency-Key` required): creates
  a shared account with the caller as `owner`; the currency must be enabled in
  the instance. Optional `owner_email`: empty/omitted or the caller's own email
  keeps the caller as `owner`; only a panel `admin`/`super_admin` session may
  name another existing active user, who becomes the `owner` (the admin is not
  added as a member and `created_by` keeps the actor; an unknown email answers
  `not_found` with `details.reason = "owner_not_found"`). Any other caller
  naming a different email is `forbidden` and nothing is created. The
  normalized `owner_email` is part of the idempotency payload, so a replay
  returns the same account without creating rows again. Returns `{ account }`
  with status 201.
- `POST /accounts/{id}/archive` (`finances:read_write`, `Idempotency-Key`
  required, owner only): archives an account (never deletes data).
- `POST /accounts/{id}/reset` (`finances:read_write`, `Idempotency-Key`
  required, owner only): clears everything imported into one group by
  deleting its `movements`, `imports`, `movement_decisions` and
  `recurring_series_overrides` (recurring decisions are derived from the wiped
  movements and are not kept) in one transaction and returning
  `{ account_id, deleted: { movements, imports, recurring_overrides } }`.
  The body requires `{ confirm_name }` matching the group's current `name`
  exactly after trimming (a mismatch is `validation_failed` with
  `details.reason = "confirmation_mismatch"`). The group itself, members,
  bank accounts (including their import profile and statement reminder switch),
  envelopes, rules, concept patterns, monthly budgets (`category_budgets`),
  statement reminder dedupe log (`statement_reminder_log`), settings and Core
  `ai_usage` are kept; recurring overrides are deleted with the movements
  (derived decisions do not survive a reset); other groups are untouched. `rules.learned_from` is jsonb traceability without an FK, so
  rules stay intact. Repeating it on an empty group deletes 0 rows. Keeping
  the reminder log means an already notified month is never notified again,
  while cleared imports leave no history so no reminder fires until a new
  statement is imported.
- `POST /accounts/{id}/owner` (`finances:read_write`, `Idempotency-Key`
  required, `super_admin` only): assigns an owner to an orphaned account by
  email and audits `owner_assigned` in `member_events`.
- `GET /accounts/{id}/bank-accounts` (`finances:read`): bank accounts of an
  account visible to the caller, each with `statement_reminder_enabled`.
- `POST /accounts/{id}/bank-accounts` (`finances:read_write`,
  `Idempotency-Key` required, owner or member): adds a bank account; its
  currency must match the account base currency. `iban_last4` accepts exactly
  four letters/digits; a full IBAN is rejected with `validation_failed`. New
  bank accounts start with `statement_reminder_enabled: true`. Returns
  `{ bank_account }` with status 201.
- `PATCH /accounts/{id}/bank-accounts/{bankId}` (`finances:read_write`, owner or
  member): body `{ statement_reminder_enabled: boolean }` toggles the
  missing-statement push reminder of one active bank account and returns
  `{ bank_account }`. A `viewer` is `forbidden`, non-members and unknown ids are
  `not_found`, and an archived group (`account_archived`) or bank account
  (`bank_account_archived`) is `conflict`. No `Idempotency-Key` is required:
  setting the same value again is an idempotent update.

## Missing statement reminder job

The scheduled job `statement_reminders` (`*/30 * * * *`, `job_statement_reminders`)
checks every active bank account of every active group on each run. It sends a
push notice (`type: "finances.statement_missing"`, one per active owner) when
the previous calendar month in the instance timezone has no import of that
bank account with `period_start <= month start` and `period_end >= month end`,
the local date is at least N days after the previous month's last day
(`finances.statement_reminder_days`, 1–31, default 14), the global switch
`finances.statement_reminder_enabled` and the bank account's own switch are on,
the bank account has import history and neither the bank account nor the group
is archived or ownerless. One `statement_reminder_log` row per bank account and
previous month makes delivery once-only across runs and restarts. Spanning
periods: a period spanning months only covers the previous month when it
contains it entirely; empty statements cannot be confirmed so they never create
imports. See `docs/settings.md` for the full rules.

## Rules

- `GET /rules` (`finances:read`): rules visible through membership, optional
  `?account_id` filter.
- `POST /rules` (`finances:read_write`, `Idempotency-Key` required): creates an
  account-scoped manual rule (`origin = "manual"`) with a normalised
  `pattern`, `category_key` and optional `match` (`exact` default, `prefix`,
  `contains`), the five closed attributes (defaults `one_off`, `no`,
  `variable`, `household`, `no`) and optional `envelope_id` that must belong to
  the same group. A subscription is normalised to recurring + fixed and
  `internal.transfer` to the transfer nature; unknown categories, foreign
  envelopes and work-only reimbursable values return `validation_failed`;
  viewers get `forbidden`, non-members `not_found`, archived groups
  `conflict` (`account_archived`) and duplicates `conflict`
  (`duplicate_rule`). Returns `201` with `{ rule }`. The panel page
  `/panel/finances/rules` offers the creation form; Android and PWA do not add
  one in this change.
- `PATCH /rules/{id}` (`finances:read_write`, `Idempotency-Key` required): edits
  `pattern` and/or `category_key`, or silences/reactivates with `active`.
  Changing a rule never rewrites confirmed movements.
- `DELETE /rules/{id}` (`finances:read_write`, `Idempotency-Key` required):
  deletes a manual rule only; learned rules return `conflict` with
  `details.reason = "rule_not_manual"`.
- Confirmation still creates or updates learned rules (subject to variable
  concepts); these routes additionally let an owner/member create, edit,
  silence or delete manual rules.

## Monthly budgets

- `GET /budgets` (`finances:read`): monthly budgets of one shared account with
  their progress for a calendar month. Query: `account_id` (required UUID),
  `month` (optional `YYYY-MM`; omitted means the current month in the instance
  time zone, UTC fallback) and optional `bank_account_id` (must belong to that
  group; foreign or unknown is `not_found`, malformed is `validation_failed`).
  Any active member, including a `viewer`, may read. Response `{ account_id,
  currency, month, budgets: [{ group_key, month, amount_minor, spent_minor,
  remaining_minor, percent, status }] }`, ordered by catalogue group order. Only
  configured budgets are returned (an empty array is valid). `spent_minor` uses
  the same personal-spending netting as the report and is narrowed to the
  selected bank account when `bank_account_id` is given: outflows add, a
  positive movement with `nature = "refund"` subtracts, and non-personal
  categories (`trabajo.*`, `banca.*`, `income.*`, `internal.*`) never count. `remaining_minor = amount_minor - spent_minor` (negative when
  over), `percent = round(spent_minor * 100 / amount_minor)` and `status` is
  `warning` when `spent_minor * 5 >= amount_minor * 4` (exactly 80 % or more),
  `exceeded` when `spent_minor >= amount_minor` (exactly 100 % or more), else
  `ok`. Amounts are in the account base currency minor units.
- `PUT /budgets/{groupKey}?account_id=<uuid>` (`finances:read_write`): creates
  or replaces the monthly budget of one **personal-spending** category group
  with `{ "amount_minor": <integer > 0> }` (upsert on
  `(account_id, group_key)`, safe under concurrency) and returns `{ budget }`
  with `account_id`, `group_key`, `amount_minor`, `created_by`, `updated_by`,
  `created_at` and `updated_at`. Allowed groups are `home`, `utilities`, `food`,
  `vehicle`, `health`, `family`, `leisure`, `shopping`, `finance` and `otros`;
  `banca`, `internal`, `income`, `trabajo`, unknown keys and malformed keys fail
  with `validation_failed` and `details.reason = "invalid_group"`. A zero,
  negative, decimal, string or missing amount fails with
  `details.reason = "invalid_amount"`. `viewer` is `forbidden`; a non-member is
  `not_found`; an archived group is `conflict` with `reason = "account_archived"`.
  No `Idempotency-Key` is required because the upsert is naturally idempotent.
- `DELETE /budgets/{groupKey}?account_id=<uuid>` (`finances:read_write`):
  removes the budget and answers `204`; deleting a missing budget is also `204`
  (idempotent). Same permissions and group validation as `PUT`.
- **Import confirmation alerts:** `POST /imports` evaluates the account's
  budgets inside the confirmation transaction for the calendar months touched
  by the newly created movements. For each budgeted group and touched month it
  computes the month's spend before (after minus the new rows' contribution) and
  after the import, and emits an alert only when the status strictly worsens
  (`ok` → `warning`/`exceeded` or `warning` → `exceeded`); a group already at or
  above the threshold before the import never alerts, and a refund that lowers
  the status never alerts. The response adds
  `budget_alerts: [{ group_key, month, amount_minor, spent_minor, percent,
  status: "warning"|"exceeded" }]` (always present, empty when none). A failed
  or rolled-back confirmation writes nothing and returns no alerts. The import
  does not create any extra rows beyond movements, imports and decisions.
- Budget warnings are in-app only (panel, PWA and Android); there are no push
  notifications for budgets. `POST /accounts/{id}/reset` keeps budgets because
  they are configuration, not imported data.

## Recurring expenses and upcoming charges

`@027apps/finances/recurring.js` derives recurring series deterministically
from confirmed movements of one shared account (migration 1.10.0); no AI is
involved. Only personal-spending outflows take part, using the report
classification: `internal.*`, `trabajo.*`, `banca.*` and `income.*` are
ignored and refunds/income never create or extend a series. Series group by
`normalized_concept` (sanitized fallback from the raw concept), which is stable
across reimports and category corrections so manual overrides survive both.
Generic bank keys (`bizum`, `transferencia`, `compra`, `recibo`, `adeudo`,
`domiciliacion`, `cargo`, `liquidacion` and plurals) are never auto-detected.
Auto-detection needs at least 2 confirmed occurrences with a plausible interval
and amounts within a 2× max/min ratio; irregular categories (the `shopping`
group plus `food.groceries`, `food.restaurants`, `food.cafes`) are only
surfaced when marked. Movements with `recurring = 'yes'`, `nature =
'subscription'` or category `leisure.subscriptions` mark the series
(`source: "marked"`) and always surface, even with one occurrence (frequency
defaults to monthly when spacing is unknown). Frequencies and jitter windows:
weekly 7 ± 2 days, biweekly 14 ± 3, monthly 30 ± 7 (calendar months fit),
quarterly 91 ± 14 and annual 365 ± 35. `typical_interval_days` is the nominal
interval (7/14/30/91/365). All history is read (no lookback cap).
`average_amount_minor` is the rounded mean of occurrences, `last_amount_minor`
the latest one, `annual_cost_minor = round(avg × periodsPerYear)` (52/26/12/4/1)
and `monthly_cost_minor = round(annual / 12)`. `price_changed` is true when the
last amount differs from the average by strictly more than 10 %
(`|last - avg| × 100 > avg × 10`) with `price_trend` `increase`/`decrease`/
`stable`. `next_estimated_on` adds one interval to `last_seen_on` (calendar
month(s) for monthly/quarterly/annual, 7/14 days for weekly/biweekly) and does
not depend on the wall clock.

- `GET /recurring?account_id=<uuid>&include_muted=true|false|1|0&bank_account_id=<uuid>`
  (`finances:read`): `{ account_id, currency, monthly_total_minor,
  annual_total_minor, series: [{ series_key, label, category_key, group_key,
  source: "detected"|"marked", status: "detected"|"confirmed"|"muted",
  confirmed, muted, frequency, typical_interval_days, occurrence_count,
  first_seen_on, last_seen_on, next_estimated_on, last_amount_minor,
  average_amount_minor, monthly_cost_minor, annual_cost_minor, price_changed,
  price_trend }] }`. Any active member (viewer included) reads; a non-member is
  `not_found`. Series are ordered by `next_estimated_on` ascending, then
  monthly cost descending, then `series_key`. Muted series are hidden unless
  `include_muted=true`; totals always count non-muted series only. Amounts are
  account base currency minor units (the module stores confirmed movements
  without FX conversion, consistent with report and budgets).
- `PUT /recurring/{seriesKey}?account_id=<uuid>` (`finances:read_write`): body
  `{ "status": "confirmed" | "muted" }` (strict). Owner or member confirms or
  silences a series; it upserts `recurring_series_overrides` keyed by
  `(account_id, series_key)` (idempotent, survives reloads and devices) and
  returns `{ override: { account_id, series_key, status, updated_by,
  created_at, updated_at } }`. `series_key` must match
  `^[a-z0-9]+(?: [a-z0-9]+)*$` and be at most 160 chars (else
  `validation_failed`, `details.reason = "invalid_series_key"`); an unknown
  status fails with `reason = "invalid_status"`. `viewer` is `forbidden`, a
  non-member `not_found`, an archived group `conflict`
  (`reason = "account_archived"`). No `Idempotency-Key` is required (the upsert
  is idempotent).
- `DELETE /recurring/{seriesKey}?account_id=<uuid>` (`finances:read_write`):
  restores a series to `detected` by deleting its override and answers `204`
  (also `204` when no override existed). Same permissions and key validation.
- Overrides are derived decisions over confirmed movements: `POST
  /accounts/{id}/reset` deletes them together with the movements (and counts
  them in `deleted.recurring_overrides`) so they cannot leak into future
  history. Recurring expenses are in-app only; there are no push notifications.

## Report and CSV export

- `GET /report` (`finances:read`): spending report for the caller's visible
  accounts. Query: `from`, `to`, `group_by` (`category`|`envelope`|`beneficiary`,
  default `category`), `categories` (comma-separated leaf keys, or a group key
  such as `food` to select all its leaves), closed attribute filters `nature`,
  `recurring`, `cost_type`, `beneficiary` and `reimbursable`, `envelope` (UUID
  or `none`), `year` (natural year of the yearly block, defaults to the year of
  `to`) and optional `locale`. Category and group labels arrive localized in the
  request locale (`Accept-Language` or `?locale=`). The response carries
  `personal_total_minor` (consumption excluding `internal.*`, `trabajo.*`,
  `banca.*` and `income.*`), `groups` (per `group_by`), `category_groups` with
  every group and its leaf subcategories, `envelopes` (always including
  `No envelope`), `beneficiaries` (the five closed domains), `by_cost_type`,
  `by_nature`, `by_recurring` and `by_reimbursable` (`{ key, amount_minor, count }`
  rows for personal spending, ordered by absolute amount descending; the key is
  the closed domain value or `none` when a movement has no value, so clients
  localize labels), `monthly_categories` (`{ month: "YYYY-MM", total_minor,
  by_group: [{ key, amount_minor, count }] }` rows: personal spending per
  month stacked by catalogue category group, ascending and zero-filled from
  `from` to `to`, capped to the last 24 months ending at `to`, with groups
  ordered by absolute amount descending and net-zero groups omitted; refunds
  net against the month and every active filter applies), `yearly` (the twelve
  monthly buckets of the natural year and each envelope's total), and the
  separate `work` (by category and
  `reimbursable`), `banca`, `income` and `internal` blocks. Category groups and
  their leaves are ordered by absolute amount descending (ties by label, then
  key), so a refund that makes a net amount negative does not invert the order;
  percentages are a client view of those amounts. The attribute breakdowns use
  the same personal spending filters and netting: a refund reduces its row and
  other positive movements are ignored. Filters apply to every block, so the
  breakdowns always describe the filtered movements. Envelope spend is outflows
  minus refunds of the same envelope; percentages are never stored; amounts stay
  in integer cents.
- `GET /report/export` (`finances:read`): the same filters and figures as
  `GET /report`, returned as a `text/csv` attachment with stable columns
  (`section`, `period`, `year`, `month`, `group_key`, `group_label`,
  `category_key`, `category_label`, `envelope_id`, `envelope_label`,
  `beneficiary`, `reimbursable`, `label`, `amount_minor`, `amount`,
  `share_percent`). Every row carries both integer cents and the locale/currency
  formatted amount.

## Envelopes

- `GET /envelopes` (`finances:read`): active envelopes of the caller's shared
  accounts, used by the import review and the movement/report filters.
- `POST /envelopes` (`finances:read_write`, `Idempotency-Key` required):
  creates a report envelope with `{ account_id, name, color_slot? }`; `name` is
  trimmed to 1..60 characters and `color_slot` is one of the eight envelope
  tokens (`teal` default, `indigo`, `violet`, `amber`, `rose`, `emerald`, `sky`,
  `slate`). Owners and members write; viewers get `forbidden`, non-members
  `not_found`, archived groups `conflict` (`account_archived`) and duplicate
  names in the same group `conflict` (`duplicate_envelope`). Returns `201`
  with `{ envelope }`.
- `PATCH /envelopes` (`finances:read_write`, `Idempotency-Key` required): edits
  `name` and/or `color_slot` of one envelope identified by `{ id, ... }`; at
  least one field is required, and a no-op returns the current envelope
  without rewriting it. Renaming or recolouring never rewrites confirmed
  movements; past movements keep their `envelope_id`. The panel page
  `/panel/finances/envelopes` lists, creates and edits envelopes (viewers
  read-only); Android and PWA keep consuming `GET /envelopes` read-only.

## Rate limits and idempotency

- Every route declares its per-identity rate limit (`120/min` reads, `30/min`
  writes, `60/min` CSV export); `POST /extract` uses its own bucket of 10
  requests per hour per user, `POST /extractions` 20, `POST
  /extractions/part` 60 and `POST /extractions/complete` 20. Extraction does
  not take an idempotency key and writes only `ai_usage` when an AI path runs.
- `POST /accounts`, `POST /accounts/{id}/archive`, `POST /accounts/{id}/reset`,
  `POST /accounts/{id}/owner`,
  `POST /accounts/{id}/bank-accounts`, `POST /imports`, `PATCH
  /movements/{id}`, `POST /rules`, `PATCH /rules/{id}`, `DELETE /rules/{id}`,
  `POST /envelopes` and `PATCH /envelopes` require
  `Idempotency-Key`; the same key and payload replays the stored answer without
  writing twice. `POST /movements/bulk`, the recurring status upserts and the
  bank-account reminder `PATCH` are naturally idempotent and do not require the
  header.
