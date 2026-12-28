# Routines API

The canonical API base is `/api/v1/routines` (module key `routines`). It
requires the module to be active and one of the two scopes:

- `routines:read` — list, today, categories, participant candidates, detail
  and history.
- `routines:read_write` — create, update, delete, pause, resume, participants,
  leave, preferences, resolve, correct, snooze and dismiss.

The endpoints and their zod edge are implemented and published in OpenAPI in
T04. This document is the T02 initial contract: identity, scopes, the closed
category catalogue and the occurrence resource shape.

## Categories

`GET /api/v1/routines/categories` returns the closed catalogue with the
localized label, semantic colour token and palette icon name for each key:
`medication`, `baby`, `hygiene`, `home`, `food`, `exercise`, `pets`, `other`.

## Routine inputs

`POST /api/v1/routines` and `PATCH /api/v1/routines/{id}` accept `title`
(1..120), `times` (`HH:MM`, 1..`max_times_per_routine`, unique), `weekdays`
(ISO 8601 1..7, unique, non-empty; Monday 1, Sunday 7), `startDate`
(`YYYY-MM-DD`), `endDate` (`YYYY-MM-DD` or `null`, on or after `startDate`,
inclusive), `category` (catalogue key), `notes` (`null` or 1..2000),
`defaultAlarmMode` (`full_screen` | `notification` | `none`), `soundEnabled`
and `vibrateEnabled` booleans. `tz` is not sent: the server freezes the
instance timezone at creation.

## Occurrences

`GET /api/v1/routines/today?date=` projects expected takes without writing
them; a take has the identity `(routine_id, date, time)` and its state is
`pending`, `done`, `skipped` or `missed`. Resolving, snoozing and dismissing
are personal or global as described in the sprint spec; the domain is in
`src/domain/`.

Error codes follow ADR 0007 and the spec §9.1: `validation_failed`,
`insufficient_scope`, `not_found`, `occurrence_not_found`, `occurrence_open`,
`occurrence_closed`, `owner_cannot_leave`, `owner_protected`,
`snooze_limit_reached`, `forbidden`, `routine_paused`.
