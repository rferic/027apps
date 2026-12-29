# Routines events

Routines declares two notification event types, both `target: "user"` with
`notify: ["push"]`. Neither resource ever carries the routine's notes.

| Type | When | Resource |
|---|---|---|
| `routines.take` | Emitted once per take by the `tick` job for the PWA; Android ignores it because its local alarm is authoritative. | `routine_id`, `title`, `time`, `date`, `scheduled_at`, `category` |
| `routines.courtesy` | Emitted to every other participant with `courtesy_push = true` when a take is marked done or not done (resolve or a correction to `done`/`skipped`). Never sent to the actor, and never for snooze, dismiss, expiry or pause. | `routine_id`, `title`, `date`, `time`, `state`, `actor_name` |

Both types are in the Core notification catalog (`NotificationKind` in
`packages/core/src/notifications/catalog.ts`) so the panel, app and PWA can
mute them. A take is notified at most once (`take_notified_at`), and the
courtesy notice is at most one per recipient and action. The Core outbox
discards a recipient who has lost access to the module at delivery time.

Push data mapping in `publishPending`:

- `routines.take`: `key`, `module`, `resource_id` / `routine_id`, `title`,
  `time`, `date`, `scheduled_at`, `category`.
- `routines.courtesy`: `key`, `module`, `resource_id` / `routine_id`, `title`,
  `date`, `time`, `state`, `actor` / `actor_name` (it carries no
  `scheduled_at` or `category`, which are take-only).

Web Push (`platform = 'web'`) and FCM tokens are routed by platform: web
subscriptions go through the Web Push sender, native tokens through FCM. The
push never includes notes; a client with its privacy switch on composes the
generic text instead of the routine title.

## Job `tick`

`tick` runs `job_tick()` on cron `*/5 * * * *` (UTC) with a 60-second timeout,
in one transaction:

1. **Materialize today** for every routine that is not paused, whose date range
   and ISO weekday match the local date of its own timezone, and that still has
   at least one participant with a `user_id` (a routine orphaned by deleted
   accounts is invisible and never materialised), inserting occurrences with
   `on conflict (routine_id, occurrence_date, scheduled_time) do nothing`.
2. **Expire** pending takes whose `scheduled_at + missed_after_minutes <=
   now()`, setting `state = 'missed'`, `resolved_at = scheduled_at +
   missed_after_minutes`, `resolved_by = null`, and inserting one
   `routine_history` row with `source = 'auto_missed'`.
3. **Notify** pending takes with `scheduled_at` in the last 5-minute window and
   `take_notified_at is null`: marks `take_notified_at = now()` and returns one
   `notices` entry per recipient (participants with a `user_id` whose effective
   alarm mode is not `none`; `inherit` uses the routine's `default_alarm_mode`).
   The batch is capped at 400 notices counting recipients; the rest remain
   unnotified for the next tick. A take with no eligible recipients is marked
   as notified and produces no notice.

Repeating the job in the same minute creates no duplicate take, expires
nothing twice and emits no duplicate notice. If the transaction fails, every
change rolls back and the next tick retries.
