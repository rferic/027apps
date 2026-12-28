# Routines events

Routines declares two notification event types, both `target: "user"` with
`notify: ["push"]`, and one job.

| Type | When | Resource (never includes notes) |
|---|---|---|
| `routines.take` | Emitted once per take by the `tick` job for the PWA; Android ignores it because its local alarm is authoritative. | `routine_id`, `title`, `time`, `date`, `scheduled_at`, `category` |
| `routines.courtesy` | Emitted to every other participant with `courtesy_push = true` when a take is marked done or not done (resolve or correction). Never sent to the actor. | `routine_id`, `title`, `date`, `time`, `state`, `actor_name` |

Both types are in the Core notification catalog (`NotificationKind` in
`packages/core/src/notifications/catalog.ts`) so the panel, app and PWA can
mute them. A take is notified at most once (`take_notified_at`), and the
courtesy notice is at most one per recipient and action.

## Job `tick`

`tick` runs `job_tick()` on cron `*/5 * * * *` (UTC) with a 60-second timeout.
In 1.0.0 the function has its final signature and returns an empty `notices`
array; T04 fills the materialization, expiry and notification body.
