# MCP tools — Finances

## Terminology

The user interface calls the shared container a **group** (Spanish «Grupo», English
«Group»): it holds members, rules, envelopes and reports. The API, JSON fields
(`account_id`, `account`, `accounts`) and database tables keep the `accounts`
name. The real bank account is always **Cuenta bancaria** (Bank account); it is
never renamed to group.

Finances declares three **read-only** tools in `manifest.json` (`mcp_tools`).
All of them require `finances:read`, are `audience: user` and
`exposure: default`; none requires a write scope, and there is no write or
admin tool in v1. The registry lives in `apps/admin/src/lib/mcp/finances.ts`,
serves the module at `/mcp/finances` and reads through
`@027apps/finances/accounts.js`, `movements.js` and `report.js`. Every query
filters by active shared-group membership; IBAN, connector keys and
extraction data are never selected or returned (accounts list only
`id, name, institution, kind, currency`, and movements never include `iban` or
connector fields). The module's REST surface lives at `/api/v1/finances`; its
errors use the ADR 0007 envelope with no statement content.

### `finances_list_accounts`

List the shared groups and bank accounts the caller can see.

- Kind: `read` · Scope: `finances:read`
- Arguments: none.
- Returns: `{ accounts: [{ id, name, base_currency, role, bank_accounts:
  [{ id, name, institution, kind, currency }] }] }` for the caller's active
  memberships; archived accounts and bank accounts are omitted.

### `finances_list_movements`

List confirmed movements for a group, filtered by date range, category,
attributes and envelope, paginated by cursor.

- Kind: `read` · Scope: `finances:read`
- Arguments: `account_id?`, `from`, `to`, `category_key?` (one key or an array
  of keys), `nature?` (`one_off`|`subscription`|`refund`|`fee`|`transfer`),
  `recurring?` (`yes`|`no`), `cost_type?` (`fixed`|`variable`), `beneficiary?`
  (`me`|`partner`|`children`|`household`|`others`), `reimbursable?`
  (`yes`|`no`|`pending`), `envelope_id?`, `cursor?`.
- Returns: `{ movements: MovementView[], next_cursor: string | null }`, newest
  first (`occurred_on desc, created_at desc, id desc`), 50 per page. A
  `MovementView` carries `id`, `import_id`, `account_id`, `bank_account_id`,
  `occurred_on`, `amount_minor`, `currency`, `concept`, `normalized_concept`,
  `category_key`, `nature`, `recurring`, `cost_type`, `beneficiary`,
  `reimbursable`, `envelope_id`, `matched_rule_id`, `occurrence`, `created_at`
  and `updated_at`; it never carries IBAN or connector/extraction fields. The
  opaque cursor is the keyset of the last returned movement; pass `next_cursor`
  back as `cursor` for the next page. Only active memberships and the
  requested date range are visible; a foreign `account_id` returns an empty
  page.

### `finances_report`

Totals by category, envelope or beneficiary for a period; the consumption total
excludes internal transfers, work spending and banking savings/investment,
which are reported in their own blocks.

- Kind: `read` · Scope: `finances:read`
- Arguments: `from`, `to`, `group_by` (`category`|`envelope`|`beneficiary`,
  default `category`), optional `categories` (leaf keys, or a group key to
  select all its leaves), `nature`, `recurring`, `cost_type`, `beneficiary`,
  `reimbursable`, `envelope` (UUID or `none`), `account_id` (group scope),
  `bank_account_id` (bank-account scope inside that group, validated against
  active membership/ownership; foreign or unknown is `not_found`) and `year`
  (natural year of the yearly block). Dates are calendar dates (`YYYY-MM-DD`)
  and `from <= to` is validated before any query runs.
- Returns: `{ from, to, group_by, personal_total_minor,
  groups: [{ key, label, amount_minor, movement_count }], category_groups: [{
  key, label, amount_minor, movement_count, leaves }], envelopes, beneficiaries,
  by_cost_type, by_nature, by_recurring, by_reimbursable: [{ key, amount_minor,
  count }], monthly_categories: [{ month, total_minor, by_group: [{ key,
  amount_minor, count }] }], yearly: { year, from, to, envelopes: [{ key,
  label, months, total_minor }] },
  work: { total_minor, by_category, by_reimbursable }, banca: { total_minor,
  by_category }, income: { total_minor, by_category }, internal: { total_minor,
  by_category }, currencies }`. `personal_total_minor` and `groups` are the
  consumption total and grouped spending (positive céntimos; a positive
  movement with `nature = "refund"` reduces its group) over the caller's
  visible accounts and exclude `internal.*`, `trabajo.*`, `banca.*` and
  `income.*`. `category_groups` carries the group/leaf breakdown ordered by
  absolute amount descending, the four `by_*` breakdowns group personal
  spending by the closed cost type, nature, recurring and reimbursable domains
  (ordered by absolute amount descending; `key = "none"` when a movement has no
  value, with labels localized client-side) and reflect the same active
  filters, `monthly_categories` is the ascending zero-filled monthly evolution
  of personal spending by catalogue category group over `from`..`to` (capped
  to the last 24 months ending at `to`; refunds net against their month, groups
  are ordered by absolute amount descending with net-zero groups omitted, and
  every active filter applies), `envelopes` always includes `No envelope`, `beneficiaries` lists the
  five closed domains, and `yearly` holds the twelve monthly buckets of the
  natural year per envelope. Work spending is broken down by `trabajo.*` category and by
  `reimbursable` (`yes` advance, `pending` receivable, `no` real work cost);
  `banca.*` savings/investment, `income.*` and `internal.*` each have their own
  block (banking reported above internal).
