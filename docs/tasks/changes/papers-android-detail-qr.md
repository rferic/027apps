# Papers Android: detail/QR list redesign, automatic QR detection, title + Card (item 239)

Objective: bring the Android Papers UI in line with approved item 239 mockups (detail/files redesign, QR viewer from list, automatic QR detection with the manual toggle removed, Option A form wording with `title`, `personal.card` category, Android version 0.27.16). Branch: `papers-detail-qr-list-2` · delivery: PR against `staging` · test runner: `cd apps/android && ./gradlew :app:testDebugUnitTest`.

## Specs

- S1: Detail and files section follow `detalle.html`: header "Archivos (n)" with a local-only chip, compact file rows (kind icon, name, size/date meta, QR chip only when detected, trailing delete icon with a confirmation sheet), two ghost add actions in a 2-column grid with camera/attach icons, subtle secondary "Enviar documento". Light/dark, touch targets >= 44dp, accessible labels. Renewal history stays intact.
- S2: The manual "Es tipo QR" toggle is removed everywhere. Every image add path (scanner pages, CameraX fallback, file picker, pending create/edit attachments) relies on automatic `PaperAttachmentStore.qrFlagFor` detection; no UI depends on the removed toggle; the QR chip shows only when detection succeeded.
- S3: List rows show the paperclip count and a QR button/badge only when the metadata index says the document has an attachment with `qr=true` (no unlock). Tapping it opens the QR viewer directly: compact document header (title/category/status/expiry), "Editar" shortcut, file selector when the document has several attachments (non-QR file shows "Este archivo no tiene QR"), preview, "QR detectado", BCBP/URL/Wallet classification, "Ver QR ampliado", "Copiar contenido", Wallet open when applicable. Normal row tap still opens detail; detail uses the same viewer.
- S4: Form wording Option A across 9 locales: `title` "Nombre del documento" (optional per backend, max 120, help "Se muestra en la lista. Si lo dejas vacío, se usa el nombre de la categoría."), `subject` "¿De quién o de qué es?" (+ help), `issuer` "¿Quién lo emite?" (+ help), `number` "Número o referencia" (+ hint "DNI, póliza, tarjeta… Puede quedar vacío."). Android DTO/model/form/list/detail use `title` as the document name with fallback to the category label; search matches title, subject and category label.
- S5: `personal.card` (Tarjeta/Card) works in Android category styling/label handling: colour `cyan`, icon `id-card`, widget label translations in 9 locales, catalogue style test covers 49 styles.
- S6: Tests updated/added: list QR button visibility (metadata-driven), QR viewer from list with header/edit/file selector, removed toggle + automatic detection paths, redesigned attachment rows/actions/delete confirmation, title/subject form labels and validation, Card category style/label, search by title. `./gradlew :app:testDebugUnitTest` green.
- S7: Android version 0.27.16 (versionCode 2716) with 9-locale changelog entry. No backend changes, no DB.

## Tasks

- T1: DTO/store/model: `title` in DTOs/create/update/form, search by title, attachment summaries with QR, remove manual qrType from inputs and store/docs scanner. Route: inline. Status: done (`DocumentDtos.kt`, `PaperAttachment.kt`, `PaperAttachmentStore.kt`, `PaperDocumentScan.kt`, `PaperFilePicker.kt`, `PapersModel.kt`, `DocumentExpiry.kt`).
- T2: Strings (9 locales) + category label `Card` + `PaperCategoryStyle`. Route: inline. Status: done (`Strings.kt`, `PaperCategoryStyle.kt` attachment glyphs camera/trash/send).
- T3: UI: PaperAttachmentActions/Section redesign, new QR viewer, PapersScreen list/detail/form, QR from list, automatic QR. Route: inline. Status: done (`PaperAttachmentActions.kt`, `PaperAttachmentSection.kt`, `PaperQrViewerDialog.kt`, `PaperQrDialogs.kt`, `PaperPendingAttachments.kt`, `PaperDocumentScanner.kt`, `PapersScreen.kt`).
- T4: Tests + version bump/changelog + verification. Route: inline. Status: done (`0.27.16`/`2716`, `Changelog.kt` 9 locales, 994 unit/Robolectric tests green, sprint-28 README updated).

## Log

L1: Task brief from coordinator (item 239 approved mockups; Android-only; PR against staging; squash-merge once green).
L2: Decision: backend 1.8.0 accepts `title` as optional nullable max 120 (`createDocumentSchema`, `optionalText`), so the Android form keeps it optional, truncates at 120 and the list/detail fall back to the localized category label; the mockup's required asterisk is not enforced.
L3: Verification: `ANDROID_HOME=/Users/ericrf/Library/Android/sdk ./gradlew :app:testDebugUnitTest` → BUILD SUCCESSFUL, `tests 994 failures 0 errors 0 skipped 0` (full suite). No backend changes.
