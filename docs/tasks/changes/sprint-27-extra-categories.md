# Dates extra: categories with colour and icon

Objective: expand the Dates event catalogue to 6 groups and 18 selectable categories (plus reserved `source`), expose generated colour/icon metadata in API and surfaces, migrate cleanly and keep panel, PWA, Android, MCP and docs in parity.
Branch: `sprint-27-extra-categories` from `origin/sprint/27-eventos-impl` · Delivery: draft PR against `sprint/27-eventos-impl` · Runner: pnpm workspace + Android Gradle unit tests.

## Specs

- S1: Closed event catalogue with 6 groups (`family`, `school`, `health`, `leisure_travel`, `home_life`, `other`) and 18 selectable categories: `birthday`, `anniversary`, `child`, `wedding`; `school`, `extracurricular`; `medical`, `vaccine`; `party`, `trip`, `sport`; `paperwork`, `bill`, `car`, `home`; `reminder`, `work`, `other`. `source` remains reserved for projections and is not accepted on create.
- S2: New migration 1.4.0 (`005-categories.sql`) updates the kind check constraint to the closed catalogue plus `source`; its `down` maps non-legacy categories to `reminder` and restores the 1.3.0 constraint. Existing values `birthday`, `anniversary`, `reminder` stay valid.
- S3: Generated catalogue metadata carries 9-language labels, semantic `--module-*` colour and icon per group/category; source gets `slate`/`link`. Event responses expose `category` (key, group, colour, icon, group colour/icon); `GET /api/v1/dates/categories` returns the localized catalogue. OpenAPI, docs/api, MCP docs stay in sync.
- S4: Recurrence/validation/mutations adapt: only `birthday`/`anniversary` are yearly all-day; create accepts all selectable categories; update accepts `kind` for local events, rejects it on `source` with `source_managed`, and keeps kind/recurrence coherent.
- S5: Panel and PWA show grouped category selectors on create and edit, coloured icon chips in calendar/upcoming/detail, a calendar legend and category filters where they exist. Android matches with catalogue loaded from the API, grouped selectors, chips, legend, filters where present, plus version bump and Changelog.
- S6: New labels and strings in the 9 locales; tests cover catalogue, migration/contract, API, panel, PWA, MCP, Android model, and all repo checks pass.

## Tasks

- [x] T1 Catalogue generator + generated catalogue + 9 locales.
- [x] T2 Migration 1.4.0 up/down, manifest, schema/service validation and update kind.
- [x] T3 API `category` field + categories endpoint, OpenAPI, docs.
- [x] T4 Panel calendar/upcoming/form/detail + CSS.
- [x] T5 PWA calendar/upcoming/form/detail.
- [x] T6 Android DTO/client/style/chips/legend/form/tests/version/changelog.
- [x] T7 Tests, checks, commits, draft PR.

## Log

- L1: Owner-approved extra requested by coordinator: Dates categories with colour and icon, 6 groups, catalogue expansion, 9 languages, panel/PWA/Android parity, docs and checks. The task text mentions 19 categories while listing 18 selectable ones plus reserved `source` = 19 kind values; implement the listed catalogue and reserve `source`.
- L2: Implemented 6 groups and the 18 listed categories (`birthday`, `anniversary`, `child`, `wedding`, `school`, `extracurricular`, `medical`, `vaccine`, `party`, `trip`, `sport`, `paperwork`, `bill`, `car`, `home`, `reminder`, `work`, `other`) plus reserved `source`, generated from `packages/dates/scripts/generate-catalogue.mjs`; labels in 9 locales; migration 1.4.0 with clean down mapping new kinds to `reminder`.
- L3: Evidence: `pnpm lint`, `pnpm tsc`, `pnpm --filter @027apps/dates test` (150), `pnpm --filter admin test` (2690), `pnpm --filter @027apps/core test` (1078), `pnpm --filter @027apps/i18n test` (26), finanzas/todo/owe-no tests, `i18n:check`, `check:openapi`, `check:ai-docs`, `mcp:catalogue:check`, `pnpm --filter admin build`, `ANDROID_HOME=... ./gradlew :app:testDebugUnitTest :app:assembleDebug`. `db-tests` cannot run here because `SUPABASE_DB_URL`/local Supabase is unavailable; updated to 1.4.0 expectations.
