# UX batch 1 — destructive confirmations, draft protection, readable lists and calendars (item 265)

Objective: implement UX audit v2 batch 1 in Android, panel and PWA without
changing the design system: destructive confirmations, draft protection and
single visible save, errors at point of action, Back hierarchy, Loading/Empty/
Error separation with Retry, mobile calendar legibility, compact Papers PWA
filters and searchable category selectors, plus the low-risk quick wins.
Branch: `ux-batch1` · delivery: PR against `staging` · test runners:
`pnpm lint && pnpm tsc && pnpm test` and `cd apps/android && ./gradlew :app:testDebugUnitTest`.

## Specs

- S1 (P1/A4): Panel Dates and Papers delete actions require an accessible native
  dialog before submitting; PWA confirmations use a modal `<dialog>` with
  `aria-modal`, focus trap and return; pending disables actions.
- S2 (F1): Android Dates/Papers sheets confirm discard when dirty on swipe,
  scrim, back or Cancel, block dismissal while busy, disable Cancel visibly,
  show progress and block double submits; PWA/panel forms warn on leaving with
  unsaved changes and prevent double submit.
- S3 (F2): Android form errors show in a fixed band above the dock and keep
  entered values; web forms associate field errors (`aria-invalid`,
  `aria-describedby`) and show a fixed error band near the dock; invalid alert
  day input is preserved instead of cleared.
- S4 (H1): Android system Back from module roots (Fechas, Papeles, OweNo,
  NotNow, Finanzas) returns to Modules; full-screen Settings/Notifications/
  Admin/Connections/Invitations/Support screens close to the previous tab or
  screen while inner handlers keep working first.
- S5 (N2): Android Dates/Papers and panel/PWA lists distinguish load errors
  from empty, keep last good data where feasible, never show "no hay…" under an
  error, and offer Retry; month loading shows a spinner.
- S6 (A1/A2): Android calendar cell titles are legible (not 9sp), arrows use
  existing previous/next month strings as content descriptions, days announce
  date and selection, pills are at least 44dp; PWA calendar becomes a readable
  agenda below tablet width with full-date event labels.
- S7 (N3/F3): Papers PWA collapses advanced filters behind «Filtros (n)» with
  active count, clear link and auto-submitting selects/checkbox while search
  stays visible; Dates/Papers category walls become searchable summary
  selectors with 44px targets preserving selection/URL params.
- S8 (quick wins): event links ≥44px, filter chips 44px, Papers Android full
  row clickable with QR separate, camera controls over a scrim and Settings
  route when permission is blocked, widget hides "0 · Sin caducidad" in Android
  and PWA with day/unit parity, singular expiry/reminder strings in 9 locales,
  Google PWA warning before the calendar form plus pending states, raw role
  label translated in Android Settings.
- S9: all new/changed strings exist in 9 locales; docs and Android changelog
  (0.27.32 / 2732) updated; existing tests stay green plus tests for each
  behavior changed.

## Tasks

- T1: Web confirmations, filters, selectors, forms, calendar, Google states (`apps/admin`, `packages/dates`, `packages/papers`). Route: inline.
- T2: Android sheets, lists, calendar, back hierarchy, camera, widget, settings, strings (`apps/android`). Route: inline.
- T3: i18n catalog/locales, docs, changelog and release/PR verification. Route: inline.

## Log

L1: Task brief from coordinator (item 265; UX audit v2 batch 1; PR against staging; tests, docs/changelog, watch checks, squash-merge when green).
L2: Audit report read at `/Users/ericrf/Sites/sharky-share/audits/ux-audit-2026-12-24-v2.md`; findings P1/A4, F1/F2/F3, H1/N1, N2, A1/A2, N3 and quick wins mapped to specs above.
L3: Web implemented: `ConfirmDialog` native modal + panel `ConfirmForm`; PWA/panel delete confirmations; searchable `CategorySelect` for Dates/Papers; dirty/unsaved and pending protection with fixed error bands; PWA Papers filters disclosure with active count/clear/auto-submit; month calendar mobile agenda and full-date labels; Google calendar confirmation/pending states; widget papers unit parity and hidden zero; singular expiry/reminder labels; 9-locale catalog/locales updated.
L4: Android implemented: `AppFormSheet` dirty discard confirmation/busy guard/Cancel disabled, fixed error band; Dates busy/double-submit guard; list loading/error/retry states and month spinner; calendar legibility/semantics; Back chain for module roots and full-screen screens; camera scrim/Settings; full-row Papers cards; singular strings; translated role label; widget zero hidden; version 0.27.32 (2732) + 9-locale changelog.
L5: Verification: `pnpm lint` (0 errors, 21 pre-existing warnings), `pnpm tsc`, `pnpm i18n:check` (2609 strings, 9 locales), `pnpm --filter admin test` (463 files / 3542 tests), `pnpm --filter @027apps/papers test` (87 tests), `pnpm --filter admin build`, and Android `./gradlew :app:testDebugUnitTest --offline` (BUILD SUCCESSFUL, full suite). Root `pnpm test` reports two pre-existing failures in `packages/finances/src/movements.test.ts` and `movements-bulk.test.ts` that also fail on base `origin/staging` `3a956967`; they do not involve this change.
