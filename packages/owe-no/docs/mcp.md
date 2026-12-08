# MCP tools — OweNo

OweNo declares these tools in `manifest.json` (`mcp_tools`) and serves them from
its own MCP endpoint, `/mcp/owe-no`. Each tool is a thin layer over the module's
REST API (`/api/v1/owe-no`, see [api.md](api.md)): same guards, same scopes, same
validation and the same representation. Arguments use the REST field names, and a
domain failure answers the Core error envelope with a stable `code`
(`not_found`, `forbidden`, `conflict`, `validation_failed`, …).

The name declared here is the name on the wire; the audit log records it as
`owe-no.<name>`. `kind` is `read` for a tool that only reads and `write` for one
that creates, updates, deletes, links, blocks or settles. An instance exposed
with `mcp_exposed = read` hides and refuses every `write` tool.

Amounts are integer minor units (`amount_minor`) with an ISO 4217 currency. Every
read is filtered by membership: an `invited` member sees the group without
amounts, an `active` member reads and writes, and a member who left or was
removed sees nothing. The two writes the REST API makes idempotent keep that
contract: they accept an `idempotency_key` and a retry replays the stored result.

Shapes below match the published OpenAPI document: `OweGroup`, `OweMember`,
`OweMovement`, `OweCategory`, `OweBalanceList`, `OweSettlement` and
`OweGroupSummary`.

## Groups

### `owe_no_list_groups`

List the groups the caller belongs to. Each group carries `balance_minor` (what
it owes the caller when positive, or what the caller owes it when negative).

- Kind: `read` · Scope: `expenses:read`
- Arguments: none.
- Returns: `{ groups: OweGroup[] }` (`GET /groups`).

### `owe_no_create_group`

Create a group; the creator joins as an active member.

- Kind: `write` · Scope: `expenses:read_write`
- Arguments: `name` (1..80), `currency` (ISO 4217), and optionally `locale`
  (two-letter; seeds the default categories in that language).
- Returns: `{ group: OweGroup }` (`POST /groups`).

### `owe_no_get_group`

Get one group with its members.

- Kind: `read` · Scope: `expenses:read`
- Arguments: `group_id` (uuid).
- Returns: `{ group: OweGroup, members: OweMember[] }` (`GET /groups/{id}`).

### `owe_no_rename_group`

Rename a group (creator only).

- Kind: `write` · Scope: `expenses:read_write`
- Arguments: `group_id` (uuid), `name` (1..80).
- Returns: `{ group: OweGroup }` (`PATCH /groups/{id}`).

### `owe_no_reorder_groups`

Reorder the caller's own group list. The position lives on the membership, so
another member's list never moves.

- Kind: `write` · Scope: `expenses:read_write`
- Arguments: `group_ids` (1..100 unique uuids, in the wanted order).
- Returns: `{ groups: OweGroup[] }` already in the new order
  (`PATCH /groups/order`).

## Members

### `owe_no_list_members`

List the members of a group.

- Kind: `read` · Scope: `expenses:read`
- Arguments: `group_id` (uuid).
- Returns: `{ members: OweMember[] }` (`GET /groups/{id}/members`).

### `owe_no_add_member`

Invite a registered user or add a fictitious member (creator only).

- Kind: `write` · Scope: `expenses:read_write`
- Arguments: `group_id` (uuid), `display_name` (1..80), and optionally
  `invitee_id` (uuid) to invite a registered account.
- Returns: `{ member: OweMember }` (`POST /groups/{id}/members`).

### `owe_no_remove_member`

Remove a member from a group (creator only). The balance must be zero unless
`mode` is `ghost`, which keeps the pending balance on a removed account.

- Kind: `write` · Scope: `expenses:read_write`
- Arguments: `group_id` (uuid), `member_id` (uuid), and optionally `mode`
  (`settle`|`ghost`, defaults to `settle`).
- Returns: no content (`DELETE /groups/{id}/members/{memberId}`).

### `owe_no_accept_invitation`

Accept the caller's invitation and become an active member.

- Kind: `write` · Scope: `expenses:read_write`
- Arguments: `group_id` (uuid).
- Returns: no content (`POST /groups/{id}/members/accept`).

### `owe_no_decline_invitation`

Decline the caller's invitation to a group.

- Kind: `write` · Scope: `expenses:read_write`
- Arguments: `group_id` (uuid).
- Returns: no content (`POST /groups/{id}/members/decline`).

### `owe_no_block_member`

Block an account in the group (creator only). The balance must be zero unless
`mode` is `ghost`; a fictitious member cannot be blocked.

- Kind: `write` · Scope: `expenses:read_write`
- Arguments: `group_id` (uuid), `member_id` (uuid), and optionally `mode`
  (`settle`|`ghost`, defaults to `settle`).
- Returns: no content (`POST /groups/{id}/members/{memberId}/block`).

### `owe_no_unblock_member`

Lift a block so the account can be invited again.

- Kind: `write` · Scope: `expenses:read_write`
- Arguments: `group_id` (uuid), `member_id` (uuid).
- Returns: no content (`DELETE /groups/{id}/members/{memberId}/block`).

### `owe_no_link_member`

Link a fictitious member to a registered account (creator only).

- Kind: `write` · Scope: `expenses:read_write`
- Arguments: `group_id` (uuid), `member_id` (uuid), `user_id` (uuid).
- Returns: no content (`POST /groups/{id}/members/{memberId}/link`).

### `owe_no_leave_group`

Leave a group. The balance must be zero; the creator hands the group over.

- Kind: `write` · Scope: `expenses:read_write`
- Arguments: `group_id` (uuid).
- Returns: no content (`POST /groups/{id}/leave`).

## Categories

### `owe_no_list_categories`

List the categories of a group, for the movement form.

- Kind: `read` · Scope: `expenses:read`
- Arguments: `group_id` (uuid).
- Returns: `{ categories: OweCategory[] }` (`GET /groups/{id}/categories`).

### `owe_no_create_category`

Create a category in a group (any active member).

- Kind: `write` · Scope: `expenses:read_write`
- Arguments: `group_id` (uuid), `name` (1..40).
- Returns: `{ category: OweCategory }` (`POST /groups/{id}/categories`).

### `owe_no_update_category`

Rename or archive a category. An archived one keeps its history.

- Kind: `write` · Scope: `expenses:read_write`
- Arguments: `group_id` (uuid), `category_id` (uuid) and at least one of `name`
  (1..40) or `archived` (boolean).
- Returns: `{ category: OweCategory }`
  (`PATCH /groups/{id}/categories/{categoryId}`).

## Movements

### `owe_no_list_movements`

List a group's expenses and settlements, newest first, without deleted rows.

- Kind: `read` · Scope: `expenses:read`
- Arguments: `group_id` (uuid) and optionally `limit` and `offset`.
- Returns: `{ movements: OweMovement[] }` (`GET /groups/{id}/movements`).

### `owe_no_create_movement`

Record an expense with an equal or exact split, or a settlement (exactly one
receiver who is not the payer).

- Kind: `write` · Scope: `expenses:read_write`
- Arguments: `group_id` (uuid), `kind` (`expense`|`settlement`), `description`
  (1..200), `amount_minor` (positive integer), `occurred_on` (`YYYY-MM-DD`),
  `paid_by` (member uuid), `participants` (1..200 `{ member_id, amount_minor? }`),
  optionally `category_id` (uuid) and `idempotency_key`.
- Returns: `{ movement: OweMovement }` (`POST /groups/{id}/movements`).

### `owe_no_update_movement`

Edit a movement (its author or the group creator).

- Kind: `write` · Scope: `expenses:read_write`
- Arguments: `group_id` (uuid), `movement_id` (uuid) and the same body as
  `owe_no_create_movement`: `kind`, `description`, `amount_minor`,
  `occurred_on`, `paid_by`, `participants`, optionally `category_id`.
- Returns: no content (`PATCH /groups/{id}/movements/{movementId}`).

### `owe_no_delete_movement`

Soft-delete a movement (its author or the group creator). Money is never erased:
the row is kept out of the lists.

- Kind: `write` · Scope: `expenses:read_write`
- Arguments: `group_id` (uuid), `movement_id` (uuid).
- Returns: no content (`DELETE /groups/{id}/movements/{movementId}`).

## Balances and summary

### `owe_no_get_balances`

Get what each member paid minus what they owe in a group.

- Kind: `read` · Scope: `balances:read`
- Arguments: `group_id` (uuid).
- Returns: `{ balances: [{ member_id, display_name, amount_minor }] }`
  (`GET /groups/{id}/balances`).

### `owe_no_get_settlement`

Get who pays whom to settle a group, exact when the group is small enough.

- Kind: `read` · Scope: `balances:read`
- Arguments: `group_id` (uuid).
- Returns: `{ exact: boolean, transfers: [{ from, to, amount_minor }] }`
  (`GET /groups/{id}/settlement`).

### `owe_no_get_summary`

Get month and lifetime totals, per-person totals, categories and the six-month
evolution.

- Kind: `read` · Scope: `expenses:read`
- Arguments: `group_id` (uuid).
- Returns: `{ summary: OweGroupSummary }` (`GET /groups/{id}/summary`).

## Imports

### `owe_no_preview_import`

Dry-run a Splitwise CSV: counts, errors, unresolved names and duplicates. It
changes nothing.

- Kind: `read` · Scope: `expenses:read_write` (the panel's import step is gated
  by the write scope)
- Arguments: `group_id` (uuid), `csv` (up to 2 MiB).
- Returns: `{ movements, payments, derived, skipped, errors: [{ line, message }],
  currencies, unresolved, duplicates, sample }`
  (`POST /groups/{id}/imports/preview`).

### `owe_no_import_movements`

Commit a Splitwise CSV in one transaction (creator only). Duplicates need
`confirm_duplicates`.

- Kind: `write` · Scope: `expenses:read_write`
- Arguments: `group_id` (uuid), `csv`, and optionally `mapping`
  (CSV name → member or account uuid), `new_members`
  (`[{ name, display_name?, user_id? }]`), `confirm_duplicates` (boolean),
  `reset` (boolean) and `idempotency_key`.
- Returns: `{ created, skipped_duplicates, errors, categories }`
  (`POST /groups/{id}/imports`).

### `owe_no_list_imports`

List the import batches of a group (creator only).

- Kind: `read` · Scope: `expenses:read_write`
- Arguments: `group_id` (uuid).
- Returns: `{ imports: [{ id, group_id, group_name, imported_by, row_count,
  created_count, created_at }] }` (`GET /groups/{id}/imports`).

### `owe_no_list_import_mapping`

List the group's members and the active accounts outside it that an imported CSV
name can be mapped to (creator only, capped at 200).

- Kind: `read` · Scope: `expenses:read_write`
- Arguments: `group_id` (uuid).
- Returns: `{ options: [{ id, display_name, kind, email }] }`
  (`GET /groups/{id}/imports/mapping`).
