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
