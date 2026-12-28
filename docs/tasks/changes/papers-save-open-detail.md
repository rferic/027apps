# Papers Android: open the saved document detail after create or edit (item 246)

Objective: after saving a new or edited paper on the Android app, land on the saved document's detail with fresh data, local files and list, while a failed save stays on the form with its error and entered values. Branch: `papers-save-open-detail` · delivery: PR against `staging` · test runner: `cd apps/android && ./gradlew :app:testDebugUnitTest`.

## Specs

- S1: A successful create on the Android Papers form opens that document's detail view, showing the saved data (category, title, state) and any pending files added before saving; the form is no longer shown and the list is reloaded in the background.
- S2: A successful edit from detail opens the saved document's detail with the updated data, no stale old values, and the list reloaded.
- S3: A failed create or edit stays on the form with the localized error and keeps the entered values and pending files; it never opens the detail or reloads the list.
- S4: Post-save detail state is fresh: stale errors from a previous document are cleared, renewal drafts/errors are cleared, the local renewal history loads, attachment counts refresh, and the detail renders the saved document.
- S5: Tests pin create and edit navigation to detail, both failure paths, stale-detail-error cleanup, and the post-create pending attachment shown in detail; existing tests stay green.
- S6: Android version bumps to 0.27.21 (`versionCode` 2721) with a 9-locale changelog entry; no new UI copy and no backend, DB, API or PWA changes.

## Tasks

- T1: Post-save detail state refresh and pane test tags (`PapersScreen.kt`). Route: inline.
- T2: Navigation and failure regression tests (`PapersScreenTest.kt`). Route: inline.
- T3: Version bump, 9-locale changelog and docs (`build.gradle.kts`, `Changelog.kt`, `docs/tasks/changes/papers-save-open-detail.md`, sprint-28 README). Route: inline.

## Log

L1: Task brief from coordinator (item 246; Android only, no backend/API changes; PR against staging; squash-merge once green).
L2: Inspection finding: `submitForm()` already set `pane = PaperPane.DETAIL` on success (create and edit), and the form/cancel/back paths stayed on LIST/FORM. The real gaps were unverified navigation (tests asserted text present on both form and detail), stale detail state after saving (a previous detail load error survived on the newly saved document, plus stale renewal draft/attachment flags, missing local cycle load/history refresh after save), and no explicit pane markers for tests.
L3: Implementation: `submitForm()` clears `detailError`/renewal/pending-attachment state on success, loads local cycles for edits, increments `historyRefresh`, refreshes attachment counts, and sets `pane = PaperPane.DETAIL` only after the API succeeds; the failure catch leaves the form and values untouched. Added `papers-list`/`papers-detail`/`papers-form` test tags.
L4: Tests: FakePapersApi now handles `PATCH /papers/{id}` and builds created/updated documents from the request body; new tests cover create → detail with refreshed list, edit → detail with updated title, failed create/edit staying on the form, stale detail error cleared after save, and post-create pending attachment rendered in detail. Verified RED for the stale-error test without the fix, then GREEN.
L5: Verification: `ANDROID_HOME=/Users/ericrf/Library/Android/sdk ./gradlew :app:testDebugUnitTest --offline` → BUILD SUCCESSFUL, 1074 tests, 0 failures, 0 errors, 0 skipped (one unrelated `AiAdminUiTest` 30s timeout on the first full run passed on retry and on the second full run). Android only; no backend/DB/API/PWA changes; root pnpm checks not run (root `node_modules` absent in this worktree).
