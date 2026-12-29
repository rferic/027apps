# MCP tools — Routines

The `routines` module exposes eight tools over MCP, all `audience: user`.
Reads require `routines:read`; writes require `routines:read_write`. Every tool
calls the same use cases as the REST API (`/api/v1/routines`), so validation,
membership filtering, idempotency and the history audit are identical.

The module endpoint always serves a `routines_list_tools` helper listing the
module's tools. `default` tools fill the curated `tools/list` catalogue;
`optional` tools (`routines_history`, `routines_delete`) stay out of it until
the instance enables them and are discovered through `module_tools`. A write
tool is also hidden and refused when the instance exposes the module as
`mcp_exposed = read`.

Every write accepts an optional `idempotency_key` argument, the MCP equivalent
of the REST `Idempotency-Key` header.

### `routines_list`

Read tool (`routines:read`, `exposure: default`). Lists the caller's routines
(created or shared) with category, times, weekdays, state, next take and
today's counts. Arguments:

- `include_paused` (boolean, optional, default `true`): include paused
  routines.

### `routines_today`

Read tool (`routines:read`, `exposure: default`). Lists the takes of a day
(defaults to today in the caller's profile timezone, falling back to the
instance timezone) with state, time, actor and result, including expected
takes that have not been materialised yet (`occurrence_id: null`). Arguments:

- `date` (`YYYY-MM-DD`, optional).

### `routines_history`

Read tool (`routines:read`, `exposure: optional`). Reads the transition
history of one of the caller's routines, newest first, with actor name, source
and optional correction note. Arguments:

- `routine_id` (uuid, required)
- `limit` (integer 1..100, optional, default `20`)

### `routines_create`

Write tool (`routines:read_write`, `exposure: default`). Creates a routine owned
by the caller, who becomes its creator and first participant. `times` and
`weekdays` are complete lists; `start_date` defaults to today in the instance
timezone and the server freezes `tz`. Arguments:

- `title` (1..120), `times` (1..`max_times_per_routine` unique `HH:MM`; the
  setting defaults to `12` with a hard cap of `24`), `category` (catalogue key)
- `weekdays` (ISO 8601 1..7, optional, default all), `start_date` (`YYYY-MM-DD`,
  optional), `end_date` (`YYYY-MM-DD` or `null`, optional)
- `notes` (1..2000, optional), `default_alarm_mode` (`full_screen` |
  `notification` | `none`, optional), `sound_enabled`, `vibrate_enabled`
  (optional)
- `idempotency_key` (optional)

### `routines_update`

Write tool (`routines:read_write`, `exposure: default`). Edits any field of a
routine the caller takes part in (any participant may edit), replaces
`times`/`weekdays` when sent, reprojects pending takes from today onward and
records `last_edited_by/at`. Arguments:

- `routine_id` (uuid, required)
- any field of `routines_create`, all optional, plus `paused` (boolean,
  optional: pauses or resumes the routine)
- `idempotency_key` (optional)

### `routines_mark`

Write tool (`routines:read_write`, `exposure: default`). Marks a take done or
not done for everyone, recording the caller and time. A same-state repeat is
idempotent; another state answers `occurrence_closed` with the winner's state.
A valid `marked_at` inside the take window — from 5 minutes before to
`missed_after_minutes` after the take time, at most 5 minutes in the future,
and a take date within the last 7 days — accepts an offline mark as
`late_sync` (including a take the job already expired to `missed`). Arguments:

- `routine_id` (uuid, required), `date` (`YYYY-MM-DD`), `time` (`HH:MM`)
- `state` (`done` | `skipped`)
- `marked_at` (ISO 8601 UTC instant, optional/nullable)
- `idempotency_key` (optional)

### `routines_correct`

Write tool (`routines:read_write`, `exposure: default`). Corrects an already
closed take to another result; the correction is audited with the caller, the
previous state and the optional note. A pending take answers `occurrence_open`.
Arguments:

- `routine_id` (uuid, required), `date` (`YYYY-MM-DD`), `time` (`HH:MM`)
- `state` (`done` | `skipped` | `missed`)
- `note` (1..280, optional)
- `idempotency_key` (optional)

### `routines_delete`

Write tool (`routines:read_write`, `exposure: optional`). Deletes a routine
and its history for every participant (any participant may delete). Arguments:

- `routine_id` (uuid, required)
- `idempotency_key` (optional)
