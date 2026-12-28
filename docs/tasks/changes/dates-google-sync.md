# Dates — bidirectional Google Calendar sync (owner decision 232)

Objective: each user connects their own Google account, picks a writable calendar and syncs Dates events both ways from the existing 5-minute module-jobs tick or "Sync now". Backend/sync engine, DB migrations, OAuth, Core settings, PWA `/app/dates/google` UI and docs; no Android files (follow-up item) and no Papers changes.

Branch: `dates-google-sync` · PR base: `staging` · checks: `pnpm lint`, `pnpm tsc`, admin/core/dates/i18n tests, `pnpm i18n:check`, `pnpm check:openapi`, `pnpm check:ai-docs`, `pnpm --filter admin build`, db-tests in CI.

## Specs

- S1: Google OAuth client id/secret in Core settings catalog (`integrations.google_client_id` non-secret + `integrations.google_client_secret` secret, super-admin only, encrypted with the settings key); exact redirect URI `<instance origin>/api/v1/dates/google/callback` shown in settings/docs/PWA.
- S2: OAuth 2.0 per user with single-use 10-minute state bound to the user, minimal scopes (`openid email`, `calendar.events`, `calendar.calendarlist.readonly`), `access_type=offline&prompt=consent`; tokens stored encrypted with a per-user slot and never returned.
- S3: Calendar selection among writable calendars (default `primary`); changing calendar resets links, archives imported Google events and clears the sync token.
- S4: Bidirectional sync with 1:1 links + tombstones, echo suppression, last-write-wins conflicts, deletions both ways, source projections authoritative, no attendees/invitations, reminders mapping, yearly all-day `RRULE:FREQ=YEARLY`, import window past 1y..next 2y, unsupported recurrences skipped; `google` reserved kind.
- S5: Execution from existing module-jobs tick (per-connection claim, bounded 5 connections/tick, 100 writes/connection) and "Sync now"; `needs_reauth` on rejected refresh; errors recorded without crashing tick.
- S6: PWA `/app/dates/google` with connect/disconnect/reconnect, calendar selector, status, last sync/error, sync now; translated in 9 locales; link from `/app/dates`; mobile-friendly CSS; API endpoints under `/api/v1/dates/google/*` documented in OpenAPI.
- S7: Docs (README, api, events, settings, cicd), migration 1.5.0 + Core migration 0054, manifest version 1.5.0, unit/db/PWA tests.
- S8: No `apps/android` changes, no Papers changes, no production changes, no secrets.

## Tasks

- T1: Core integration settings (catalog, migration 0054, setting text/i18n, tests). Route: inline. Status: done.
- T2: Dates 1.5.0 migration (sync tables/RLS, `google` kind/yearly), catalogue, manifest/digests, domain/service/panel support. Route: inline. Status: done.
- T3: Google package (types, mapping, client, OAuth, tokens, connection, Postgres store, sync engine) + unit tests. Route: inline. Status: done.
- T4: Admin API routes, callback, maintenance tick integration, PWA loader/actions/page/CSS + tests. Route: inline. Status: done.
- T5: db-tests (RLS, up/down, kind constraints), docs, OpenAPI, i18n, full checks. Route: inline. Status: done.

## Log

L1 (verbatim task): worker task for rferic/027apps worktree base origin/staging: add bidirectional Google Calendar sync for Dates (owner decision 232) — backend/sync engine, DB migration, OAuth, settings and PWA /app/dates UI; Android UI is a separate item; deliver PR against staging with docs, tests and exact manual Google Cloud steps.
L2: Client parity: Panel — kind badge/locked kind for imported `google` events and editable time/reminders; origin module settings edited from panel Settings (Integrations). PWA — new `/app/dates/google` screen, link from `/app/dates`, locked google kind in edit form. Android — no changes (explicitly out of scope; API/OpenAPI contract is ready for a follow-up Android UI item). i18n: 9 locales updated in Core catalog/locales + Dates module catalogue label. OpenAPI updated.
L3: Sync choices: `dates_google_connections` (safe metadata, RLS own-row read) + `dates_google_credentials` (tokens encrypted, RLS no policy) + `dates_google_oauth_states` + `dates_google_links` (tombstone); calendar change archives imported google events and clears links; disconnect revokes best-effort, deletes connection/credentials and keeps events/links; import window past 1 year to next 2 years; yearly all-day recurrence supported, other RRULEs skipped; sync max 5 connections per tick, 100 writes per connection, 10 pages scan cap with token drop.
L4: Evidence: dates tests 192 passed (15 files); core tests 1134 passed; i18n tests 26; admin tests 3478 passed; `pnpm tsc`, `pnpm lint` (0 errors), `pnpm i18n:check`, `pnpm check:openapi`, `pnpm check:ai-docs`, `pnpm --filter admin build` green. db-tests require local Supabase (`SUPABASE_DB_URL`) and run in CI.
