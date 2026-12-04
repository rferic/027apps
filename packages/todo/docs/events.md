# Events — NotNow

One channel, `todo-group-{id}`, resolved by `channel_members(topic text)`.

| Event | Target | Notifies |
|---|---|---|
| `todo.task_created` | channel | group, when the task is created free |
| `todo.task_created_assigned` | user | the assignee, when created with a holder |
| `todo.task_assigned` | user | the new assignee |
| `todo.task_released` | channel | group |
| `todo.task_completed` | channel | group, always |
| `todo.task_overdue` | channel | group, when a free task passes its deadline |
| `todo.task_overdue_assigned` | user | the holder, same case |
| `todo.task_planned` | channel | group, when a free task reaches its planned day or time |
| `todo.task_planned_assigned` | user | the holder, same case |
| `todo.task_missed_period` | channel | group, when a period closes with a free task undone |
| `todo.task_missed_period_assigned` | user | the holder, same case |
| `todo.request_created` | user | current holder |
| `todo.request_resolved` | user | requester |
| `todo.season_closed` | channel | group |
| `todo.task_deleted` | admins | none: the audit trace of a panel delete |

The actor never receives their own notification: the Core filters the caller out
before sending. Each event maps to one of four notification kinds the user can
silence per device (`todo.task`, `todo.overdue`, `todo.request`, `todo.season`).
`todo.task_deleted` is the exception: it is not news for anybody, so it is only
an outbox row for the administrators until the Core ships its audit service.

## When they go out

The deadline and the plan are announced once per task and date. Two sweeps write
the same stamps: `job_due` (module SQL, every 5 minutes, manifest `jobs`) and the
read path (opening the group or its tasks). The job cannot write this outbox —
module SQL never references `public` — so it returns the notices it wants and the
dispatcher enqueues them in the same transaction; the read sweep is the safety
net for a failed tick.

- A deadline without a time is due when the day ends, in the group's timezone;
  with a time, at that local instant (daylight saving included).
- A plan without a time counts from the first minute of its day.
- A plan and a deadline on the same instant produce one notice: the deadline's.
- Completing or deleting the task before the instant means no notice. Changing
  the plan (or the deadline) re-arms it.
