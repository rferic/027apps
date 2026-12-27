# Papers Android filter selects

Objective: turn the Papers list filter pills on Android into the app's select fields (sort, group, category with the searchable bottom sheet), keep filtering semantics unchanged and show only the sort select in the folder view. Android only; PWA and panel untouched (their pills stay as they are, the change was requested for the Android app). Branch: `papers-filters-select` · delivery: PR against `staging` · test runner: `ANDROID_HOME=$HOME/Library/Android/sdk ./gradlew :app:testDebugUnitTest`.

## Specs

- S1: "Ordenar por" is one select with label, current value and ▾ offering the two options `DocumentSort.EXPIRY` (Fecha de caducidad) and `DocumentSort.CATEGORY` (Orden de categoría), reusing the canonical `FinancesSelectField` look through a shared `AppSelectField`.
- S2: "Todos los grupos" becomes a select with label/current value/▾ listing "Todos los grupos" plus the 10 groups; choosing a group clears the category filter and choosing "Todos los grupos" clears both.
- S3: "Todas las categorías" becomes a select that opens `PaperCategoryPickerSheet` (search ignoring accents/case) with "Todas las categorías" at the very top; choosing a category sets its exact `categoryKey` and its `groupKey`, and "Todas las categorías" clears only the category.
- S4: The "Por categoría" tab has no group/category filters (group → category → documents navigation remains) and only the sort select.
- S5: Filtering semantics (`q`, `groupKey`, `categoryKey`, order EXPIRY/CATEGORY) are unchanged; labels reuse existing 9-locale strings; touch targets are at least 44 dp and follow light/dark palette tokens.
- S6: Robolectric/Compose tests cover the three selects, the category sheet search + "Todas las categorías", group clearing category, category/group filtering, expiry/category order and the folder tab; Android version 0.27.41 (versionCode 2741) with a 9-locale `Changelog.kt` entry.

## Tasks

- T1: Tests (red) in `PapersScreenTest` for the selects, sheet and folder tab. Route: inline. Status: done (5 red before implementation).
- T2: Shared `AppSelectField`, `PaperCategoryPickerSheet` all-option, `PapersScreen` filter and folder sort wiring. Route: inline. Status: done.
- T3: Version bump 0.27.41/2741, 9-locale changelog, full test + assembleDebug, commit, push, PR. Route: inline. Status: done (1240 tests green, debug APK built).

## Log

L1: Owner decision: in the Android Papers list the filter chips/pills become selects — sort select (two options, same texts/semantics), group select (10 groups + All groups, choosing a group clears category), category select opening the searchable sheet with All categories on top (choosing a category keeps today's exact categoryKey and its corresponding groupKey); folder tab keeps only the sort select; 44 dp targets and light/dark look; 9-locale strings if new; tests, version bump 0.27.41, changelog, push and PR to staging.
L2: Decision: extract a shared `AppSelectField` (label/value/▾, 44 dp min height, palette tokens) modelled on `FinancesSelectField` and use it for the three Papers filters; leave `FinancesSelectField` itself untouched to avoid unrelated regressions. No new strings needed: `documentSortBy`, `documentSortExpiry`, `documentSortCategory`, `documentAllGroups`, `documentAllCategories`, `paperGroup`, `paperCategory` already exist in all nine locales.
L3: Category filter opens the same `PaperCategoryPickerSheet` with a new optional top "Todas las categorías" row (`showAllOption`/`onSelectAll`, `paper-category-all`); the form picker keeps its signature defaults and behavior. Choosing a category sets its exact `categoryKey` plus its `groupKey`; choosing All categories clears only the category, choosing All groups clears both. The folder tab shows only the shared sort select.
L4: Verification: `ANDROID_HOME=$HOME/Library/Android/sdk ./gradlew :app:testDebugUnitTest :app:assembleDebug` => BUILD SUCCESSFUL, 1240 tests, 0 failures, 0 errors, 0 skipped; debug APK built. Android only; no PWA, panel, backend or API changes.
