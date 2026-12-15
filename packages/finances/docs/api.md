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
  25). Optional filters: `account_id`, `from`, `to`, `category`
  (comma-separated leaf keys), `nature`, `recurring`, `cost_type`,
  `beneficiary`, `reimbursable`, `envelope_id` and `no_envelope` (`true`/`1`).
  Returns `{ movements, total, totals }` where `totals` sums `amount_minor` per
  currency over the filtered set.
- `GET /report` is the report use case below; its `categories` filter accepts a
  category group key (for example `food`) or leaf keys, which powers the app's
  category drill-down while keeping the same date range and filters.
- `widget_summary(uid)` is not an HTTP route: migration `1.5.0` installs the
  module's SQL resolver for the `finances.summary` app home widget (month
  spending and recent imports). `widget_imports(uid)` (migration `1.4.0`) feeds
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
  `ai_usage` row when the AI vision path or the CSV/XLSX classification
  proposals run). The extraction bucket is limited to 10 requests per hour per
  user.
- `POST /imports` (`finances:read_write`): confirms the reviewed rows and review
  token in one transaction. The `Idempotency-Key` header is **mandatory**; the
  same key and payload replay the stored `{ import_id, created, skipped }`
  result, where `skipped` lists `{ row_id, reason: "already_imported" }` for
  rows already stored. It uses the Core `withIdempotency` contract over
  `public.api_idempotency` with endpoint `finances/imports`.
- `GET /imports` (`finances:read`): confirmed imports visible to the caller
  through active membership, newest first; optional `account_id` filter.
- `GET /imports/{id}` (`finances:read`): one import with its
  `movements_created`, `movements_skipped` and `movements_count`; an unknown or
  hidden id is `not_found`.

## Movement correction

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
`extractStatement`) detects the format by signature and routes it. CSV, XLSX
and PDFs with a visible text layer are parsed locally (the text PDF through the
same tabular profile pipeline); a scanned/image PDF without a text layer goes
to the configured AI connector through the Core gateway with the PDF attached
and the answer validated by zod. Every path parses in memory, applies the
account rules, computes the checksum and confidence, returns the review with a
signed two-hour metadata-only token (connector id and model included when AI
ran), and writes nothing to the module tables. A concept marked variable in
`concept_patterns` (Bizum, transfer, card settlement, direct debit...) is
flagged `category_variable` and its confidence never goes above `medium`, even
when an amount-anchored rule matches. The file bytes and the raw model answer
are discarded with the request.

**AI classification proposals for CSV/XLSX.** After the deterministic parse
and the rule engine (`resolveMovement`) run, if `finances.ai` selects a
connector and model and `finances.ocr_enabled` is not false, the unmatched
rows of a CSV/XLSX statement (no rule match, not silenced, not already
proposed) are sent to the configured provider through the Core gateway
(`moduleKey: "finances"`, operation `classify_movements`, prompt version
`finances.classify.v1`). Only the compact row fields travel — source `row`,
`occurred_on`, `concept`, `amount_minor`, `direction` and `currency` — together
with the closed category catalogue, the allowed attribute domains and the
account's active learned rules as hints; the statement file is never attached.
The bounded payload is at most 3 batches of 60 unmatched rows (180 rows); any
remaining unmatched row stays unclassified and adds the
`ai_classification_truncated` warning. The answer is validated with zod: a
proposal may set `category_key` (closed catalogue or null — an unknown key
becomes null and flags `unknown_category`, lowering confidence), `nature`,
`recurring`, `cost_type` and `model_estimate`; it never sets `beneficiary`,
`reimbursable` or an envelope. Rules always win: matched, exception and
silenced rows are not sent and get no AI proposal, and an AI answer never
overrides a rule. Confidence stays computed by `computeConfidence` (an
unmatched row is `medium`/`low`, never `high`). If the AI call fails or
returns malformed output, the import is not failed: those rows stay
unclassified, the deterministic review is returned and the non-blocking
warning `ai_classification_failed` is added. With no connector/model
configured (or AI disabled), behaviour is unchanged: no gateway call, no
warning. When an AI call happened, the review token and confirmed import
history carry the connector id, model and prompt version, while `format`
remains `csv`/`xlsx` and `ocr_used` stays false. Confirmation still learns
rules through `learn_rule` as usual.

## Catalogue

- `GET /catalogue` (`finances:read`): the closed catalogue with 14 groups and
  60 leaves localized in the request locale (`Accept-Language` or `?locale=`),
  including the `banca` savings/investment root and leaving `finance.fees` in
  `finance`, plus the five closed attribute domains (`attribute_domains`:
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
- `POST /accounts/{id}/owner` (`finances:read_write`, `Idempotency-Key`
  required, `super_admin` only): assigns an owner to an orphaned account by
  email and audits `owner_assigned` in `member_events`.
- `GET /accounts/{id}/bank-accounts` (`finances:read`): bank accounts of an
  account visible to the caller.
- `POST /accounts/{id}/bank-accounts` (`finances:read_write`,
  `Idempotency-Key` required, owner or member): adds a bank account; its
  currency must match the account base currency. `iban_last4` accepts exactly
  four letters/digits; a full IBAN is rejected with `validation_failed`. Returns
  `{ bank_account }` with status 201.

## Rules

- `GET /rules` (`finances:read`): rules visible through membership, optional
  `?account_id` filter.
- `PATCH /rules/{id}` (`finances:read_write`, `Idempotency-Key` required): edits
  `pattern` and/or `category_key`, or silences/reactivates with `active`.
  Changing a rule never rewrites confirmed movements.
- `DELETE /rules/{id}` (`finances:read_write`, `Idempotency-Key` required):
  deletes a manual rule only; learned rules return `conflict` with
  `details.reason = "rule_not_manual"`.
- There is no separate create-rule route in v1: confirmation creates or updates
  learned rules (subject to variable concepts), and these routes edit, silence
  or delete them. Manual rules are seeded/administrative fixtures and can be
  edited or deleted here.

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
  `No envelope`), `beneficiaries` (the five closed domains), `yearly` (the
  twelve monthly buckets of the natural year and each envelope's total), and the
  separate `work` (by category and `reimbursable`), `banca`, `income` and
  `internal` blocks. Envelope spend is outflows minus refunds of the same
  envelope; percentages are never stored; amounts stay in integer cents.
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
- Envelope creation and editing are not exposed by the API in v1; the schema,
  RLS, seed/demo data and report filters support them.

## Rate limits and idempotency

- Every route declares its per-identity rate limit (`120/min` reads, `30/min`
  writes, `60/min` CSV export); `POST /extract` uses its own bucket of 10
  requests per hour per user. Extract does not take an idempotency key and
  writes only `ai_usage` when the vision path runs.
- `POST /accounts`, `POST /accounts/{id}/archive`, `POST /accounts/{id}/owner`,
  `POST /accounts/{id}/bank-accounts`, `POST /imports`, `PATCH
  /movements/{id}`, `PATCH /rules/{id}` and `DELETE /rules/{id}` require
  `Idempotency-Key`; the same key and payload replays the stored answer without
  writing twice.
