# MCP tools — NotNow

NotNow declares these tools in `manifest.json` (`mcp_tools`) and serves them from
its own MCP endpoint, `/mcp/todo`. Each tool is a thin layer over the module's
REST API (`/api/v1/notnow`, see [api.md](api.md)): same guards, same scopes, same
validation and the same representation. Arguments use the REST field names, and
a domain failure answers the Core error envelope with a stable `code`
(`not_found`, `forbidden`, `validation_failed`, …).

The name declared here is the name on the wire; the audit log records it as
`todo.<name>`. `kind` is `read` for a tool that only reads its own data and
`write` for one that creates, updates, deletes, claims, completes or requests
**or** that hands out data reserved to whoever may write — the member picker
searches every account in the instance, so it is a `write` even though it
changes nothing. An instance exposed with `mcp_exposed = read` hides and refuses
every `write` tool.

The three writes the REST API makes idempotent keep that contract: they take an
`idempotency_key` (8 to 120 characters) and a retry with the same key and the
same payload replays the stored result instead of duplicating the work.

Groups answer `TodoGroup` rows and tasks answer `TodoTask` rows, exactly as
`docs/api.md` and the published OpenAPI document describe them.

## Groups

### `notnow_list_groups`

List the groups the caller belongs to, with `memberCount` and `pendingCount`, in
the caller's own order.

- Kind: `read` · Scope: `groups:read`
- Arguments: none.
- Returns: `{ groups: TodoGroup[] }` (`GET /groups`).

### `notnow_create_group`

Create a group; the caller joins as its owner.

- Kind: `write` · Scope: `groups:write`
- Arguments: `name` (1..240), and optionally `timezone` (1..64),
  `power_enabled` (boolean) and `power_period`
  (`infinite`|`weekly`|`monthly`|`yearly`).
- Returns: `{ group: TodoGroup }` (`POST /groups`).

### `notnow_get_group`

Get one group with its members.

- Kind: `read` · Scope: `groups:read`
- Arguments: `group_id` (uuid).
- Returns: `{ group: TodoGroup, members: TodoMember[] }` (`GET /groups/{id}`).

### `notnow_update_group`

Rename a group, change its timezone or configure power (owner only).

- Kind: `write` · Scope: `groups:write`
- Arguments: `group_id` (uuid) and at least one of `name`, `timezone`,
  `power_enabled`, `power_period`.
- Returns: `{ group: TodoGroup }` (`PATCH /groups/{id}`).

### `notnow_delete_group`

Delete a group and its tasks. The owner only; a personal group cannot be deleted.

- Kind: `write` · Scope: `groups:write`
- Arguments: `group_id` (uuid).
- Returns: `{ deleted: true }` (`DELETE /groups/{id}`).

### `notnow_reorder_groups`

Reorder the caller's own group list. The position lives on the membership, so
another member's list never moves.

- Kind: `write` · Scope: `groups:write`
- Arguments: `group_ids` (1..100 unique uuids, in the wanted order).
- Returns: `{ groups: TodoGroup[] }` already in the new order
  (`PATCH /groups/order`).

## Members

### `notnow_list_members`

List the members of a group.

- Kind: `read` · Scope: `groups:read`
- Arguments: `group_id` (uuid).
- Returns: `{ members: TodoMember[] }` (`GET /groups/{id}/members`).

### `notnow_add_member`

Add a registered user to a group (owner only).

- Kind: `write` · Scope: `groups:write`
- Arguments: `group_id` (uuid), `user_id` (uuid).
- Returns: `{ members: TodoMember[] }` (`POST /groups/{id}/members`).

### `notnow_remove_member`

Remove a member from a group (owner only). Their pending tasks become free.

- Kind: `write` · Scope: `groups:write`
- Arguments: `group_id` (uuid), `user_id` (uuid).
- Returns: `{ members: TodoMember[] }` (`DELETE /groups/{id}/members/{userId}`).

### `notnow_find_member_candidates`

Find registered people the group owner can still add, by display name. It is
declared `write` on purpose: the answer is a slice of the instance's account
list (ids and names of people outside the group), which no read scope in this
module exposes, so only a caller who may write — and, in the domain, only the
owner — gets it. It changes nothing.

- Kind: `write` · Scope: `groups:write` (it exposes accounts to invite)
- Arguments: `group_id` (uuid), `q` (2..80 characters).
- Returns: `{ candidates: [{ id, displayName }] }`
  (`GET /groups/{id}/member-candidates`).

### `notnow_leave_group`

Leave a group. The caller's pending tasks become free and their open requests
expire; the owner cannot leave.

- Kind: `write` · Scope: `groups:write`
- Arguments: `group_id` (uuid).
- Returns: no content (`POST /groups/{id}/leave`).

## Tasks

### `notnow_list_tasks`

List a group's tasks ordered by planning, then deadline, then title, with
filters and a cursor.

- Kind: `read` · Scope: `tasks:read`
- Arguments: `group_id` (uuid) and optionally `state`
  (`pending`|`done`|`all`), `assignee` (`me`), `overdue` (true),
  `planned` (true), `limit` (1..100) and `cursor` (opaque, as returned).
- Returns: `{ tasks: TodoTask[], nextCursor: string | null }`
  (`GET /groups/{id}/tasks`).

### `notnow_create_task`

Create a task in a group.

- Kind: `write` · Scope: `tasks:write`
- Arguments: `group_id` (uuid), `title` (1..240), `idempotency_key`, and
  optionally `notes` (max 4000), `power` (1..5), `assignee_id` (uuid),
  `planned_on` + `planned_time`, `due_on` + `due_time` (`YYYY-MM-DD` and
  `HH:MM`), `recurrence` (`none`|`daily`|`weekly`|`monthly`|`yearly`),
  `repeat_until` and `keep_assignee`.
- Returns: `{ task: TodoTask }` (`POST /groups/{id}/tasks`).

### `notnow_get_task`

Get a task and the history of its periods.

- Kind: `read` · Scope: `tasks:read`
- Arguments: `task_id` (uuid).
- Returns: `{ task: TodoTask, occurrences: TodoOccurrence[] }`
  (`GET /tasks/{id}`).

### `notnow_update_task`

Edit a task. A free task is edited by any member; a held one only by its holder.

- Kind: `write` · Scope: `tasks:write`
- Arguments: `task_id` (uuid) and at least one of `title`, `notes`, `power`,
  `planned_on`, `planned_time`, `due_on`, `due_time`, `repeat_until`.
- Returns: `{ task: TodoTask }` (`PATCH /tasks/{id}`).

### `notnow_delete_task`

Delete a pending task. A completed task stays and keeps counting.

- Kind: `write` · Scope: `tasks:write`
- Arguments: `task_id` (uuid).
- Returns: `{ deleted: true }` (`DELETE /tasks/{id}`).

### `notnow_claim_task`

Take a free task as the caller.

- Kind: `write` · Scope: `tasks:write`
- Arguments: `task_id` (uuid).
- Returns: `{ task: TodoTask }` (`POST /tasks/{id}/claim`).

### `notnow_release_task`

Release the caller's task so it is free again.

- Kind: `write` · Scope: `tasks:write`
- Arguments: `task_id` (uuid).
- Returns: `{ task: TodoTask }` (`POST /tasks/{id}/release`).

### `notnow_complete_task`

Complete a task as its holder.

- Kind: `write` · Scope: `tasks:write`
- Arguments: `task_id` (uuid), `idempotency_key`.
- Returns: `{ task: TodoTask }` (`POST /tasks/{id}/complete`).

### `notnow_reopen_task`

Reopen a completed task while its season is still open.

- Kind: `write` · Scope: `tasks:write`
- Arguments: `task_id` (uuid).
- Returns: `{ task: TodoTask }` (`POST /tasks/{id}/reopen`).

### `notnow_request_task`

Ask the holder for a task.

- Kind: `write` · Scope: `tasks:write`
- Arguments: `task_id` (uuid), `idempotency_key`.
- Returns: `{ request: TodoRequest }` (`POST /tasks/{id}/requests`).

### `notnow_list_my_tasks`

List the caller's tasks across every group they belong to, pending and done,
each with its `groupName`.

- Kind: `read` · Scope: `tasks:read`
- Arguments: none.
- Returns: `{ tasks: TodoMyTask[] }` (`GET /my-tasks`).

### `notnow_list_requests`

List task requests. `incoming` never includes a request the caller made.

- Kind: `read` · Scope: `tasks:read`
- Arguments: `direction` (`incoming`|`outgoing`, defaults to `incoming`).
- Returns: `{ requests: TodoRequest[] }` (`GET /requests`).

### `notnow_accept_request`

Accept a request as the holder; the task moves to the requester.

- Kind: `write` · Scope: `tasks:write`
- Arguments: `request_id` (uuid).
- Returns: `{ request: TodoRequest }` (`POST /requests/{id}/accept`).

### `notnow_deny_request`

Deny a request as the holder; nothing changes.

- Kind: `write` · Scope: `tasks:write`
- Arguments: `request_id` (uuid).
- Returns: `{ request: TodoRequest }` (`POST /requests/{id}/deny`).

## Power and seasons

### `notnow_get_power_board`

Get the power ranking of the season in progress.

- Kind: `read` · Scope: `power:read`
- Arguments: `group_id` (uuid).
- Returns: `{ board: TodoBoard }` (`GET /groups/{id}/power`).

### `notnow_close_season`

Close the season, archive the ranking and start from zero (owner only).

- Kind: `write` · Scope: `groups:write`
- Arguments: `group_id` (uuid).
- Returns: `{ board: TodoBoard }` (`POST /groups/{id}/season/close`).

### `notnow_list_seasons`

List the archived seasons of a group.

- Kind: `read` · Scope: `power:read`
- Arguments: `group_id` (uuid).
- Returns: `{ seasons: TodoSeason[] }` (`GET /groups/{id}/seasons`).

### `notnow_get_season`

Get one archived season with its ranking.

- Kind: `read` · Scope: `power:read`
- Arguments: `group_id` (uuid), `number` (season number).
- Returns: `{ season: TodoSeason }` (`GET /groups/{id}/seasons/{number}`).
