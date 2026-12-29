# Routines API

The canonical API base is `/api/v1/routines` (module key `routines`). It
requires the module to be active and one of the two scopes:

- `routines:read` — list, today, categories, participant candidates, detail,
  history and occurrence range.
- `routines:read_write` — create, update, delete, pause, resume, participants,
  leave, preferences, resolve, correct, snooze and dismiss.

Responses use the ADR 0007 envelope `{ error: { code, message, request_id,
details? } }`. Every read filters by membership (creator or participant with a
`user_id`): a caller without access to the module gets `insufficient_scope`, a
caller with access but outside the routine gets `not_found`. Writes accept an
`Idempotency-Key` header (scoped per user and endpoint; a replay returns the
stored answer, a reused key with a different payload is `conflict`).

## Endpoints

| Method | Path | Scope | Body / query |
|---|---|---|---|
| GET | `/api/v1/routines` | `routines:read` | `include_paused?` (default `true`) |
| POST | `/api/v1/routines` | `routines:read_write` | routine create body |
| GET | `/api/v1/routines/today` | `routines:read` | `date?` (`YYYY-MM-DD`; defaults to today in the caller's profile timezone, falling back to the instance timezone) |
| GET | `/api/v1/routines/categories` | `routines:read` | `locale?` |
| GET | `/api/v1/routines/participant-candidates` | `routines:read` | `q?` |
| GET | `/api/v1/routines/{id}` | `routines:read` | — |
| PATCH | `/api/v1/routines/{id}` | `routines:read_write` | routine update body |
| DELETE | `/api/v1/routines/{id}` | `routines:read_write` | — (204) |
| GET | `/api/v1/routines/{id}/history` | `routines:read` | `cursor?`, `limit?` (1..100, default `20`) |
| GET | `/api/v1/routines/{id}/occurrences` | `routines:read` | `from`, `to` (both `YYYY-MM-DD`, `from <= to`) |
| POST | `/api/v1/routines/{id}/pause` | `routines:read_write` | — |
| POST | `/api/v1/routines/{id}/resume` | `routines:read_write` | — |
| POST | `/api/v1/routines/{id}/participants` | `routines:read_write` | `{ user_id }` (returns the updated routine detail) |
| DELETE | `/api/v1/routines/{id}/participants/{userId}` | `routines:read_write` | — (returns the updated routine detail) |
| POST | `/api/v1/routines/{id}/leave` | `routines:read_write` | — (204) |
| PUT | `/api/v1/routines/{id}/preferences` | `routines:read_write` | `{ alarm_mode?, courtesy_push? }` |
| POST | `/api/v1/routines/{id}/occurrences/resolve` | `routines:read_write` | `{ date, time, state, marked_at? }` |
| POST | `/api/v1/routines/{id}/occurrences/snooze` | `routines:read_write` | `{ date, time }` |
| POST | `/api/v1/routines/{id}/occurrences/dismiss` | `routines:read_write` | `{ date, time }` |
| POST | `/api/v1/routines/{id}/occurrences/correct` | `routines:read_write` | `{ date, time, state, note? }` |

Rate limits inherit the instance defaults: reads 120/min and writes 60/min per
user. The published contract lives in `docs/api/openapi.json` and is checked by
`pnpm check:openapi`.

Reads return their resource directly: `GET /api/v1/routines` → `{ routines:
[...] }`, `GET /api/v1/routines/{id}` → `{ routine: {...} }`, `GET
/api/v1/routines/today` → `{ date, occurrences: [...] }`, `GET
/api/v1/routines/{id}/history` → `{ history: [...], nextCursor }` (newest
first), `GET /api/v1/routines/{id}/occurrences` → `{ occurrences: [...] }`,
`GET /api/v1/routines/categories` → `{ locale, categories: [...] }` and `GET
/api/v1/routines/participant-candidates` → `{ candidates: [...] }`. Writes
return the affected routine detail (`{ routine }`), except `DELETE
/api/v1/routines/{id}` and `POST .../leave`, which are `204`. Field-level
shapes are the OpenAPI source of truth.

## Categories

`GET /api/v1/routines/categories` returns the closed catalogue with the
localized label, semantic colour token and palette icon name for each key:
`medication`, `baby`, `hygiene`, `home`, `food`, `exercise`, `pets`, `other`.

## Routine inputs

`POST /api/v1/routines` and `PATCH /api/v1/routines/{id}` accept `title`
(1..120), `times` (`HH:MM`, 1..`max_times_per_routine`, unique; the setting
defaults to `12` with a hard cap of `24`), `weekdays`
(ISO 8601 1..7, unique, non-empty; Monday 1, Sunday 7; default all),
`startDate` (`YYYY-MM-DD`, default today in the instance timezone), `endDate`
(`YYYY-MM-DD` or `null`, on or after `startDate`, inclusive), `category`
(catalogue key), `notes` (`null` or 1..2000), `defaultAlarmMode`
(`full_screen` | `notification` | `none`), `soundEnabled` and `vibrateEnabled`
booleans. `tz` is not sent: the server freezes the instance timezone at
creation. In `PATCH` every field is optional; `times` and `weekdays` are
complete replacements, and any edit reprojects pending takes from today onward
without touching resolved ones. Any participant edits, deletes and leaves; the
creator adds and removes participants and cannot leave.

## Occurrences

`GET /api/v1/routines/today?date=` projects expected takes without writing
them; a take has the identity `(routine_id, date, time)` and its state is
`pending`, `done`, `skipped` or `missed`. A projected take without a row has
`occurrence_id: null` and `state: "pending"`. Today's resource is
`{ routine_id, title, category, date, time, scheduled_at, state, occurrence_id,
resolved_by, resolved_by_name, resolved_at, my: { snooze_count, snoozed_until,
dismissed_at } }`.

- `resolve` marks `done` or `skipped` for everyone; it is naturally idempotent
  for the same state and answers `occurrence_closed` (with the winner's
  `state`, `resolved_by`, `resolved_at`) for another state. `marked_at` inside
  the take window (5 min before to `missed_after_minutes` after, at most 5 min
  in the future, date within the last 7 days) records an offline mark, using
  `late_sync` when the take was already `missed`.
- `correct` changes a closed take to another result and writes an audited
  `routine_history` row; a pending take answers `occurrence_open`.
- `snooze` and `dismiss` are personal (`routine_person_states`) and never change
  the global state; snooze stops at `snooze_max` with `snooze_limit_reached`.
- `pause` sets `paused_at` and deletes pending occurrences from today onward;
  `resume` clears it and materialises only today's future times.

## Error codes

| Code | HTTP | When |
|---|---|---|
| `validation_failed` | 400 | zod shape or cross-field validation (title, times, weekdays, range, category, notes, state, `marked_at` window, participant without module access) |
| `insufficient_scope` | 403 | missing scope, inactive module or no access to the module |
| `forbidden` | 403 | a non-creator participant tries to add or remove participants |
| `not_found` | 404 | unknown routine, non-participant, unknown participant to remove or leave |
| `occurrence_not_found` | 404 | `(date, time)` is not an expected take and has no row |
| `occurrence_open` | 409 | `correct` on a pending take |
| `occurrence_closed` | 409 | `resolve`/`snooze`/`dismiss` on a closed or differently resolved take; `details: { state, resolved_by, resolved_at }` |
| `owner_cannot_leave` | 409 | the creator tries to leave |
| `owner_protected` | 409 | someone tries to remove the creator |
| `snooze_limit_reached` | 409 | the person already snoozed that take `snooze_max` times; `details: { snooze_count, snooze_max }` |
| `routine_paused` | 409 | `resolve`/`snooze`/`dismiss` on a paused routine with an existing occurrence |

> Note: `validation_failed` keeps the repository ADR 0007 HTTP status (400).
