# Routines settings

Settings live in the `routines` category (`settings[].category = routines`),
label `Routines`, icon `clock`, sort order 110. None is public or secret; all
have `mcp_access: "read"`.

| Key | Type | Default | Range | Meaning |
|---|---|---|---|---|
| `default_alarm_mode` | string (select) | `full_screen` | `full_screen`, `notification`, `none` | Alarm type a new routine proposes. Each routine keeps its own value. |
| `snooze_minutes` | int | `10` | 5..60 | Minutes added by a personal snooze. |
| `snooze_max` | int | `3` | 1..5 | Maximum snoozes per person and take. |
| `missed_after_minutes` | int | `60` | 30..240 | Minutes after the take time before the job marks it `missed`. |
| `max_times_per_routine` | int | `12` | 1..24 | Maximum local times per routine. |

The SQL job and widget functions read the module settings from
`current_setting('app.module_settings', true)` and fall back to these defaults
when absent. The dispatcher publishes the `routines` category before calling
`job_tick` (T04).
