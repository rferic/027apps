# Papers Android QR viewer buttons (item 244)

Objective: give the Android Papers QR viewer actions clear icons and a compact aligned layout, add an "Open file" action that opens the selected attachment in the external viewer through the private provider, and keep the same improved actions in the list/detail QR viewers, the attachment viewer, the enlarged QR view and the no-QR/no-files states. Android only; no backend, DB or API changes. Branch: `papers-qr-buttons` · delivery: PR against `staging` · test runner: `ANDROID_HOME=$HOME/Library/Android/sdk ./gradlew :app:testDebugUnitTest`.

## Specs

- S1: The QR viewer actions for "Show full-screen QR" and "Copy content" show clear Material-style icons in addition to their labels. Every action button is a compact icon+label button with a 44dp minimum touch target, a rounded 12dp shape and consistent light/dark styling; no stacked full-width left-aligned button column.
- S2: A new "Open file" / "Abrir archivo" button with an icon opens the currently selected attachment (photo or PDF) in the system external viewer. It reuses the private `PaperAttachmentProvider` one-shot in-memory session with the attachment's real MIME, a temporary read-only URI grant and no clear temp file. Failures report the existing error surface (including a new "no app available" message) and discard the session.
- S3: The action area is compact and aligned at 360dp width without horizontal scroll: buttons sit in a wrapping FlowRow with 8dp spacing and wrap gracefully; all action buttons keep 44dp height and stay inside the screen bounds.
- S4: The same improved actions apply to the QR viewer opened from the document list (`paper-qr-button-*`), from the detail/Archivos section, and from the attachment viewer; the "no QR in this file" and "no files" states keep their "Go to the document" action, gain icons, and the no-QR state also offers "Open file". The full-screen QR's Close button gets an icon and a 44dp target.
- S5: All new user-facing strings exist in the 9 shipped locales (`Strings.kt`): `paperQrOpenFile` and `paperAttachmentNoViewer`. Android version is 0.27.19 (versionCode 2719) with a 9-locale `Changelog.kt` entry.
- S6: Tests cover icons on enlarge/copy/open buttons, "Open file" invoking the external viewer with the selected attachment, the no-QR and no-files states, compact 360dp layout with 44dp targets, dark theme, the attachment viewer, both list/detail entry points, opener/provider MIME and read-only grants, and the no-viewer error. Existing QR viewer/file selector/Edit/metadata-only QR button behavior stays intact. `:app:testDebugUnitTest` green; no backend/DB/API changes.

## Tasks

- T1: Opener/provider: `PaperAttachmentOpener.openAttachment`, `viewUri`/`viewIntent`, provider `view` path, `NO_VIEWER` error and message mapping, plus unit/provider tests. Route: inline. Status: done.
- T2: UI: action glyphs, compact `PaperQrActionButton` and FlowRow layout, icons on full-screen/copy/open-link/open-file, "Open file" wiring in viewer/attachment viewer, message card redesigns, full-screen Close icon. Route: inline. Status: done.
- T3: Strings in 9 locales, version bump 0.27.19/2719, 9-locale changelog, UI/Robolectric tests. Route: inline. Status: done.
- T4: Verification (`:app:testDebugUnitTest`, assembleDebug), docs and PR against `staging`. Route: inline. Status: done (`1059` tests green, debug APK built, README and feature document updated).

## Log

L1: Owner feedback item 244 after 0.27.18: QR viewer buttons for "QR ampliado" and "Copiar contenido" have no icon; add "Abrir archivo" opening the current attachment in the external viewer reusing the MIME/FileProvider path; redesign the stacked full-width left-aligned actions into compact aligned buttons that fit 360dp; cover both entry points, the enlarged QR view and the no-QR state; 9-locale strings, version 0.27.19/2719 with 9-locale changelog and tests.
L2: Decision: generalize the existing private provider handoff with a `view` path and `PaperAttachmentOpener.openAttachment`, keeping `openPdf`/`pdfUri` intact and reusing the same one-shot in-memory session, real MIME and read-only grant for photos and PDFs. The existing Archivos open action (`PaperAttachmentViewerDialog`) stays as the in-app preview for photos and external viewer for PDFs; the new QR action opens any selected accepted file in the external viewer.
L3: UI approach: custom stroke glyphs in `PaperCategoryStyle` (`open-file`, `fullscreen`, `copy`, `link`, `wallet`) matching the existing attachment icon family, used in a shared `PaperQrActionButton`; FlowRow with 8dp spacing; message cards reuse the same button. No new dependency (material-icons-core has no copy/fullscreen/open icons).
L4: Verification: targeted tests plus full `:app:testDebugUnitTest` => BUILD SUCCESSFUL, 1059 tests, 0 failures, 0 errors, 0 skipped. Android only; no backend/DB/API changes.
