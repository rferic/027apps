# Finances settings

## `finanzas.default_currency`

ISO 4217 code a new shared account starts with. It must be enabled in the
instance's currency catalogue. Default: `EUR`.

## `finanzas.ai_connectors`

JSON object with the primary AI connector and ordered fallbacks:
`{ "primary": "", "fallbacks": [] }`. The panel renders it with a custom picker
instead of the generic editor; ids are validated against existing, non-archived
connectors.

## `finanzas.ocr_enabled`

Boolean: OCR for scanned PDFs through the connector. Default: `true`.

## `finanzas.max_file_mb`

Integer between 1 and 25: maximum statement file size in MB. Default: `10`.

## `finanzas.max_pages`

Integer between 1 and 200: maximum pages per statement. Default: `60`.

There is no storage setting: statements are never persisted.
