# Papers alert days (item 250)

Objective: make Papers alerts configurable per document (which reminder days and how many days before expiry) across module, Dates bridge, API, panel/PWA, Android and docs. Branch: `papers-alert-config` · delivery: PR against `staging` · test runners: `pnpm test`, `cd apps/android && ./gradlew :app:testDebugUnitTest`.

## Specs

- S1: A document stores `alert_days` (integer list, default `[60, 30, 7]`) representing days before `expires_on`; rules: non-empty, 1..10 unique integers 1..365, normalized sorted descending; invalid lists return `validation_failed`. Migration 1.9.0 adds the column and DB check and backfills existing rows to 60/30/7 with a reversible down.
- S2: When alerts are enabled or `alert_days` changes, the linked Dates event reminders update to exactly those future offsets, removing stale scheduled ones; disabling or removing expiry keeps the existing `remove` behavior; Dates' `job_remind` still delivers `dates.reminder` pushes with the 24h grace. No parallel push engine.
- S3: API GET/list/detail/create/update include `alert_days`; create/update accept it; OpenAPI updated.
- S4: Panel and PWA create/edit/detail let the user configure alerts with a toggle and, when on, the list of days with quick presets, custom 1..365 add and remove, helper saying reminders are sent by Dates; 9 locales.
- S5: Android form and detail show the configured days when alerts are on, allow presets/custom add/remove and saving; all new strings in 9 locales; version bump + 9-locale changelog; model/UI tests.
- S6: Tests cover migration/default, validation/normalization, create/update/alert reconciliation with offsets, admin panel/PWA UI and payloads, Android model/UI; docs updated (papers docs, sprint-28 docs, Dates bridge). Existing tests stay green.

## Surfaces (client parity)

- Panel (`/panel/papers`): create/edit form and detail alerts form include the shared alert-days editor (presets, custom day, remove), with updated helper copy in 9 locales; actions send/parse `alert_days`.
- PWA (`/app/papers`): `PaperForm` and `PaperAlertsSwitch` use the same shared editor; detail passes stored `alert_days`; form actions parse and send it; 9 locales.
- Android: `DocumentDto`/create/update bodies carry `alert_days`; form and detail alerts section use `PaperAlertDaysField`; detail saves via PATCH; 9 locales; version 0.27.25 + changelog.
- Backend/API/OpenAPI: Papers 1.9.0 migration, service validation/sync, OpenAPI schemas/docs; Core event-links update applies reminders; Dates adapter update replaces `reminder_spec` and re-arms; no Dates migration/version bump.

## Tasks

- T1: Papers migration 1.9.0, manifest/digests/tests, alert-days helper, service create/update/doc projection and event-bridge reminders. Route: inline. Status: done.
- T2: Core `EventLinkPort.update` + Dates adapter apply validated reminder spec and re-arm (cancel stale with `spec_changed`); tests. Route: inline. Status: done.
- T3: API schemas/OpenAPI, PWA/panel shared `AlertDaysField`, actions, detail/form wiring, i18n 9 locales, tests. Route: inline. Status: done.
- T4: Android DTO/model/UI/detail save, Strings in 9 locales, version 0.27.25 + changelog, tests. Route: inline. Status: done.
- T5: Docs (papers README/api/mcp, dates README/events, sprint-28 README, odd task) and verification. Route: inline. Status: done.

## Log

L1: User task (item 250): alerts configurable — which reminders and how many days before — per document across Papers, Dates bridge, admin panel/PWA, Android and docs; sensible defaults preserve current 60/30/7 behavior; PR against staging.
L2: Design decisions: `alert_days int[] not null default array[60,30,7]` with immutable `paper_alert_days_valid` check; max 10 offsets (matches Dates `MAX_REMINDERS_LIMIT`; Dates `max_reminders` setting still caps per event). Core `EventLinkPort.update` now validates and applies reminders too (title remains owned by create); Dates adapter replaces `reminder_spec` and `armReminders` cancels stale scheduled offsets (`spec_changed`). Lazy Papers reconciliation compares reminder offsets as well as date. No parallel notification path; Dates `job_remind` unchanged.
L3: Evidence: `pnpm --filter @027apps/papers test` 88 passed; `pnpm --filter @027apps/core test` 1134 passed; `pnpm --filter @027apps/dates test` 221 passed; `pnpm --filter admin test` 3518 passed; `pnpm --filter admin tsc` OK; `pnpm i18n:check` OK; `pnpm check:openapi` OK; admin build OK; targeted db-tests papers/dates suites passed against local Supabase; Android `:app:testDebugUnitTest` passed (full suite run recorded in PR). Staging module upgrade after merge: upgrade Papers to 1.9.0; Dates unchanged (1.7.0).
