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
closed 13 × 56 category catalogue) and the 1.1.0 rules table (learned rules,
durable amount-anchored exceptions, RLS and `learned_from` traceability), then
seeds its settings; activation makes it visible to the users it is granted to.
Uninstalling reverses the migrations and drops the schema.

## Capabilities

- Panel pages: overview, members, imports, import, rules and report.
- Settings: `finanzas.default_currency`, `finanzas.ai_connectors`,
  `finanzas.ocr_enabled`, `finanzas.max_file_mb` and `finanzas.max_pages`.
- MCP tools (read-only): `finances_list_accounts`, `finances_list_movements`
  and `finances_report`, all requiring `finanzas:read`.
- Dashboard widgets: `finanzas.summary` (app) and `finanzas.metric` (panel).
- The statement never persists: files, copies and raw model responses are
  discarded in the request; only confirmed imports and movements are stored.
- Domain rules engine (`@027apps/finanzas/domain/rules.js`): versioned concept
  normalisation, deterministic rule priority with explicit tie reporting,
  per-movement exceptions anchored to account + bank account + normalised
  concept + amount + date, and confirmation feedback that creates or updates
  rules without rewriting confirmed movements.
- Deterministic CSV/XLSX extraction (`@027apps/finanzas/extraction.js`): parses
  one uploaded statement in memory with a stored or detected bank profile
  (delimiter, encoding, date and decimal formats, signed amount or
  debit/credit columns), applies the account rules, verifies the statement
  checksum (`ok` / `mismatch` / `unverifiable`), computes per-row confidence
  and marks `identical_in_batch` rows without dropping them, and returns the
  review plus an HMAC-SHA256 token (2 h) carrying metadata only. It writes
  nothing: tabular extraction makes no AI call, so it creates no `ai_usage`
  row either. The XLSX reader is built on Node's `zlib` and has no third-party
  dependency.
