# Sprint 28 extra — Papers category colours and icons

Objective: give every category in the closed Papers catalogue (5 groups × 17
categories) a semantic colour and icon, expose them through the catalogue and
document contract and paint them consistently in the panel, the PWA and the
Android app with accessible labels. Draft PR against
`sprint/28-documentos-impl`.

Branch: `sprint/28-extra-category-style` · delivery: draft PR to
`sprint/28-documentos-impl` · test runner: `pnpm lint && pnpm tsc && pnpm test`
(plus `pnpm --filter admin build`, `ANDROID_HOME=$HOME/Library/Android/sdk ./gradlew :app:testDebugUnitTest :app:assembleDebug`)

## Specs

- S1: Every one of the 17 categories and 5 groups has a semantic colour name
  from the existing `--module-*` token family (teal, emerald, indigo, violet,
  amber, rose, sky, slate, graphite, cyan) and an icon name from a minimal
  coherent icon set. Colours stay valid in light and dark themes, and every
  surface always paints the visible category label with the icon/colour as a
  secondary cue (never colour alone).
- S2: The mapping is static package metadata in the generated catalogue (the
  same source as labels) and is exposed by `localizedCatalogue`, the
  `GET /api/v1/papers/categories` response and document projections (list and
  detail) as `color`/`icon` on groups/categories and
  `category_color`/`category_icon`/`group_color`/`group_icon` on documents.
  Additive only: no existing field, label, SQL seed or migration changes and
  old clients keep working. OpenAPI, `docs/api.md`, `docs/mcp.md` and the
  catalogue tests are updated.
- S3: Panel (`/panel/papers`), PWA (`/app/papers`) and Android paint the same
  colour/icon for a category/group in category and group filter chips, list
  rows, due-soon/summary blocks, detail facts, create/edit category selectors
  and anywhere the category is already shown. Panel and PWA share the same
  React chip/icon components from the Papers package.
- S4: Accessible contrast: text remains on semantic foreground tokens; coloured
  icon backgrounds stay subtle; icons are decorative with the label always
  present. No new user-facing strings are added (labels already exist in nine
  locales); if any are added they ship in the nine locales.
- S5: Tests cover the catalogue mapping and API fields (TS), shared rendering
  and panel/PWA components, Android model/DTO/theme helpers and UI smoke;
  `pnpm lint`, `pnpm tsc`, `pnpm test`, admin build, Android
  `testDebugUnitTest` and `assembleDebug` pass (or environment limits are
  documented). Android `versionName`/`versionCode` and `Changelog.kt` are bumped
  in all nine shipped locales. Folder view (item 213), Dates categories (item
  215), staging, other worktrees and `docs/mockups/` are untouched; code,
  tests and docs are in English; conventional commits in English.

## Tasks

- T1: Project doc and route decision (inline, no subagents). Status: done.
- T2: Catalogue style map in generator and generated catalogue; catalogue tests. Status: done (`scripts/generate-catalogue.mjs`, `catalogue.generated.ts`, `catalogue.ts`, `catalogue.test.ts`).
- T3: Views + OpenAPI + docs (api/mcp/README) and route/view tests. Status: done (`views.ts`, `views.test.ts`, `openapi/papers.ts`, `docs/api/openapi.json`, `routes.test.ts`, docs).
- T4: Shared panel/PWA category style components and catalogue option helpers. Status: done (`packages/papers/admin/components/category-style.tsx`, `globals.css`, `document-expiry.ts`, `lib/app/papers.ts`).
- T5: Panel surfaces (filters/chips, list, due-soon, overview, detail, create/edit selector). Status: done (`packages/papers/admin/papers/page.tsx`, `overview/page.tsx`, `apps/admin/src/components/papers/*`).
- T6: PWA surfaces (`/app/papers` filters, list, due-soon, detail, create/edit selector). Status: done (`apps/admin/src/components/app/papers/*`, `apps/admin/src/app/app/(tabs)/papers/**`).
- T7: Android DTOs/model/style components and screens (filters, list, due-soon, detail, form). Status: done (`DocumentDtos.kt`, `DocumentExpiry.kt`, `PapersModel.kt`, `PapersScreen.kt`, `ui/papers/PaperCategoryStyle.kt`, `ui/theme/ModuleSlots.kt`).
- T8: Android strings/version/changelog decision, docs, full checks, commits, push, draft PR. Status: done (commits 02020e21, 2a8e8625, 3e60b502; draft PR https://github.com/rferic/027apps/pull/542).

## Log

L1: Owner request in repo 027apps: implement category colour and icon for Papers documents across panel, PWA and Android with coherent visual identity and accessibility; mapping in contract/data (catalogue/API additive, update OpenAPI/docs/tests); show in chips/category and group filters, list, detail, create/edit selectors and wherever the category is shown; nine-locale strings only if new labels; no folder view (213), no Dates categories (215), no staging/other worktrees/mockups; conventional English commits; report commit SHA, PR URL, final table, commands and pending items.

L2: Route: small/well-understood change but large enough to keep an ODD feature document; all implementation inline, no subagents. Branch renamed from the worktree's initial `sprint-28-extra-category-style` to the requested `sprint/28-extra-category-style` before any commit; base `origin/sprint/28-documentos-impl` at b381ca14.

L3: Data design: static generated catalogue metadata is the source of labels today; add `color`/`icon` to generated groups/categories and localized catalogue instead of a SQL migration (labels are already code-driven; table seed is untouched). API catalogue entries get `color`/`icon`; document projections get `category_color`, `category_icon`, `group_color`, `group_icon`; additive fields only. OpenAPI schema mirrors them.

L4: Color/icon map: categories personal.dni=sky/id-card, personal.passport=indigo/passport, personal.driving_licence=teal/car, personal.health_card=emerald/heart-pulse, personal.vaccination_certificate=cyan/syringe; vehicle.inspection=amber/clipboard-check, vehicle.insurance=rose/shield, vehicle.registration=slate/file-badge, vehicle.bill_of_sale=violet/file-pen; home.insurance=amber/umbrella, home.lease=teal/key, home.deed=violet/scroll, home.energy_certificate=emerald/zap; health_travel.travel_insurance=sky/plane, health_travel.visa=indigo/stamp, health_travel.medical_insurance=rose/stethoscope; other.other=graphite/file. Groups: personal=sky/user, vehicle=indigo/car, home=amber/home, health_travel=emerald/heart-pulse, other=graphite/folder. All module tokens pass ≥4.25:1 icon/text contrast on their 12% tinted surfaces in both themes (labels remain foreground tokens).

L5: `generate-catalogue.mjs` now validates the closed colour/icon sets; running it rewrote the later-extended locale files, which were restored with `git checkout -- packages/papers/locales` (no new labels; no locale change is part of this work). Generated catalogue diff only adds `color`/`icon` and the colour/icon constant arrays.

L6: Web UI: shared `CategoryGlyph`, `CategoryChip`, `CatalogueFilterChips` and `CategoryChoices` live in `packages/papers/admin/components/category-style.tsx` (exported from `@027apps/papers`), with tokens in `globals.css` (`--module-*`, tinted chip, radio focus/checked ring). Panel and PWA filter forms keep hidden category/group inputs so other filter fields preserve the chip selection; chip links preserve the remaining filters. No raw colours or new strings; icons are `aria-hidden` and labels always visible. Category create/edit selectors are radio chip groups (native `<input type="radio" name="category_key" required>`), accessible without JS.

L7: Android: `DocumentCategoryDto`/`DocumentGroupDto`/`DocumentDto` parse the additive fields with defaults; `PaperCategoryStyle.kt` holds the same 20 icon paths (Compose `ImageVector` built from path strings) and chips; `ModuleSlots.kt` mirrors all ten `--module-*` light/dark pairs; filter buttons/menus, list rows, due-soon, detail facts and create/edit selector paint the same styles. Existing clients/tests without styles fall back to slate/file and the loaded catalogue lookup. `Strings.kt` unchanged because no new labels exist; versionCode 2414 / versionName 0.24.14 and Changelog 0.24.14 in all nine shipped locales.

L8: Tests/commands: `pnpm lint` (0 errors, 19 pre-existing warnings), `pnpm tsc` passed, `pnpm test` passed for all packages (admin 350 files / 2711 tests, papers 9/68, core 70/1073, i18n 4/26, owe-no 2/26, todo 6/61, finanzas 16/151); `packages/db-tests` failed 529/531 only because `SUPABASE_DB_URL` is unset (same environment limit as prior sprint work; 2 passed). `pnpm --filter admin build` passed (140 pages). `pnpm check:openapi`, `pnpm check:ai-docs`, `pnpm i18n:check` passed. Android `ANDROID_HOME=$HOME/Library/Android/sdk ./gradlew :app:testDebugUnitTest :app:assembleDebug` BUILD SUCCESSFUL: 511 tests, 0 failures/errors/skips, debug APK produced. Android lint not rerun (known pre-existing errors in unrelated files from prior extra).

L9: Scope/surfaces: static catalogue + API projection (`packages/papers`, `packages/core/openapi`), panel and PWA (`apps/admin/src/components/papers`, `components/app/papers`, `lib/document-expiry.ts`, `lib/app/papers.ts`, `globals.css`), Android (`ui/papers`, `ui/screens`, `ui/theme/ModuleSlots.kt`, DTOs, tests, version/changelog), docs/feature file. No SQL/schema migration, no locale string changes, no folder view, no Dates categories, no staging/other worktrees/`docs/mockups/`.

L10: Delivered commits 02020e21 `feat(papers): add category colours and icons to catalogue and API`, 2a8e8625 `feat(papers): paint category colours and icons in panel and PWA`, 3e60b502 `feat(papers): show category colours and icons in Android papers`, plus the feature-doc commit; branch `sprint/28-extra-category-style` pushed; draft PR https://github.com/rferic/027apps/pull/542 against `sprint/28-documentos-impl`. Pending: coordinator review, QA and security audit; db-tests require a local Supabase `SUPABASE_DB_URL`.
