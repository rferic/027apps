# Android forms as bottom sheets: Dates and Papers (item 257)

Objective: restore the app-wide pattern so Dates event and Papers document create/edit forms open as bottom-sheet modals over the list/detail instead of full-page panes. Branch: `android-forms-bottom-sheet` · delivery: PR against `staging` (owned until ready to merge) · test runner: `cd apps/android && ./gradlew :app:testDebugUnitTest`.

## Specs

- S1: Dates create/edit opens as a bottom sheet (`AppFormSheet` via `DatesFormSheet`) over the upcoming/calendar list or event detail, with title «Nuevo evento»/«Editar evento», all existing fields (type picker, time shapes, date/time fields, notes, reminders add/remove, participants searchable multi-select + guest flow, source info), validation, error display and create/save event action.
- S2: Papers create/edit opens as a bottom sheet (`AppFormSheet` via `PapersFormSheet`) over the list or detail, with title «Nuevo documento»/«Editar documento», all existing fields (searchable category, title, subject, issuer, number, issued/expiry dates, alerts switch + reminder-days editor, pending attachments/add file/photo), validation, error display and create/save changes action.
- S3: Sheet actions follow the standard dock: «Cancelar» text on the left of the filled primary on the right; sheet respects safe areas, IME, scroll, 360dp, light/dark, RTL and the nine locales (titles already existed in all nine).
- S4: Dismiss/back/cancel closes the sheet without saving and returns to the list/detail preserving state; server/local validation errors stay in the sheet with entered values; successful save closes the sheet, lands on the saved detail and refreshes lists; existing sheet/dialog flows (pickers, date/time dialogs, QR viewer, renewal, camera) keep working stacked above the form.
- S5: Remove dead full-page form code/navigation (`PaperPane.FORM`, `DatesFormPane`); list/detail remain full screens.
- S6: Tests updated and added (sheet open/close over underlying screen, back/cancel without requests, validation errors in sheet, save lands on detail with refreshed list); 1126+ suite green.
- S7: Android version 0.27.30 (2730) with nine-locale changelog; docs updated (sprint README, design note); no backend/DB/API/PWA changes; no production changes; no secrets.

## Tasks

- T1: Convert Dates form to `DatesFormSheet` bottom sheet over list/detail. Route: inline. Status: done.
- T2: Convert Papers form to `PapersFormSheet` bottom sheet over list/detail, remove `PaperPane.FORM`, stack camera dialog. Route: inline. Status: done.
- T3: Update/add Robolectric tests and run suite. Route: inline. Status: done.
- T4: Bump version/changelog, docs, verification, commits, PR/merge. Route: inline. Status: done.

## Log

L1: Task brief item 257: convert Dates and Papers create/edit full-page forms to the shared bottom-sheet pattern (`AppFormSheet`/`AppSheet`) matching TodoTaskSheet/Finances/OweNo, preserving fields, validation, save/navigation and error behavior; update tests, bump 0.27.30 with 9-locale changelog, update docs, PR against staging and squash-merge when green.
L2: `DatesScreen.kt`: replaced `DatesFormPane` with `DatesFormSheet` (`AppFormSheet`, title `datesNewEvent`/`datesEditEvent`, scrollable body with `dates-form` test tag, inline error rows, `DialogDismissButton`/`DialogConfirmButton`, `tall = true`); `DatesScreen` renders list/detail/settings underneath while `formOpen`, sheet dismiss resets `editing`; `BackHandler` disabled while sheet open; title field tagged `dates-title`.
L3: `PapersScreen.kt`: removed `PaperPane.FORM` branch and enum value; added `formOpen` state and `closeForm()`; `openCreate`/`openEdit` open sheet; `submitForm` closes sheet only on success; new `PapersFormSheet` with all fields and `papers-form` tag; `BackHandler` ignores form; camera capture wrapped in full-screen `Dialog` so it sits above the sheet; QR viewer edit sets `pane = LIST` before opening the sheet.
L4: Tests: `DatesFormTest` updated to `DatesFormSheet`; new `DatesScreenFormSheetTest` (4 tests: sheet over list/detail, cancel/back without POST/PATCH, validation error in sheet, successful save lands on detail with POST title); `PapersScreenTest` updated failed-edit assertion to sheet-over-detail, fixed scroll before alerts switch toggle (sheet body scroll), added create/edit sheet open/cancel/back tests. Evidence: `ANDROID_HOME=/Users/ericrf/Library/Android/sdk ./gradlew :app:testDebugUnitTest --offline` -> BUILD SUCCESSFUL (1132 tests, 0 failures, 0 errors, 0 skipped; +6 over 1126).
L5: Version 0.27.30/2730, Changelog.kt 9 locales, docs/design/bottom-sheet-forms.md, docs/design/action-dock.md pointer and sprint-28 README update.
