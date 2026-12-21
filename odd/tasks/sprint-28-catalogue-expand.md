# Sprint 28 extra — Papers expanded category catalogue

Objective: expand the closed Papers category catalogue from 5 groups × 17
categories to 10 groups × 38 categories approved by the owner, with semantic
colours and icons in nine locales, a new module migration with a clean and
documented `down`, updated surfaces/tests/docs and a draft PR against
`sprint/28-documentos-impl`.

Branch: `sprint/28-extra-catalogue-expand` · delivery: draft PR to
`sprint/28-documentos-impl` · test runner: `pnpm lint && pnpm tsc && pnpm test`
(plus `pnpm --filter admin build`, `ANDROID_HOME=$HOME/Library/Android/sdk ./gradlew :app:testDebugUnitTest :app:assembleDebug`)

## Specs

- S1: Closed catalogue expanded to 10 groups and 38 categories: Personal and
  identity, Family and children, Health, Work, Home, Vehicle, Education,
  Travel, Pets, Other. `other.other` remains the only fallback. Existing keys,
  labels, colours and icons are kept where they are equivalent; the five
  moved categories are migrated coherently (`personal.health_card` →
  `health.health_card`, `personal.vaccination_certificate` →
  `health.vaccination_certificate`, `health_travel.medical_insurance` →
  `health.medical_insurance`, `health_travel.visa` → `travel.visa`,
  `health_travel.travel_insurance` → `travel.travel_insurance`).
- S2: Module migration `1.5.0` (`sql/006-catalogue-expand.sql`) updates
  `paper_categories` in place, remaps documents whose category key moved and
  keeps `seed_demo` working with `travel.travel_insurance`. Its
  `006-catalogue-expand.down.sql` restores the 1.4.0 catalogue (5 × 17):
  renamed keys map back, documents on brand-new categories fall back to
  `other.other` so the `on delete restrict` FK never blocks the rollback, and
  `seed_demo` is restored. Manifest version/digests and tests are updated;
  the rollback behaviour with documents in new categories is documented and
  covered by tests.
- S3: Every group and category has a semantic colour from the existing
  `--module-*` token family and an icon from the existing closed icon set,
  generated in the static catalogue and mirrored by panel/PWA and Android.
  Labels stay visible; colour is never the only cue.
- S4: Labels ship in the nine locales (en, es, ca, it, fr, de, pt, gl, eu).
  Panel, PWA and Android stay data-driven and show the new groups/categories
  in filters, create/edit selectors, detail, summaries and widgets; tests and
  any docs/landing/i18n copy that assumed 5 × 17 are updated.
- S5: API/OpenAPI/docs mention the new counts where they expose the catalogue;
  `check:openapi`, `check:ai-docs`, `mcp:catalogue:check`, `i18n:check`, lint,
  tsc, admin build, papers/admin/core/i18n tests and Android
  `testDebugUnitTest`/`assembleDebug` pass (or environment limits are
  documented). Android `versionName`/`versionCode` and `Changelog.kt` are
  updated in all nine shipped locales. Dates, folder view (item 213),
  staging, other worktrees and `docs/mockups/` are untouched; code, tests and
  docs are in English; conventional commits in English.

## Tasks

- T1: Feature document and implementation plan. Route: inline, no subagents.
  Status: done.
- T2: Catalogue source (spec §4.8 + generator), generated TS/locales, styles
  and catalogue tests. Status: done (`docs/tasks/sprint-28-documentos/spec.md`,
  `scripts/generate-catalogue.mjs`, `catalogue.generated.ts`, `locales/*`).
- T3: Migration `1.5.0` up/down with digest, manifest bump, manifest/db tests
  and feature-doc documentation of the down policy. Status: done
  (`sql/006-catalogue-expand.sql`, `sql/006-catalogue-expand.down.sql`,
  `manifest.json`, `catalogue.test.ts`, `manifest.test.ts`, db-tests).
- T4: Panel/PWA/Android counts and tests; Android version and changelog.
  Status: done (admin surface tests, `PaperCategoryStyleTest.kt`,
  `PapersModelTest.kt`, Android 0.24.15 + `Changelog.kt`).
- T5: API/OpenAPI/docs/landing/i18n copy, full checks, commits, push and
  draft PR. Status: done (commits `bd8c0512`, `362e3f4c`; draft PR created
  after pushing).

## Log

L1: Owner request in repo 027apps: implement the approved Papers catalogue expansion (10 groups, ~38 categories) on a new worktree from `origin/sprint/28-documentos-impl`, branch `sprint/28-extra-catalogue-expand`, draft PR against `sprint/28-documentos-impl`; new module migration with clean, documented `down` that does not fail with documents in new categories; colour/icon for new items following PR #542 conventions; update counts, API/OpenAPI/docs/landing, tests; Android version/changelog; no Dates/folder view/staging/other worktrees/mockups; report SHA, PR URL, final count, new key→colour/icon table, commands and pending items.

L2: Final catalogue: 10 groups × 38 categories. Styles reuse the closed
`--module-*` tokens and the existing 20-icon set (no new icon path or CSS token
needed) so panel, PWA and Android stay in sync. New/moved mappings:
personal.birth_certificate=violet/scroll,
personal.marriage_certificate=rose/file-badge,
personal.criminal_record=slate/shield, family.family_book=rose/home,
family.custody=teal/shield, family.minor_travel_permit=sky/stamp,
family.school_scholarship=amber/file-badge,
health.health_card=emerald/heart-pulse,
health.vaccination_certificate=cyan/syringe,
health.medical_insurance=rose/stethoscope,
health.medical_report=emerald/clipboard-check,
work.employment_contract=slate/file-pen, work.payslip=emerald/file-badge,
work.work_history=sky/clipboard-check, work.employer_certificate=indigo/file-badge,
work.severance=rose/file-pen, work.tax_return=violet/file,
home.mortgage=indigo/key, education.degree=violet/scroll,
education.academic_certificate=sky/file-badge,
education.enrollment=teal/clipboard-check, travel.visa=indigo/stamp,
travel.travel_insurance=sky/plane, travel.booking=amber/clipboard-check,
pets.vet_record=teal/heart-pulse, pets.insurance=rose/shield. New groups:
family=rose/user, health=emerald/heart-pulse, work=slate/clipboard-check,
education=violet/scroll, travel=cyan/plane, pets=teal/heart-pulse; kept
personal=sky/user, home=amber/home, vehicle=indigo/car, other=graphite/folder.

L3: Migration strategy: 001-init.sql (historical 5×17 seed) and 005-demo.sql
are untouched. 006-catalogue-expand.sql inserts missing final rows, remaps
documents for the five moved keys (personal.health_card→health.health_card,
personal.vaccination_certificate→health.vaccination_certificate,
health_travel.medical_insurance→health.medical_insurance,
health_travel.visa→travel.visa,
health_travel.travel_insurance→travel.travel_insurance), deletes the old keys,
aligns labels/group/sort/fallback and replaces `seed_demo` so fresh installs
use `travel.travel_insurance`. Down re-creates the five 1.4.0 keys, maps the
five moved keys back, reassigns documents on the 21 brand-new categories to
`other.other` before deleting extra rows (so `on delete restrict` never blocks
the rollback), restores sort orders and the 1.4.0 `seed_demo`. Manifest bumped
to 1.5.0 with SHA-256 digests of both SQL files.

L4: Verification evidence:
- `pnpm lint`: 0 errors, 19 pre-existing warnings.
- `pnpm tsc`: all 10 workspace projects passed (including admin and db-tests).
- `pnpm --filter @027apps/papers test`: 9 files / 70 tests passed.
- `pnpm --filter @027apps/core test`: 70 files / 1073 tests passed.
- `pnpm --filter admin test`: 350 files / 2713 tests passed.
- `pnpm --filter @027apps/i18n test`: 4 files / 26 tests passed.
- `pnpm check:openapi`, `pnpm check:ai-docs`, `pnpm mcp:catalogue:check`,
  `pnpm i18n:check`: passed.
- `pnpm --filter admin build`: passed (140 pages).
- `ANDROID_HOME=$HOME/Library/Android/sdk ./gradlew :app:testDebugUnitTest
  :app:assembleDebug`: BUILD SUCCESSFUL, 512 tests, 0 failures/errors/skips.
- Database tests against the running local Supabase
  (`SUPABASE_DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres`):
  `papers.test.ts` 4/4, `papers-retention.test.ts`,
  `papers-widgets.test.ts`, `papers-renewals.test.ts`,
  `papers-event-links.test.ts` and the shipped-Papers demo test passed
  (including the new 1.5.0 up/down test with documents in new categories).
  A bare `pnpm test` fails only in `db-tests` because `SUPABASE_DB_URL` is not
  exported in the shell; the restored sandbox DB also has pre-existing demo
  users, so the two unrelated demo assertions in `demo/service.test.ts` fail
  when the whole file runs without a reset.

L5: Scope: no changes to Dates, folder view (item 213), staging, other
worktrees or `docs/mockups/`. Docs/landing/spec counts updated to 10 groups ×
38 categories; the i18n landing string was renamed and translated in the
eight locale files plus `catalog.en.json`. Pending after delivery: coordinator
review, QA and security audit.
