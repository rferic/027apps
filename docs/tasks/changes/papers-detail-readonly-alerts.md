# Papers detail read-only alerts and reminder copy (item 253)

Objective: make alerts and reminders read-only on the document detail and editable only in the create/edit form across Android, PWA and panel, and clarify in nine locales that an alert is the on/off switch for the expiry notice while each configured day is a reminder sent by Dates. Branch: `papers-detail-readonly-alerts` · delivery: PR against `staging` · test runners: `cd apps/android && ./gradlew :app:testDebugUnitTest`, `pnpm --filter admin test`, `pnpm i18n:check`.

## Specs

- S1: Android detail shows read-only alerts summary: on/off state label (`paperAlertsOn`/`paperAlertsOff`), helper explaining alerts vs reminders, configured days as read-only chips under "Recordatorios" when alerts are on, informational link status (including dismissed hint) and the notifications-blocked warning/settings shortcut; no switch, add/remove days, save or regenerate controls. Alerts off shows the disabled state with no reminders.
- S2: Android create/edit form keeps the alerts switch and `PaperAlertDaysField`; saving uses `paperCreateBody`/`paperUpdateBody` (PATCH `alerts_enabled` and `alert_days`), turning alerts on asks for notification permission, and saving with alerts on regenerates/links a dismissed event. Detail-only `setAlerts`/`saveAlertDays`/draft state removed.
- S3: PWA and panel detail show a read-only alerts summary (state, helper, reminder day chips, link status, dismissed hint) with no switch/days editor; create/edit forms keep editing the alerts switch and reminder days. PWA and panel detail-only alert actions removed.
- S4: Nine-locale copy explains alerts vs reminders and adds the read-only summary strings in Android `Strings.kt`, panel `packages/papers/locales`, admin `packages/i18n` catalog/locales, with no missing keys or placeholders.
- S5: Tests: Android Robolectric/UI detail read-only summary with no editor, edit form editing alerts/days and PATCH payload, turning alerts on with PATCH `alerts_enabled: true` linking the event, dismissed edit regeneration, model/string tests; PWA/panel detail/actions tests updated. Android version 0.27.27 (2727) + 9-locale Changelog; docs updated.

## Tasks

- T1: Android model/summary composable/screen detail and form, strings 9 locales, version/changelog, tests. Route: inline. Status: done.
- T2: PWA/panel detail read-only summaries, remove dead detail alert actions/switch, copy and i18n 9 locales, tests. Route: inline. Status: done.
- T3: Docs (package README, sprint-28 README, odd task) and verification. Route: inline. Status: done.

## Log

L1: Task brief item 253: owner feedback asks why alerts/reminders can be edited from the detail; make detail read-only and edit only from the edit screen, clarify alert vs reminder in nine locales.
L2: Decision: dismissed regenerate button is removed from the detail; saving the edit form with alerts on regenerates/re-links a dismissed event because PATCH sends `alerts_enabled: true` and the service's dismissed branch removes and recreates the link. Detail keeps only informational status and hint.
L3: Evidence: `ANDROID_HOME=/Users/ericrf/Library/Android/sdk ./gradlew :app:testDebugUnitTest --offline` → BUILD SUCCESSFUL, 1115 tests, 0 failures/errors/skipped; `pnpm --filter @027apps/papers test` 87 passed; `pnpm --filter admin tsc` OK; `pnpm --filter admin build` OK; `pnpm i18n:check` OK (2594 strings, 9 locales); `pnpm --filter admin lint` 0 errors; targeted admin Papers suites 136 passed; full `pnpm --filter admin test` 3517 passed with one flaky `live-stream.test.ts` timing failure that passed on immediate rerun (9/9). No backend/DB/API changes.
