# Papers Android single unlock per app session (item 248)

Objective: one successful screen-lock authentication opens a short-lived in-memory unlock session so every protected Papers local-attachment operation reuses it, while the key is never persisted and is cleared on background, inactivity or process death. Branch: `fix/papers-single-unlock` · delivery: PR against `staging` · test runner: `cd apps/android && ./gradlew :app:testDebugUnitTest`.

## Specs

- S1: After one successful authentication for local attachments, protected operations in the same unlock session reuse the unwrapped data key without prompting again: QR decode/open, attachment open/view/share from detail/history/list, add/delete attachment, renew files and export/import.
- S2: The unlock session lives only in memory: it never survives app process death or app restarts; encryption at rest (Keystore-wrapped data key, AES-256-GCM files/index) is unchanged.
- S3: The session is cleared when the app goes to the background (`ON_STOP`) and expires after two minutes of inactivity; an expired, cleared or new session prompts again on the next protected operation.
- S4: Operations that never unlock (listing, counts, summaries, cycles listing, orphan pruning, migration check, `hasLocalAttachments`) never prompt or touch the unlock key.
- S5: Tests pin reuse within a session, re-prompt after clear/background/timeout/process death, single prompt for concurrent callers, no prompt for non-unlocking operations, and the QR viewer "Open file" flow reusing the QR decode unlock; existing crypto/store/UI tests stay green.
- S6: Android bumps to 0.27.23 (`versionCode` 2723) with a 9-locale changelog entry; no backend, DB, API or PWA changes and no new UI copy.

## Surfaces (client parity)

- Android (`apps/android`): unlock session in `PaperCrypto.kt`/`PaperLocalAttachments.kt`, background clear in `AppRoot.kt`, session clear exposed by `PaperAttachmentStore.clearUnlockSession()`; version 0.27.23 + 9-locale changelog.
- Panel/PWA/backend/API/DB: unchanged.

## Tasks

- T1: In-memory `PaperUnlockSession` and session-gated crypto base with mutex, wire shared session in `PaperLocalAttachments`, expose clear on store and call it on `ON_STOP` in `AppRoot`. Route: inline. Status: done.
- T2: Unit/Robolectric tests for reuse, clear, timeout, process death, concurrency, non-unlocking operations and QR viewer open-file reuse. Route: inline. Status: done.
- T3: Version bump, 9-locale changelog, docs and staging verification notes. Route: inline. Status: done.

## Log

L1: Coordinator task (item 248): Android only; avoid redundant biometric unlock prompts when opening files/documents in the same app session after the user unlocks once; clear on process death and preferably background/inactivity; do not weaken encryption at rest or persist unlock; tests and version bump; PR against staging, watch checks, squash-merge once green.
L2: Inspection: `PaperAttachmentStore` routes every protected operation through `KeystorePaperAttachmentCrypto.withUnlockedKey`, which always calls Android Keystore unwrap + `BiometricPrompt` with timeout 0; `PaperAttachmentSection` docs and `PaperQrViewerDialog` call `readAttachment` for QR preview and again in `PaperAttachmentOpener.openAttachment` for "Open file", producing the redundant prompt. `PaperLocalAttachments.createStore` builds a fresh store/crypto per composition.
L3: Chosen lifetime: one process-wide in-memory unlock session in `PaperLocalAttachments`, shared by every store instance and never persisted. The cached data key is wiped when the app goes to the background (`AppRoot` `ON_STOP`), after 2 minutes without protected use (sliding inactivity window, checked on next access), and on process death. Encryption at rest is unchanged: the Keystore key still requires timeout-0 auth to unwrap the data key on the first protected operation; only the in-memory session reuses the unwrapped data key. `CachedPaperUnlockableCrypto` serializes concurrent callers with a `Mutex` so one prompt serves them all; non-unlocking operations still never touch the key.
L4: Implementation: `PaperCrypto.kt` adds `PaperUnlockSession` (timeout, clock, wipe on clear/expiry) and `CachedPaperUnlockableCrypto` (mutex-gated unlock, key copy wiped per call); `KeystorePaperAttachmentCrypto` extends it with an injectable default session; `PaperLocalAttachments` passes its shared session and exposes `clearUnlockSession()`; `PaperAttachmentStore.clearUnlockSession()` delegates to crypto; `AppRoot` clears on `ON_STOP`; comments updated. No UI copy changed (no new strings).
L5: Tests: new `PaperUnlockSessionTest` (6 tests: all protected ops share one unlock including export/import and renewal; background clear and sliding 2-minute timeout re-prompt; new session/process death re-prompts; concurrent callers share one unlock; listing/counts/summaries/cycles/prune don't unlock; clear wipes cached key). `PaperQrDialogsTest` adds a Robolectric test where decoding the QR prompts once and "Abrir archivo" reuses that unlock (unlock count stays 2 after setup clear). `PaperTestFakes.kt` adds `SessionFakeUnlockableCrypto`. Existing store/crypto/opener/share/export/UI tests untouched and green.
L6: Version 0.27.23 (`versionCode` 2723) and 9-locale `Changelog.kt` entry; `docs/tasks/sprint-28-documentos/README.md` bullet added. Evidence: `ANDROID_HOME=/Users/ericrf/Library/Android/sdk ./gradlew :app:testDebugUnitTest --offline` → BUILD SUCCESSFUL, 157 suites, 1083 tests, 0 failures, 0 errors, 0 skipped (up from 1075; 8 new tests). Root `pnpm` checks not run because `node_modules` is absent in this worktree and no JS/TS/backend/docs contract changed.
