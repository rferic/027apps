# Papers alerts end-to-end (item 247)

Objective: make Papers alerts work end to end and explain them where the user turns them on, from the Papers toggle through the Dates reminder job to the Android push. Branch: `fix/papers-alerts` · delivery: PR against `staging` · test runners: `pnpm test`, `cd apps/android && ./gradlew :app:testDebugUnitTest`.

## Specs

- S1: A document alert is an opt-in switch on a document with an expiry and an available Dates module: turning it on creates or updates an all-day event in Dates (`Renew: {category}`) with the future 60/30/7 day reminders; turning it off or removing the expiry removes the event. No separate reminder engine is added.
- S2: Dates' reminder job sends a due reminder even when the module-jobs dispatcher lands hours late: the late boundary is widened from 1 hour to 24 hours so the observed sparse GitHub tick (hours apart) does not discard most reminders; reminders more than 24 hours late are still skipped as `late`.
- S3: Staging has Papers 1.8.0 and Dates 1.6.0 active with no alert links and no paper source events; after the fix Dates 1.7.0 must be upgraded on staging through the super_admin module upgrade API (reported, not mutated here).
- S4: The alerts helper copy near the toggle in panel, PWA and Android explains that alerts create a reminder event in Dates with reminders 60, 30 and 7 days before expiry, in all nine locales; it is only rendered when Dates is available.
- S5: Android asks for notification permission when the user turns alerts on if it is still not granted, shows a warning with a path to Android settings when notifications are blocked, and Documents detail shows the alerts helper too; the notification channel is created before the first push.
- S6: Android bumps to 0.27.22 (`versionCode` 2722) with a nine-locale changelog entry; docs for Dates jobs, Papers alerts and CI module ticks are updated; tests cover the widened grace window and the UI copy.

## Surfaces (client parity)

- Panel (`/panel/papers`): helper copy near the alerts switch and create/edit toggle now explains the reminder event; switch availability unchanged.
- PWA (`/app/papers`): same helper copy through `PaperAlertsSwitch` and `PaperForm`; availability unchanged.
- Android (`apps/android`): detail switch shows the helper and a blocked-notifications warning/settings shortcut; turning alerts on requests notification permission if needed; channel created at app start; version 0.27.22 + 9-locale changelog.
- Backend/API/OpenAPI: no contract change; Dates package gains 1.7.0 migration for the reminder grace window.

## Tasks

- T1: Widen Dates `job_remind` late window to 24 hours with a new 1.7.0 migration and down migration; manifest, digests, tests and docs. Route: inline. Status: done.
- T2: Replace the misleading alerts helper copy with the reminder explanation in Papers panel/PWA locales, i18n catalog and Android strings; update tests. Route: inline. Status: done.
- T3: Android contextual notification permission, blocked-notification warning and visible helper in detail; channel created at app start. Route: inline. Status: done.
- T4: Android version/changelog, docs and staging verification notes. Route: inline. Status: done.

## Log

L1: User task (item 247): «Lo de las alertas no funcionan o no sé cómo van». Investigate the real end-to-end path (Papers toggle → Dates event/reminders → module jobs → push/Android), verify staging (Dates 1.6.0, Papers 1.8.0), fix concrete broken pieces with tests, improve in-app copy/help, keep nine locales, bump Android version/changelog, report staging steps.
L2: Staging read-only findings (2026-12-23): `dates` 1.6.0 and `papers` 1.8.0 are active; five Papers rows (three demo with expiry) all `alerts_enabled = false`; `paper_event_links` 0 rows; no `papers` source events; no `dates_event_link_ops`; no `dates.reminder` outbox rows; FCM is configured and the owner has an active push-enabled Android device. Dates `remind` job runs ok, but its `module_job_runs` show tick bursts 5–6 hours apart (e.g. 06:37, 00:49, 20:53, 15:20) because GitHub cron is sparse, while `job_remind` skipped every reminder more than 1 hour late: most reminders can never be sent.
L3: Other findings: Android detail rendered the switch/status but no helper; helper text "Create an event for this expiry" did not explain reminders; Android requests POST_NOTIFICATIONS at launch but never asks contextually when turning alerts on and shows no blocked warning; notification channel was created only when a push arrives.
L4: T1 implemented: Dates 1.7.0 migration `sql/008-remind-grace.sql` replaces `job_remind` with `interval '24 hours'` for the late check and claim lower bound (skipped >24h stays `late`); `008-remind-grace.down.sql` restores the 1.3.0 body (interval '1 hour'); manifest version, digests, manifest tests and db-tests updated (new regression: a 6-hour-late reminder is delivered; a 25-hour-late one is skipped). Docs updated: dates README/api/events and `docs/flows/cicd.md`.
L5: T2/T3 implemented: new helper key `Alerts create an event in Dates with reminders 60, 30 and 7 days before expiry` in 9 locales (papers locales, i18n catalog/locales, Android Strings) rendered on panel/PWA switches and forms and Android detail; Android asks POST_NOTIFICATIONS when turning alerts on if not granted, shows the blocked-notification warning + Android settings shortcut when alerts are on, and `PushMessagingService.ensureChannel` runs at app start. Tests updated: panel/PWA copy assertions, Android screen assertion, new AppStringsTest check for the 60/30/7 copy in 9 locales.
L6: T4: Android 0.27.22 (versionCode 2722) + 9-locale Changelog entry; task doc updated. Security review: no new routes, queries, authz or secrets; the Dates SQL function keeps the same parameter-free body with a literal window; Android adds only a runtime permission request and settings intent using the existing package; i18n copy has no personal data.
L7: Staging state at investigation end: Dates 1.6.0 active, Papers 1.8.0 active, no alert links or paper source events (the toggle was never used there). Staging action after merge: deploy staging, then upgrade Dates module to 1.7.0 from `/panel/modules` or `POST /api/v1/modules/dates/upgrade` as super_admin; verify registry version 1.7.0 and function text contains `interval '24 hours'`; no Papers module upgrade or DB core migration is needed. Android users need the 0.27.22 APK and notifications allowed in Android settings + Ajustes → Notificaciones master on (push already registered for the owner's device).
L8: Evidence: `pnpm tsc` all projects OK; `pnpm lint` 0 errors (21 pre-existing warnings); `pnpm i18n:check` OK (2583 strings, 9 locales); `pnpm --filter @027apps/dates test` 221 passed; `pnpm --filter @027apps/papers test` 80 passed; `pnpm --filter @027apps/i18n test` 26 passed; `pnpm --filter admin test` 3512 passed; `pnpm --filter admin build` OK; `pnpm check:openapi` and `check:ai-docs` OK; db-tests related suites (`dates-jobs`, `dates`, `dates-google`, `papers-event-links`, `papers`) 39 passed against local stack; Android `:app:testDebugUnitTest` 1075 tests 0 failures and `:app:assembleDebug` OK. Root `pnpm test` stops on two pre-existing unrelated `packages/finances` assertions (`internal.transfer` nature) in untouched files; affected packages and CI-selected suites are green.
