# MCP tools — Finances

Finances declares three read-only tools in `manifest.json` (`mcp_tools`). All of
them require `finanzas:read`, are `audience: user`, `exposure: default` and are
implemented in the MCP task; the module's REST surface lives at
`/api/v1/finances`.

### `finances_list_accounts`

List the shared accounts and bank accounts the caller can see.

- Kind: `read` · Scope: `finanzas:read`
- Arguments: none.
- Returns: the accounts and their bank accounts.

### `finances_list_movements`

List confirmed movements for an account, filtered by date range, category,
attributes and envelope, paginated by cursor.

- Kind: `read` · Scope: `finanzas:read`
- Arguments: `account_id?`, `from`, `to`, `category_key?`, `nature?`,
  `recurring?`, `cost_type?`, `beneficiary?`, `reimbursable?`, `envelope_id?`,
  `cursor?`.
- Returns: confirmed movements, paginated by cursor.

### `finances_report`

Totals by category, envelope or beneficiary for a period; the consumption total
excludes internal transfers, work spending and banking savings/investment,
which are reported in their own blocks.

- Kind: `read` · Scope: `finanzas:read`
- Arguments: `from`, `to`, `group_by` (`category`|`envelope`|`beneficiary`).
- Returns: totals by category, envelope or beneficiary, with the work block and
  the `banca` block reported separately (above `internal`).
