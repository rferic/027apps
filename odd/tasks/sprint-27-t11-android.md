# Sprint 27 — T11 Android app for the Dates module

Objective: ship the Dates module (`dates` key, public name Dates/Fechas) in the Android app: Upcoming main screen with a month calendar tab, detail, create/edit with the three time shapes, reminders, participants selector, source projections, delete/leave rules, the `dates.next` home widget card and `dates.reminder` push deep links. Branch: `sprint/27-t11-android` · delivery: draft PR against `sprint/27-eventos-impl`. Test runner: `ANDROID_HOME=$HOME/Library/Android/sdk ./gradlew :app:testDebugUnitTest`, `:app:assembleDebug`, `:app:lintDebug`.

## Surfaces

- Android (`apps/android`): module screen, widget card, push deep link, notification mute label already present, fuchsia accent, strings in the nine locales, version bump and changelog.
- Panel (`apps/admin`): no change in T11 (delivered in T09/T10).
- PWA (`/app`): no change in T11 (delivered in T12).
- API/OpenAPI: no change in T11 (consumes `/api/v1/dates` as delivered in T08).

## Specs

- S1: Upcoming is the module's main screen; the month calendar is the second tab, with all-day ranges occupying every day, yearly events projected by month/day (29 February clamps to the 28th) and timed ranges occupying every local day in the event `tz`.
- S2: Home widget card `dates.next` translates the server's value/label/params into the device language, substitutes `{title}`, shows the empty sentence at zero and opens the Dates module.
- S3: Push `dates.reminder` opens the named event (`resource_id` → `date_event` start action + `event` extra); the notification type can be muted in Settings → Notifications and is composed as `"{title} — {when}"` with singular/plural in all nine locales.
- S4: Create/edit supports all-day (optional end), timed instant and timed range with the API's validation; birthday/anniversary require all-day; reminders validate 1..365, units hours/days, duplicates and the five-reminder maximum; payloads send the chosen shape coherently (explicit nulls on shape changes, `allDay` always present) and never send date fields for a `source`.
- S5: Participants use `GET /api/v1/dates/participant-candidates` (people with access plus free-text names); only the creator manages participants and non-creator updates omit `participants`.
- S6: Detail shows time shape, participants, reminders, notes and last edit (author resolved from you/participants/candidates, date in event tz); a `source` shows the locked date, origin reference and link to the origin module, with title and reminders editable.
- S7: Any audience can edit and delete; a participant can leave; the creator sees the leave action disabled with the `owner_cannot_leave` domain error; API errors map to localized copy.
- S8: `versionName` 0.24.8 / `versionCode` 2408 and a `Changelog.kt` entry in the nine shipped locales.

## Tasks

- T1: DTOs and API client for `/api/v1/dates`, tests with MockEngine.
- T2: Pure model (validation, payloads, calendar occupancy, formatting, last edit) and tests.
- T3: Dates screen (Upcoming, month calendar, detail, form), navigation wiring, fuchsia accent and home widget card; tests.
- T4: Push composition and deep link launch mapping; tests.
- T5: Strings in nine locales, version/changelog and documentation; run unit tests, assembleDebug and lint.

## Log

L1: Implement T11 Android app for the Dates module on a fresh worktree from `origin/sprint/27-eventos-impl`, branch `sprint/27-t11-android`, draft PR against `sprint/27-eventos-impl`. Use current `dates` names; no T12/T13/T14 work; tests/docs in English.
