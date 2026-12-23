# Papers Android widget: next 3 documents to renew (item 245)

Objective: on the Android home widget for Papers, list the next 3 non-archived documents with an upcoming expiry (nearest first), open a row directly on its document, keep the compact empty state when there is nothing to renew, and localize everything in 9 locales. Branch: `papers-widget-renewals` · delivery: PR against `staging` · test runner: `cd apps/android && ./gradlew :app:testDebugUnitTest`.

## Specs

- S1: The Papers home widget card lists up to 3 documents to renew: non-archived documents with an expiry date that has not passed (`days_left >= 0`), sorted by nearest expiry ascending, stable on ties. Expired, archived and no-expiry documents are excluded. With no rows, keep the existing compact empty widget state and render no list.
- S2: Each row shows the document name (`title`, falling back to the localized category label) with compact due copy matching the app (`Caduca en {days} días` / `Caduca hoy`), single line with ellipsis, no clipping or overlap, and light/dark tokens only.
- S3: Tapping a row opens that document's detail in the Papers screen; tapping the card keeps opening the Papers module. The widget refreshes its document list on the existing shell refresh path, on returning home from Papers and on app resume.
- S4: New widget strings (`paperWidgetUpcomingRenewals`) exist in the 9 locale maps of `Strings.kt`; Android version bumps to 0.27.20 (2720) with a 9-locale changelog entry.
- S5: Unit/Robolectric tests cover selection/sorting/limit 3/empty/no-expiry exclusion, due copy and 9-locale strings, list rendering, row/card taps and recomposition on data change. `./gradlew :app:testDebugUnitTest` green; existing widget tests stay green.

## Tasks

- T1: Model rules + load helper (`PapersModel.kt`, `PapersScreen.kt`). Route: inline.
- T2: Home widget data flow + row tap to detail (`AppViewModel.kt`, `AppState.kt`, `HomeScreen.kt`, `AppRoot.kt`, `PapersScreen.kt`). Route: inline.
- T3: Strings (9 locales), version bump and 9-locale changelog (`Strings.kt`, `build.gradle.kts`, `Changelog.kt`). Route: inline.
- T4: Tests and verification (`PapersWidgetTest.kt`, `PapersHomeWidgetTest.kt`). Route: inline.

## Log

L1: Task brief from coordinator (item 245; Android only; no backend/DB/API changes; PR against staging; squash-merge once green).
L2: Decision: "to renew" follows the server `widget_summary`/due-soon rule: not archived, expiry present, `days_left >= 0` (expired excluded), nearest expiry first, at most 3. The server widget API sends only one summary, so the Android home card loads the existing `/api/v1/papers` list through the shell and falls back to the server summary when the list is empty.
L3: Implementation: `paperRenewalRows`/`paperRenewalDueLabel` in `PapersModel.kt`; `AppState.SignedIn.paperRenewals` loaded by `AppViewModel.signedInState` and refreshed by `refreshPaperRenewals` (boot/login/invite/migration, ON_START, returning home); `PapersHomeCard` in `HomeScreen.kt` lists up to 3 rows and keeps the compact summary when empty; row tap sets `targetPaper` and `PapersScreen.initialDocumentId` opens that detail.
L4: Verification: `ANDROID_HOME=/Users/ericrf/Library/Android/sdk ./gradlew :app:testDebugUnitTest --offline` → BUILD SUCCESSFUL, 1070 tests, 0 failures, 0 errors, 0 skipped. Android only; no backend/DB/API/PWA changes.
