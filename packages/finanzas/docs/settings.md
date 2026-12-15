# Finances settings

## `finanzas.default_currency`

ISO 4217 code a new shared account starts with. It must be enabled in the
instance's currency catalogue. Default: `EUR`.

## `finanzas.ocr_enabled`

Boolean: OCR for scanned PDFs through the AI gateway. Default: `true`.

## `finanzas.max_file_mb`

Integer between 1 and 4: maximum statement file size in MB. Default: `4`
(the Vercel Functions request body limit is 4.5 MB).

## `finanzas.max_pages`

Integer between 1 and 200: maximum pages per statement. Default: `60`.

There is no storage setting: statements are never persisted.

AI connectors are not a module setting: they are Core instance infrastructure
configured in Administración → IA (`ai_connectors`), and the module uses the
ordered active global connectors with the Core gateway fallback. The Core
supports the five fixed-host providers `openai`, `gemini`, `opencode_console`,
`anthropic` and `openrouter` (see `docs/infrastructure.md`); there is no
`finanzas.ai_connectors` setting and no storage setting.
