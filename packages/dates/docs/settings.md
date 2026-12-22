# Dates settings

| Key | Type | Default | Meaning |
|---|---|---|---|
| `default_reminder_value` | int (1–365) | `1` | Default offset value for a new reminder. |
| `default_reminder_unit` | string (select) | `days` | Default offset unit: `hours` or `days`. |
| `max_reminders` | int (1–10) | `5` | Maximum reminders per event. |

None of the settings is secret or public. The event timezone lives on each
event (`tz`), captured from the instance timezone at creation time.
