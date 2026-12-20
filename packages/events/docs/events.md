# Events events

The module declares one notification event:

- `events.reminder`: targeted at `user`, with `notify: ["push"]`. The module's
  reminder job emits one notice per recipient for each due reminder; another
  module never emits a reminder for an event.

## Jobs

| Job | Schedule (UTC) | Function |
|---|---|---|
| `remind` | `*/5 * * * *` | `job_remind` |
| `reconcile` | `10 0 * * *` | `job_reconcile` |

A module job cannot write the Core outbox; it returns its notices and the
dispatcher enqueues them in the same transaction. Jobs of an inactive module do
not run, and uninstalling removes them.

### `remind`

One call claims due `scheduled` reminders in `remind_at` order and returns
`{ "notices": [...] }` in the same transaction as the claim. Each notice is
`events.reminder` for one recipient (the creator plus the participants with a
`user_id`, deduplicated), with `target: "user"`, `notify: ["push"]` and
`resource: { event_id, title, value, unit, starts_at }`. If the transaction
fails, the claimed rows stay `scheduled`.

- A reminder more than one hour late becomes `skipped` / `late`.
- A due reminder with no active event or no user audience becomes `skipped` /
  `no_recipients`.
- At most 200 rows and 400 notices (counting recipients) are claimed per call.
  A reminder is claimed whole with all its recipients; rows that would cross
  the notice cap stay `scheduled` for the next tick.
- All reminders are relative to the event start (`starts_at`, which for an
  all-day event is its derived 09:00 `tz` anchor). A range never emits an end
  reminder.

### `reconcile`

Runs once a day using each event's own `tz` for calendar dates:

- Advances expired `yearly` occurrences to the next one anchored at 09:00 `tz`
  (`29 February` clamps to `28 February` in non-leap years) and keeps the
  month/day identity of `starts_on`.
- Repairs the materialized reminders of active future events against
  `reminder_spec`: cancels stale occurrences (`date_changed`) and offsets no
  longer in the spec (`spec_changed`), and arms missing offsets whose
  `remind_at` is still in the future. `sent` and `cancelled` rows and archived
  events are left untouched.
- Prunes retention: terminal reminder history (`sent`, `cancelled`, `skipped`)
  after 365 days, and archived events with their reminders after 30 days.
