# MCP tools — Papers

Papers declares five tools in `manifest.json` (`mcp_tools`): two `read`
(`papers_list`, `papers_get`) and three `write` (`papers_create`,
`papers_update`, `papers_delete`). Every tool is `audience: user`; the reads
require `papers:read`, the writes require `papers:read_write`, and
`papers_delete` is `exposure: optional` so it stays out of the curated context
by default. The registry lives in `apps/admin/src/lib/mcp/papers.ts`, serves
the module at `/mcp/papers` and calls the same use cases as the REST surface
(`apps/admin/src/lib/paper-cases.ts`, `/api/v1/papers`): the same zod edge,
category validation against the closed catalogue, actor trace (`owner_id`,
`created_by` / `updated_by`), idempotency, the same alerts-switch rules and
the same optional dates bridge. Every document operation is scoped to the
caller's ownership.

Every write accepts an optional `idempotency_key` argument in place of the
REST `Idempotency-Key` header: repeating a key with the same payload replays the
stored answer, and reusing it with another payload is `conflict`.

This module handles metadata only. **No tool accepts or returns files,
attachments or photo data**: document files live only encrypted on the Android
app. The full document number is not exposed over MCP either; `papers_list`
and `papers_get` return only `number_last4`, and the explicit reveal route
remains the only way to read the full number. `title` is the document's name
(shown in lists, fallback to the category label when null); `subject` is the
person or asset it belongs to.

Output labels and the event title composed by the bridge use English.

### `papers_list`

List the caller's own papers, ordered by expiry (default) or category, with
expiry projections and cursor pagination. Another user's documents never
appear; a document lookup outside the caller's ownership is a uniform
`not_found`.

- Kind: `read` · Scope: `papers:read` · Exposure: `default`
- Arguments: `category_key?`, `group_key?`, `state?`
  (`pending`|`in_progress`|`renewed`), `expiry_status?`
  (`none`|`expired`|`due_7`|`due_30`|`due_60`|`ok`), `sort?`
  (`expiry`|`category`), `include_archived?` (`"true"`|`"false"`), `q?`
  (1..100, searches title, subject and translated category), `limit?`
  (1..100), `cursor?`.
- Returns: `{ documents: Document[], next_cursor: string | null }`
  (`GET /papers`). Each document carries `id`, `category_key`,
  `category_label`, `category_color`, `category_icon`, `group_key`,
  `group_label`, `group_color`, `group_icon`, `title`, `subject`, `issuer`,
  `number_last4`, `issued_on`, `expires_on`, `state`, `archived_at`,
  `renewed_at`, `alerts_enabled`, `alert_days`, `days_left`, `expiry_status`,
  `band_days`, `expiry_label`, `band_label`, `created_at` and `updated_at`.
  Never the full number and never file data.
- Errors: `validation_failed`, `category_not_found` (an unknown
  `category_key`), `insufficient_scope`, `conflict` (a cursor that does not
  match the sort).

### `papers_get`

Get one of the caller's own papers with its category, name, subject, issuer,
state, alerts switch and event link state.

- Kind: `read` · Scope: `papers:read` · Exposure: `default`
- Arguments: `document_id` (uuid).
- Returns: `{ document: Document, event_link }` (`GET /papers/{id}`). The
  document is the same projection as the list (category and group labels,
  expiry projection, `alerts_enabled`, `number_last4`; never the full number).
  `event_link` is the link state (`status`, `synced_expires_on`, `last_error`,
  `dismissed_at`, `removal_requested_at`) or `null` when the dates module is
  unavailable. Never file data.
- Errors: `validation_failed`, `not_found` (unknown id or owned by another
  user), `insufficient_scope`.

### `papers_create`

Create a paper with a category from the closed catalogue and an optional
expiry and alerts switch.

- Kind: `write` · Scope: `papers:read_write` · Exposure: `default`
- Arguments: `category_key` (mandatory; validated against the closed
  catalogue), optional `title` (max 120), `subject`, `issuer`, `number`, `issued_on`
  (`YYYY-MM-DD`), `expires_on` (`YYYY-MM-DD`), `state`
  (`pending`|`in_progress`|`renewed`), `alerts_enabled` (boolean, default
  `false`), `alert_days` (1..10 unique whole days 1..365, default
  `[60, 30, 7]`, normalized descending) and `idempotency_key?`. Turning
  `alerts_enabled` on requires `expires_on` and an available dates module. A
  legacy `visibility` argument is accepted and ignored.
- Returns: `{ document: Document, event_link }` (`POST /papers`).
- Errors: `validation_failed`, `category_not_found`,
  `alerts_require_expiry`, `event_link_unavailable`, `event_link_sync_failed`,
  `event_link_invalid_input`, `event_link_source_mismatch`, `conflict`,
  `insufficient_scope`.

### `papers_update`

Edit one of the caller's own papers' category, fields, dates, state, number or
alerts switch with the same rules as the API.

- Kind: `write` · Scope: `papers:read_write` · Exposure: `default`
- Arguments: `document_id` (uuid), at least one of `category_key`, `title`,
  `subject`, `issuer`, `number`, `issued_on`, `expires_on`, `state`,
  `alerts_enabled`, `alert_days`, and optional `idempotency_key?`. A legacy
  `visibility` argument is accepted and ignored. `category_key` is validated
  against the closed catalogue, and `alert_days` follows the same 1..365 unique
  whole-day rules (1..10 offsets, normalized descending). Turning alerts on
  requires an expiry and an available dates module; turning them off or
  removing the expiry calls `remove` on the linked event and rejects with
  `event_link_sync_failed` if the dates module cannot be reached. Changing
  `alert_days` with alerts on updates the linked event reminders.
- Returns: `{ document: Document, event_link }` (`PATCH /papers/{id}`).
- Errors: `validation_failed`, `category_not_found`, `not_found`,
  `document_archived`, `alerts_require_expiry`, `event_link_unavailable`,
  `event_link_sync_failed`, `event_link_invalid_input`,
  `event_link_source_mismatch`, `conflict`, `insufficient_scope`.

### `papers_delete`

Delete a paper, removing its linked event first when the dates module is
available; with the bridge unavailable the removal stays pending on the link.

- Kind: `write` · Scope: `papers:read_write` · Exposure: `optional`
- Arguments: `document_id` (uuid), `idempotency_key?`.
- Returns: `{ id, pending_removal }` (`DELETE /papers/{id}` answers 204;
  `pending_removal` is `true` when the bridge was unavailable).
- Errors: `validation_failed`, `not_found`, `event_link_sync_failed` (the
  linked event could not be removed, so the document is kept), `conflict`,
  `insufficient_scope`.
