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

The service reads the category from `public.settings` (`category_key =
'routines'`), falling back to the `DEFAULT_ROUTINE_SETTINGS` values in
`packages/routines/src/types.ts` when a value is missing or out of range. The
SQL `job_tick` function reads `app.module_settings`, which the Core dispatcher
fills with the `routines` category before calling it; a missing or malformed
`missed_after_minutes` falls back to `60` minutes (clamped to the `30..240`
range). These are admin settings: they appear in the module card's **Settings**
tab at `/panel/routines/settings` (the generic module-settings route), not in
the PWA.
