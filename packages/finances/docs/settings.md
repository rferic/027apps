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
