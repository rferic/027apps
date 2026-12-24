# UX batch 3 — deeper calendar redesign (Android agenda + month context)

Objective: finish the deep-redesign calendar items of UX audit v2: a readable
Android mobile calendar (compact month cells with dots plus a day agenda, wide
layout keeps the titled grid), full accessibility semantics, preserved month and
selected-day context when returning from an event, faster cancellable month
changes, and month context preservation on PWA Dates (tabs, event detail/edit
and Today).
Branch: `fix/ux-batch3-calendar` · delivery: PR against `staging` · test runners:
`pnpm lint && pnpm tsc && pnpm i18n:check && pnpm --filter admin test`,
`pnpm --filter admin build`, `./gradlew :app:testDebugUnitTest :app:assembleDebug`.

## Specs

- S1 (A2/A1 parity): Android phone (< 600 dp) replaces the cramped month grid as
  the primary view with a compact month grid (day number + event dots, 44 dp
  targets, no 9 sp text) and a selected-day agenda below with readable event
  cards. Wide screens keep the month grid with event titles; both layouts keep
  previous/next month arrows with existing strings, a Today action, full-date
  cell semantics with event count and selection state, legend, loading, empty,
  error + Retry and refresh after create/edit/delete.
- S2 (N4 Android): opening an event from the calendar and returning keeps the
  month and selected day; changing months updates the label immediately, cancels
  in-flight month loads and never shows stale month content or lets a stale
  response overwrite the new month.
- S3 (N4 PWA): Dates tabs keep the month; an event opened from Upcoming or
  Calendar carries its list context through detail, edit, create, save, delete
  and leave; the detail/list back links return to the same tab and month; the
  calendar exposes a 44 px Today link and announces the month label; month
  arrows stay 44 px and responsive.
- S4: no event data, sync/Google Calendar logic or new product features change;
  reuses existing strings, new Android strings added in all 9 locales.
- S5: docs/design calendar layout and rationale; Android 0.27.38 (2738) with a
  9-locale changelog; focused tests plus full web/admin and Android suites.

## Tasks

- T1: PWA month context helper, tabs, calendar Today/aria-live, event list and
  detail/edit/new/actions context, tests. Route: inline. Done.
- T2: Android model helpers (long date, day description, default day), calendar
  pane redesign, month request cancellation and Today, tests. Route: inline.
  Done.
- T3: Android strings in 9 locales, version/changelog, docs and verification.
  Route: inline. Done.

## Log

L1: Brief from coordinator: UX audit v2 batch 3 deep calendar redesign (Android
agenda + month context Android/PWA), one PR to staging, tests/docs/changelog,
Android 0.27.38, no production/main changes.

L2: Web implemented: `dates-context.ts` (strict month validation, tab/event/list
helpers, hidden `return_tab`/`return_month` fields), Dates tabs preserve month,
calendar adds Today 44 px + aria-live month label, event links/list keep context,
detail/edit/new carry it through back, cancel and server actions (create, update,
delete, leave); CSS/test coverage added.
L3: Android implemented: compact month cells (number + category dots, 44 x 48 dp
minimum, full-date + event-count contentDescription, selected state) and
selected-day agenda on `< 600 dp`; wide screens keep the titled grid; month
header gains Today; month loads use cancellation + request id so stale responses
never overwrite; selected day defaults to today in the current month; 4 new
strings in 9 locales; version 0.27.38 (2738) + 9-locale changelog.
L4: Tests added: `DatesScreenCalendarTest` (360 dp, 5 tests incl. stale-response
race and edit refresh), `DatesScreenCalendarWideTest`, model tests, PWA context
and page/action/detail tests.
L5: Verification: `pnpm lint` (0 errors, 21 pre-existing warnings), `pnpm tsc`,
`pnpm i18n:check` (2637 strings, 9 locales), `pnpm --filter admin test` (472
files / 3605 tests), `pnpm --filter admin build`; Android full
`./gradlew :app:testDebugUnitTest` (1212 tests; one transient timeout in
unrelated `DatesGoogleScreenTest` then passed alone and full suite green on
rerun) and `:app:assembleDebug`; focused 360 dp calendar test rerun green.

L6: CI failure on PR #599 was a clock/timezone mismatch, not flaky waits: CI ran
at 23:29 UTC on 24 Dec while Europe/Madrid (the profile zone used by DatesScreen)
was already 25 Dec; tests used `LocalDate.now()` in the JVM default UTC zone and
missed the selected day, agenda title and `dates-day-*` cell. Added optional
`today: LocalDate? = null` to `DatesScreen` (production still uses the profile
zone) and fixed today to 2026-12-25 in `DatesScreenCalendarTest`,
`DatesScreenCalendarWideTest` and the UxBatch calendar test; widened waits to 15 s,
waited for loaded content/refresh request instead of idling and re-ran focused
and full Android suites under `TZ=UTC`.
