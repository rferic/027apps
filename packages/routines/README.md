# Routines

Family routines with several daily times, shared take marking, history and
Android alarms. The technical module key is `routines`; the public name is
**Routines** in all nine languages (it is a brand, never translated); the
canonical API base is `/api/v1/routines`.

This package is the complete 1.1.0 module (T02–T07): the schema and
service-only RLS, the pure occurrence domain, the application layer (service,
REST API, `job_tick`, outbox, Web Push, OpenAPI and the eight MCP tools), the
Android app (local alarms, receivers, offline queue, UI, history, sharing and
the dashboard widget), the panel and PWA surfaces, the A1 amber branding, the
nine-language i18n and an idempotent demo. What remains before public release
is the T08 gate (QA/E2E, a physical Android device run and a security audit),
after which the landing card moves from `in-development` to `available` with
real captures.

## Requirements

- The Core's identity helper (`public.core_current_user_id()`) for RLS policies,
  installed by the platform.
- Nothing else: the module owns its schema (`module_routines`) and declares no
  `requires`. Dates keeps its own events and is not touched.

## Install and activate

Installing runs the two migrations:

- **1.0.0** — the six tables (`routines`, `routine_times`,
  `routine_participants`, `routine_occurrences`, `routine_person_states`,
  `routine_history`) with their checks, unique indexes and FK to
  `public.profiles` with `on delete set null`; the helpers
  `routine_weekdays_valid(smallint[])` and
  `routine_scheduled_at(date, time, text)`; the `job_tick()` and four widget
  function bodies; and row level security **enabled on every table with no
  policy** (service-only). It also ships the nine locale maps.
- **1.1.0** — the demo only (`seed_demo`/`clear_demo` functions); it does not
  touch the 1.0.0 schema or functions.

Uninstalling reverses the migrations cleanly and drops the schema; the Core
cleans the module's settings, translations and registry row.

## Capabilities

- **Branding**: amber (A1), `assets/icon.svg` (solid ring, arrow and check) and
  the palette icon `routines-cycle` (`@027apps/core/icons`) for the dock and
  headers.
- **Closed category catalogue** (`src/catalogue.ts`): 8 categories —
  `medication` (sky, `pill`), `baby` (rose, `baby`), `hygiene` (cyan,
  `droplet`), `home` (indigo, `home`), `food` (emerald, `utensils`),
  `exercise` (amber, `dumbbell`), `pets` (teal, `paw`), `other` (slate,
  `tag`) — with labels in the nine locales. The SQL check constraint mirrors
  the keys. Icon names belong to the shared icon palette
  (`packages/core/src/icons/registry.json`), so the category and module icons
  resolve to the same SVG paths in panel, PWA and Android.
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
- **i18n**: nine locales (`en, es, ca, it, fr, de, pt, gl, eu`) in
  `locales/`; the notification labels and UI strings are reviewed in T07, with
  the native-language proofreading still pending in T08.
- **Demo** (`manifest.demo`, migration `1.1.0`): `seed_demo`/`clear_demo`
  plant and remove three neutral English routines shared by the demo family;
  see below.

## Demo

`seed_demo` plants three neutral routines in English — medication with two
daily takes, baby care and a home routine — shared by the demo users Ana,
Luis and Marta, with done, missed and pending takes and one audited correction
in the history. It is idempotent, and `clear_demo` removes only what it seeded
(by exact titles, cascading through times, participants, occurrences and
history). The demo test lives in `packages/db-tests/src/demo`.

## Landing and status

The landing card is in `in-development`, not `available`: it shows the A1 amber
logo and an "In development" notice, a few real features, and no captures or
mockups. It does not promise a PWA alarm, a native Android widget or recurrence
beyond weekdays. It moves to `available` with real emulator and panel captures
when T08 closes.

## Surfaces (client parity)

All three surfaces are implemented and declared in the sprint README:

- **Panel** (`/panel/routines`, `/panel/routines/all`): today list, all
  routines, detail/edit with history and corrections, sharing, and the
  `routines.next`/`routines.pending` widgets.
- **PWA** (`/app/routines`, `/app/routines/[id]`): the same lists and actions,
  the dashboard widget, and Web Push for `routines.take` (best-effort) and
  `routines.courtesy`.
- **Android**: the native app with exact local alarms, receivers, the offline
  action queue, UI, history, sharing and the `routines.next_app`/
  `routines.today_app` dashboard widgets. `routines.take` is ignored (the local
  alarm is authoritative); `routines.courtesy` is shown and cancels the local
  alarm for that take.
- **API** (`/api/v1/routines`, scopes `routines:read`/`routines:read_write`) and
  **MCP** (eight `routines_*` tools, `audience: user`).
