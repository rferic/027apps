# Finances API

The module endpoints live under `/api/v1/finances` (`moduleKey: "finanzas"`) and
require one of the two scopes this module declares. Every read is filtered by
membership; an active member reads, while `owner`/`member` write and a `viewer`
only reads.

## Scopes

- `finanzas:read`: read accounts, members, bank accounts, categories, imports,
  movements, rules and reports; also the three read-only MCP tools.
- `finanzas:read_write`: every write, including member management, imports and
  movement corrections.

## Member endpoints

- `GET /accounts/{id}/members` (`finanzas:read`): members and roles of the
  account visible to the caller.
- `POST /accounts/{id}/members` (`finanzas:read_write`): an `owner` adds a
  registered person by `{ email, role? }`. The answer is generic and never
  reveals whether the address belongs to an account.
- `PATCH /accounts/{id}/members/{memberId}` (`finanzas:read_write`): an `owner`
  changes a member's role (`owner`|`member`|`viewer`). The last effective owner
  cannot be demoted (`conflict`, `details.reason = "last_owner"`).
- `DELETE /accounts/{id}/members/{memberId}` (`finanzas:read_write`): an `owner`
  removes a member; the last effective owner cannot be removed.
- `POST /accounts/{id}/leave` (`finanzas:read_write`): an `owner`/`member`
  leaves the account; the last effective owner must transfer first.

Every write leaves a row in `member_events` (`added`, `role_changed`, `removed`,
`left`, `owner_assigned`).

The rest of the v1 surface (accounts, bank accounts, extraction, imports,
catalogue, rules, envelopes and report) lands in its own sprint task.

The deterministic CSV/XLSX extraction use case is already available to the
module (`@027apps/finanzas/extraction.js`, `extractStatement`): it parses one
statement in memory, applies the account rules, computes the checksum and
confidence, returns the review with a signed two-hour metadata-only token, and
writes nothing. Its `POST /extract` route lands with the API task.
