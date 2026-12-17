# Finances settings

## Terminology

The user interface calls the shared container a **group** (Spanish «Grupo», English
«Group»): it holds members, rules, envelopes and reports. The API, JSON fields
(`account_id`, `account`, `accounts`) and database tables keep the `accounts`
name. The real bank account is always **Cuenta bancaria** (Bank account); it is
never renamed to group.

## `finances.default_currency`

ISO 4217 code a new group starts with. It must be enabled in the
instance's currency catalogue. Default: `EUR`.

## `finances.ocr_enabled`

Boolean: AI interpretation through the AI gateway for CSV, XLSX and PDF
statements when `finances.ai` selects a connector/model. When false, CSV/XLSX
and text-layer PDFs use the deterministic parser and scanned PDFs fail with
`pdf_requires_vision`. Default: `true`.

## `finances.max_file_mb`

Integer between 1 and 4: maximum statement file size in MB. Default: `4`
(the Vercel Functions request body limit is 4.5 MB).

## `finances.max_pages`

Integer between 1 and 200: maximum pages per statement. Default: `60`.

## `finances.ai`

JSON selection of the connector and model used for AI-first interpretation of
CSV, XLSX and PDF statements (with deterministic fallback when the AI call
fails), edited on the standard module settings page with a proper control (connector → model
loaded from the provider through that connector, prices and token limits
auto-filled from the provider catalogue or the curated fallback and editable
under advanced options, ordered fallbacks). Shape:

```json
{
  "primary": {
    "connector_id": "uuid",
    "model": "gemini-2.5-flash-lite",
    "input_price_micros_per_mtok": 75000,
    "output_price_micros_per_mtok": 300000,
    "max_input_tokens": 1048576,
    "max_output_tokens": 65536
  },
  "fallbacks": []
}
```

Connectors (provider account + encrypted credential + lifecycle) are Core
instance infrastructure configured in Administración → Ajustes → IA
(`ai_connectors`); the module stores only this per-call selection and never a
key. A model without known pricing must have its prices entered manually before
saving: no price is ever assumed. There is no `finances.ai_connectors` setting
and no storage setting: statements are never persisted.

## `finances.statement_reminder_enabled`

Boolean: global switch for the missing-statement push reminder. Default:
`true`. When false the scheduled job `statement_reminders` sends nothing, even
for bank accounts that keep their own switch on.

## `finances.statement_reminder_days`

Integer between 1 and 31: days after the last day of the previous calendar
month before sending the reminder. Default: `14` (the 14th of the current month
for values up to 28; for 29–31 it is plain date arithmetic from the previous
month's last day). Out-of-range or malformed stored values fall back to 14 in
the job.

## Missing statement reminder behaviour

Each bank account has a per-account switch `statement_reminder_enabled`
(default `true`), editable from the panel, PWA and Android bank-account
management by an `owner`/`member`; a `viewer` only reads it. The job
`statement_reminders` runs from the Core module-job dispatcher (manifest cron
`*/30 * * * *`, `timeout_seconds` 30) and uses the database clock and the
instance timezone (`localization.timezone`, default `UTC`) to resolve "today".
The frequent schedule only makes a sparse external ticker reliably find a due
slot; the pass itself is idempotent and notifies at most once per bank account
and month.

- **Previous calendar month**: the calendar month immediately before today in
  the instance timezone.
- **Covered**: a confirmed `imports` row of that bank account with
  `period_start <= previous month start` and `period_end >= previous month end`.
  An import period that spans several months covers a month only when it
  contains the whole month (for example `2026-11-01..2026-12-15` covers
  November 2026; `2026-11-05..2026-12-10` does not). Empty statements cannot be
  confirmed (`POST /imports` requires at least one row), so they never create an
  import and never cover a month.
- **No reminder**: a bank account with no import history at all, an
  archived bank account or group, a group without an active owner, a bank
  account with the switch off, or the global switch off. A reminder is sent once
  per bank account and previous month (`statement_reminder_log` primary key);
  repeated job runs and restarts never duplicate it.
- **Owner targeting**: every active `owner` member of the group with a user id
  receives one notice of type `finances.statement_missing` (target `user`,
  resource naming the bank account, group and `YYYY-MM` month, `notify: ["push"]`).
- **Reset group data (#460)** preserves each bank account's switch and the
  reminder dedupe log; after clearing imports there is no import history, so no
  reminder fires until a statement is imported again, and an already notified
  month is never notified twice.
