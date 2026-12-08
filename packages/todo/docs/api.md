# API — NotNow

All routes live under `/api/v1/notnow` (the module's public name) and answer
with the Core envelope. Every route is also published in the instance's OpenAPI
document (`docs/api/openapi.json`).

> **Deprecated: `/api/v1/todo` (since 2026-12-08).** NotNow's public API route
> is `/api/v1/notnow`; the old module key `/todo` was kept as an alias because
> the Android app in production still calls it. The alias is an internal rewrite
> in `apps/admin/next.config.ts`, **not** an HTTP redirect: Ktor does not follow
> redirects on unsafe methods by default, so a 308 would break every POST. Both
> paths reach the same handler with the same guards, scopes, rate limit and
> idempotency. New clients must use `/api/v1/notnow`; the alias can be removed
> once no shipped app calls it.

> The API calls them **groups**; the app calls them **lists**. Since 1.11.0 there is no automatic
> personal group: every user starts with none and creates the ones they need.

| Method | Path | Scope |
|---|---|---|
| `GET` | `/groups` | `groups:read` |
| `POST` | `/groups` | `groups:write` |
| `GET` | `/groups/{id}` | `groups:read` |
| `PATCH` | `/groups/{id}` | `groups:write` |
| `DELETE` | `/groups/{id}` | `groups:write` |
| `GET` | `/groups/{id}/members` | `groups:read` |
| `POST` | `/groups/{id}/members` | `groups:write` |
| `DELETE` | `/groups/{id}/members/{userId}` | `groups:write` |
| `POST` | `/groups/{id}/leave` | `groups:write` |
| `GET` | `/groups/{id}/tasks` | `tasks:read` |
| `POST` | `/groups/{id}/tasks` | `tasks:write` |
| `GET` | `/tasks/{id}` | `tasks:read` |
| `PATCH` | `/tasks/{id}` | `tasks:write` |
| `DELETE` | `/tasks/{id}` | `tasks:write` |
| `POST` | `/tasks/{id}/claim` | `tasks:write` |
| `POST` | `/tasks/{id}/release` | `tasks:write` |
| `POST` | `/tasks/{id}/complete` | `tasks:write` |
| `POST` | `/tasks/{id}/reopen` | `tasks:write` |
| `POST` | `/tasks/{id}/requests` | `tasks:write` |
| `GET` | `/my-tasks` | `tasks:read` |
| `GET` | `/requests` | `tasks:read` |
| `POST` | `/requests/{id}/accept` | `tasks:write` |
| `POST` | `/requests/{id}/deny` | `tasks:write` |
| `GET` | `/groups/{id}/power` | `power:read` |
| `POST` | `/groups/{id}/season/close` | `groups:write` |
| `GET` | `/groups/{id}/seasons` | `power:read` |
| `GET` | `/groups/{id}/seasons/{number}` | `power:read` |

A task is pending or done, holds one assignee or none, and the holder is the only
one who edits and completes it. Requests expire after 24 hours. A task has no
category: the instance catalog was removed in `1.8.0`.

A **one-off** task may carry a planned day and a deadline, each with an optional
local time: `planned_on` + `planned_time` and `due_on` + `due_time`, all
`YYYY-MM-DD` and `HH:MM`, all nullable. A time without its day is
`validation_failed`, and a periodic task refuses all four (its period is its
date). Completing a task keeps them as history.

A periodic task's `recurrence` is `daily`, `weekly`, `monthly` or `yearly`, and
`repeat_until` (`YYYY-MM-DD`, nullable) is its **end date**: the last day on
which a period may still start, so the period that is open always finishes. When
the next period would start after it, the task stops repeating, the closed
period is recorded in its history (a missed one if nobody completed it) and the
task is left as a done one-off (`recurrence: "none"`). An end date on a one-off
task, one that is not in the calendar, or one before the open period's start is
`validation_failed`; sending an explicit `null` clears it.

`GET /groups/{id}/tasks` orders by `planned_on`/`planned_time`, then
`due_on`/`due_time` (tasks without them go last), then title. The cursor is the
sort key of the last row, so pagination follows that order. `GET /my-tasks`
answers the caller's assigned tasks in every group they belong to, pending and
done, each with its `groupName` and in that same order.

New filters:

| Query | Meaning |
|---|---|
| `?planned=1` | tasks with a planned day |
| `?overdue=1` | pending tasks whose deadline instant already passed |

## Shapes worth knowing

- `GET /tasks/{id}` answers `{ task, occurrences }`: the periods the task went
  through, newest first (`done`/`missed`, when and by whom).
- `GET /requests?direction=incoming|outgoing` answers rows that name the task,
  its group and who asks (`taskTitle`, `groupName`, `requesterName`), so a client
  renders the inbox without extra reads. `incoming` never includes a request the
  caller made themselves.
- `GET / (group list)` includes `memberCount` and `pendingCount`, and answers in
  the caller's own order (`PATCH /groups/order` with every group id, in order;
  the position lives on the membership, so one member reordering never moves a
  group for anybody else).
- `PATCH /groups/order` answers `{ groups }` already in the new order.
- `GET /groups/{id}` answers `{ group, members }`.
- `POST /groups/{id}/leave` is a member's own way out: their pending tasks go
  free and their open requests expire, exactly as when the owner removes them.
  The owner cannot leave (`last_owner`, a group needs one). It answers `204`.

## Idempotency

`POST /groups/{id}/tasks`, `POST /tasks/{id}/complete` and
`POST /tasks/{id}/requests` **require** an `Idempotency-Key` header (8 to 120
characters). A retry with the same key and the same user answers the stored
result and changes nothing; reusing a key on a different endpoint is a
`validation_failed`. A missing header is refused before any work happens, and a
key is kept for a day: older rows are deleted on the next write.

## Errors and limits

Domain codes: `not_found`, `forbidden`, `already_assigned`, `task_done`, `task_pending`,
`request_exists`, `request_expired`, `not_assignee`, `season_closed`, `power_disabled`,
`last_owner`. Reads allow 120 requests a minute per user, writes 30; creating a
group allows 10 an hour, asking for a task 20, and closing a season 5. `reopen` and
deleting a group are capped at 10/min.

Path ids are uuids: anything else answers `not_found`. A date outside the
calendar, a time that is not `HH:MM`, a time without its day and a `cursor` that
is not one the module issued answer `validation_failed`; a malformed request is
never a 500.
