# OweNo API

The module endpoints live under `/api/v1/oweno` and require the scopes this
module declares. Every read is filtered by membership: an `invited` member sees
the group without amounts, an `active` member reads and writes, and a member
who left or was removed sees nothing.

## Scopes

- `expenses:read`: list groups, movements and balances.
- `expenses:read_write`: create, edit and delete a movement; create a group;
  invite, remove and block members.
- `balances:read`: read the settlement plan of a group.

## Endpoints

- `PATCH /groups/{id}` renames a group (`{ name }`); only its creator may.
- `GET /groups` answers each group with `balance_minor` (what it owes the caller,
  positive, or the caller owes it, negative); the caller orders their own list
  with `PATCH /groups/order` naming every group id, in order — the position
  lives on the membership, so nobody else's list moves. `GET /groups`, `POST /groups`, `GET /groups/{id}`, `PATCH /groups/{id}`.
- `GET /groups/{id}/members`, `POST /groups/{id}/members`,
  `POST /groups/{id}/members/accept`, `DELETE /groups/{id}/members/{memberId}`,
  `POST|DELETE /groups/{id}/members/{memberId}/block`, `POST /groups/{id}/leave`.
  Removing or blocking requires a zero balance; the last active member cannot
  leave.
- `GET /groups/{id}/movements`, `POST /groups/{id}/movements`,
  `PATCH /groups/{id}/movements/{movementId}`,
  `DELETE /groups/{id}/movements/{movementId}`. Any active member of an open
  group may edit or soft-delete a movement; invited, blocked, removed and
  non-member accounts are refused, and an archived group is read-only. A
  movement's `kind` never changes.
- `GET /groups/{id}/balances`, `GET /groups/{id}/settlement`.
- `GET /groups/{id}/categories`, `POST /groups/{id}/categories`.
- `POST /groups/{id}/imports/preview`, `POST /groups/{id}/imports`,
  `GET /groups/{id}/imports`.
- `GET /groups/{id}/imports/identities`: active accounts outside the group for
  the mapping step; creator only, capped at 200. It exposes names and ids only,
  and only to someone already allowed to invite them.

Amounts are integer minor units (`amount_minor`) with an ISO 4217 currency; a
settlement has exactly one share (the receiver) and its kind is explicit.
