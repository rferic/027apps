# Sprint 28 extra — Papers folder view and remembered view

Objective: add a `Todos | Por categoría` view selector to Papers in the panel,
the PWA and Android; "Por categoría" browses the closed catalogue as folders
(10 groups → categories with colour, icon and visible count) and opens a
category's filtered document list; the device remembers whether the last view
was "Todos" or "Por categoría" (and the last opened folder) with "Todos" as
the default and fallback for invalid values. Draft PR against
`sprint/28-documentos-impl`.

Branch: `sprint/28-extra-folders` · delivery: draft PR to
`sprint/28-documentos-impl` · test runner: `pnpm lint && pnpm tsc && pnpm test`
(plus `pnpm --filter admin build`, `pnpm i18n:check`, `pnpm check:openapi`,
`pnpm check:ai-docs`, `pnpm mcp:catalogue:check`, and
`ANDROID_HOME=$HOME/Library/Android/sdk ./gradlew :app:testDebugUnitTest :app:assembleDebug`).

## Specs

- S1: Panel (`/panel/papers/papers`), PWA (`/app/papers`) and Android show a
  two-option view selector `Todos | Por categoría` (English keys `All` /
  `By category`, translated in the nine locales).
  - `Todos` keeps the existing list with its search, filters and order.
  - `Por categoría` navigates the real closed catalogue as folders: level 1
    lists the 10 groups with colour, icon and the count of visible documents;
    tapping a group shows that group's categories (folders) with colour, icon
    and visible count; tapping a category shows the filtered document list for
    that category. Breadcrumb/back/up-level navigation returns to the group
    and to the root. Empty folders and categories show a clear message
    (`No documents in this category.`), counts include zero-count folders.
  - Folder counts and lists reuse the already-loaded visible documents and the
    existing filters/order; no API change or new endpoint is added (so
    `check:openapi` stays green without contract edits). Search/filters stay
    coherent in folder mode: non-folder filters (`q`, holder, state, expiry
    status, `include_archived`, order) narrow the counts and the opened
    category's rows; folder links preserve them; entering a view resets the
    folder path. Switching views clears the group/category path and keeps the
    other filters.
- S2: Panel and PWA remember the last view and the last opened
  group/category in `localStorage` under one key
  (`027apps.papers.view`), validated against the closed catalogue; default
  `Todos` when absent, malformed, unknown or pointing to a category/group
  that no longer exists. Android remembers the same preference through the
  app's `PrefsStringStore` (`027apps` preferences, key `papers.view`), with the
  same validation and default. Nothing is stored on the server or sent to the
  API. On a plain list visit the saved view is restored: the server renders
  `Todos` by default and the client `PaperViewMemory` replaces the URL with
  the saved `view=folders` and folder path when valid; explicit list URLs sync
  the preference.
- S3: Parity and accessibility: the same labels, colours and icons from the
  catalogue appear in all three surfaces; folder controls and view tabs use
  44 px touch targets on mobile, wrap without horizontal scroll, keep visible
  text labels (never colour alone) and visible focus rings; counts and empty
  states use semantic foreground/muted tokens with sufficient contrast.
- S4: New strings ship in the nine locales (panel module locales, PWA core
  catalog/locales and Android `Strings.kt`); tests cover preference
  save/restore and invalid → `Todos`, folder building/counting, panel/PWA
  folder navigation and filters, Android model and Compose folder flow;
  `versionName`/`versionCode` and `Changelog.kt` are bumped in all shipped
  locales. Lint, typecheck, tests, i18n check, OpenAPI check, AI docs check,
  MCP catalogue check, admin build, Android unit tests and assembleDebug pass
  (or environment limits are documented).
- S5: Do not touch Dates categories, staging, other worktrees or
  `docs/mockups/`; no merge or force push; code, tests and docs in English;
  conventional commits in English.

## Tasks

- T1: Feature document and route decision (inline, no subagents). Status: done.
- T2: Shared preference/folder logic and tests in `packages/papers` (`preferences.ts`, `folders.ts`, exports). Status: done (dbaa8fa7).
- T3: Panel and PWA folder UI, view selector, client preference restore, shared components and CSS, locales, tests, README. Status: done (26abb99c).
- T4: Android view selector, folder navigation, preference wiring in `AppViewModel`/`AppRoot`, model tests, Compose tests, strings, version/changelog. Status: done (5421f8d4).
- T5: Full checks, commits, branch push and draft PR. Status: done (dbaa8fa7, 26abb99c, 5421f8d4; draft PR https://github.com/rferic/027apps/pull/545; this docs commit follows).

## Log

L1: "Implementa la última extra pedida por el propietario en el repo 027apps: **Papers: vista «Todos» / «Por categoría» tipo carpetas y recordar la última vista**. Trabaja en un worktree NUEVO desde `origin/sprint/28-documentos-impl` (ya incluye clave `papers`, branding, archivos cifrados, QR, categorías con color e icono y catálogo ampliado 10 grupos × 38 categorías de #544), rama `sprint/28-extra-folders`, PR **en borrador** contra `sprint/28-documentos-impl` (nunca staging ni main)." (full worker dispatch requirements 1–5: view selector + folder navigation with counts/empty states/back/filters; remember last view and last folder per device/surface with localStorage/Android prefs default Todos and tests invalid → Todos; parity/accessibility; strings in 9 locales, tests and checks, version/changelog; no Dates/staging/other worktrees/mockups/merge/force push; English code/tests/docs and conventional commits.)
L2: Route: large tracked implementation, all inline, no subagents. Worktree already at `origin/sprint/28-documentos-impl` commit 230b11ac; branch renamed from `sprint-28-extra-folders` to `sprint/28-extra-folders` before any commit.
L3: Design: reuse existing loaded visible summaries/documents so no API/OpenAPI change; folder counts computed from non-folder-filtered visible rows (panel/PWA `listDocuments` base; Android `filterPapers` base) grouped by closed catalogue order. Folder path reuses `group_key`/`category_key` with `view=all|folders`; view selector clears the folder path and keeps other filters; folder/breadcrumb/pagination links preserve filters. Preference stored as JSON `{view, groupKey, categoryKey}` in `localStorage` (`027apps.papers.view`) and pipe-delimited `all` / `folders|group|category` in Android `papers.view`; validated against catalogue with `Todos` fallback. No new server preference.
L4: Web: shared pure logic `packages/papers/src/folders.ts` + `preferences.ts`, shared server components `folder-view.tsx` + client `paper-view-memory.tsx`, shared semantic CSS in `globals.css` (44 px tabs/breadcrumbs, 56 px folder rows, wrapping layout, no raw colours). Panel and PWA render the same selector/folders/counts; panel filters keep `view`/folder hidden inputs, PWA `DocumentListFilters` hides catalogue chips in folder mode; breadcrumbs and view links preserve filters. Plain list visits restore stored folders via `paperViewMemoryAction`; explicit URLs sync storage; invalid/catalogue-missing values → `All`.
L5: Android: `PaperViewMode`/`PaperViewPreference`/`PaperViewPreferenceStore`/`paperFolders` in `PapersModel.kt`, `DocumentGroupOption.label`, `PapersScreen` has selectable tabs, folder cards (catalogue chip + count), breadcrumbs, empty state and back-handler up-level navigation; `AppViewModel` stores preference under `papers.view` and `AppRoot` passes initial value/callback. New strings `paperViewAll`, `paperViewByCategory`, `paperFolderEmpty`, `paperDocumentsCount` in nine locales; version 0.24.16 / code 2416 and `Changelog.kt` in nine locales.
L6: Tests/commands: `pnpm lint` 0 errors (19 pre-existing warnings); `pnpm tsc` passed; admin 351 files / 2734 tests passed; papers 11/83, core 70/1073, i18n 4/26, owe-no 2/26, todo 6/61, finanzas 16/151; `pnpm --filter admin build` passed; `pnpm i18n:check` 1899 strings / 9 locales; `pnpm check:openapi`, `pnpm check:ai-docs`, `pnpm mcp:catalogue:check` passed. `pnpm test` root only fails `packages/db-tests` (530/532) because `SUPABASE_DB_URL` is unset (pre-existing environment limit; local Supabase not available). Android `ANDROID_HOME=$HOME/Library/Android/sdk ./gradlew :app:testDebugUnitTest :app:assembleDebug` BUILD SUCCESSFUL (520 tests, 0 failures/errors/skips; debug APK built). No emulator/device available for manual Android UI check; Android lint not rerun (known pre-existing errors outside this change).
L7: Scope/surfaces: shared package + panel/PWA (`apps/admin`, `packages/papers`, core i18n catalog/locales), Android (`ui/screens`, `ui/AppViewModel`, `AppRoot`, Strings/version/Changelog); docs `packages/papers/README.md` and this feature file. No Dates categories, staging, other worktrees, `docs/mockups/`, API/OpenAPI, SQL or module-contract changes; no merge or force push.
L8: Delivered commits dbaa8fa7 `feat(papers): add folder view logic and remembered view preference`, 26abb99c `feat(papers): add category folder view to panel and PWA`, 5421f8d4 `feat(papers): add folder view and remembered view to Android`; branch `sprint/28-extra-folders` pushed; draft PR https://github.com/rferic/027apps/pull/545 against `sprint/28-documentos-impl` (this docs commit follows on the same branch). Pending: coordinator review, QA and security audit; `packages/db-tests` needs local `SUPABASE_DB_URL`; no device/emulator for manual UI verification.
