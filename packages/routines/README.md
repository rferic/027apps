# Routines

Family routines with several daily times, shared take marking, history and
Android alarms. The technical module key is `routines`; the public name is
**Routines** in all nine languages (it is a brand, never translated); the
canonical API base is `/api/v1/routines`.

This package ships the 1.0.0 module contract (T02), the pure occurrence domain
(T03) and the application layer (T04): service use cases, `/api/v1/routines`,
the complete `job_tick` and widget bodies, the courtesy outbox, Web Push data
mapping, OpenAPI and the eight MCP tools. It is temporarily marked
`027apps.devOnly` in its `package.json` so it stays out of the production
module catalogue until T07 adds its public landing card and real captures.
Android arrives in T05; panel and PWA UI in T06; demo, landing and final
documentation in T07.

## Requirements

- The Core's identity helper (`public.core_current_user_id()`) for RLS policies,
  installed by the platform.
- Nothing else: the module owns its schema (`module_routines`) and declares no
  `requires`. Dates keeps its own events and is not touched.

## Install and activate

Installing runs the 1.0.0 migration: the six tables (`routines`,
`routine_times`, `routine_participants`, `routine_occurrences`,
`routine_person_states`, `routine_history`) with their checks, unique indexes
and FK to `public.profiles` with `on delete set null`; the helpers
`routine_weekdays_valid(smallint[])` and
`routine_scheduled_at(date, time, text)`; the `job_tick()` and four widget
function signatures; and row level security **enabled on every table with no
policy** (service-only). Uninstalling reverses the migration cleanly and drops
the schema; the Core cleans the module's settings, translations and registry
row.

## Capabilities

- **Closed category catalogue** (`src/catalogue.ts`): 8 categories —
  `medication` (sky, `pill`), `baby` (rose, `baby`), `hygiene` (cyan,
  `droplet`), `home` (indigo, `home`), `food` (emerald, `utensils`),
  `exercise` (amber, `dumbbell`), `pets` (teal, `paw`), `other` (slate,
  `tag`) — with labels in the nine locales. The SQL check constraint mirrors
  the keys. Icon names belong to the shared icon palette (T01); until the
  registry lands, `ROUTINE_ICON_PATHS` in `src/catalogue.ts` holds the same
  `name` + single SVG path shape, ready to be lifted into
  `packages/core/src/icons/registry.json`.
- **Occurrence domain** (`src/domain/`): `scheduledInstant(date, time, tz)`
  with the explicit DST rules (gap → first valid instant, overlap → the first
  occurrence), the shared DST case table in `src/domain/dst-cases.json`,
  `projectDay`, derived occurrence state, the state machine (`resolve` with
  the 60-minute window and `late_sync`, `correct`, automatic `missed`,
  `snooze`, `dismiss`), routine validation, pure reprojection on edit/pause/
  resume and the participation/creator permission model.
- **Settings** (`docs/settings.md`): `default_alarm_mode`, `snooze_minutes`,
  `snooze_max`, `missed_after_minutes`, `max_times_per_routine`.
- **Events** (`docs/events.md`): `routines.take` and `routines.courtesy`, both
  `target: user` with `notify: ["push"]`.
- **Job**: `tick` (`job_tick`) every 5 minutes UTC, timeout 60 s.
- **Dashboard widgets**: `routines.next`, `routines.pending`,
  `routines.next_app`, `routines.today_app`.
- **Scopes**: `routines:read`, `routines:read_write`.
- **Storage model**: one occurrence per `(routine, local date, local time)`;
  global state shared by participants; personal snooze/dismiss state separate;
  append-only history that cascades with the routine.
- **Service, API and MCP** (`src/service.ts`, `src/usecases/`,
  `src/store/postgres.ts`): create, list, today, detail, history, update,
  delete, pause, resume, participants, leave, preferences, resolve, correct,
  snooze and dismiss over the domain. Every read filters by membership; write
  routes and MCP tools share the same use cases and accept an `Idempotency-Key`
  (or MCP `idempotency_key`). See `docs/api.md`, `docs/mcp.md` and
  `docs/events.md`.
- **Authorisation**: service-only RLS; the module service filters every read
  and write by participation and checks module access. The API gate adds module
  access and scopes (`routines:read` / `routines:read_write`).

## Surfaces (client parity)

T04 changes no client UI yet: the panel and PWA consume the service/API and the
Android app consumes the API and shared DST table in T05/T06. The API and MCP
contracts, demo (T07) and the three surfaces are declared in the sprint README.
