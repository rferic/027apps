# UX batch 2 — deferred audit v2 polish (Android/PWA/panel)

Objective: finish the quick wins deferred from UX batch 1 without changing the
design system: Android passphrase modal/import cards, renewal and reminder
controls, participant labels, panel Papers conditional fields, gradient
contrast, login password toggle, Google Calendar wait/local-sync/status and
PWA success banners.
Branch: `fix/ux-batch2` · delivery: PR against `staging` · test runners:
`pnpm lint && pnpm tsc && pnpm i18n:check && pnpm --filter admin test`,
`pnpm --filter admin build`, `./gradlew :app:testDebugUnitTest :app:assembleDebug`.

## Specs

- S1 (A4/G6): Android passphrase confirmation is a modal `Dialog` with initial
  focus request, Back/scrim dismissal, show/hide with announced labels, live
  validation error; backup import shows progress, success/partial/failure cards
  with counts, error text and retry that returns to the passphrase/picker.
- S2 (F4/F5/F6): renewal number/files/old-files choices are radio groups with
  visible radio marks and `Role.RadioButton`; reminder rows use two lines and
  44/48 dp targets at 360 dp; alert-day presets announce their full day,
  selected state, 48 dp remove, kept invalid value with focus and live error.
- S3 (F8): participant search and guest inputs use visible labels, linked
  guest help and announced selected/match counts.
- S4 (F7): panel Papers create/edit hides alerts until an expiry date exists
  and hides the reminder editor unless alerts are on; renewal hides the new
  number unless change mode is selected.
- S5 (A5/A7): light gradient wash is 6 % accent in Android and PWA so accent
  (4.61:1) and muted text (5.13:1) pass AA; PWA login has a 44 px show/hide
  password toggle with dynamic label/focus retention and announced errors.
- S6 (G1/G2/G3/G7): Android browser consent distinguishes awaiting/checking/
  connected/not completed with cancel/retry and no duplicated status row; PWA
  Google last sync uses the profile zone with local time; disconnect confirms;
  PWA archive/renew outcomes render `role="status"`.
- S7: new strings in all 9 locales; docs, Android 0.27.35 (2735) + 9-locale
  changelog; focused tests plus full web/admin and Android suites.

## Tasks

- T1: Web contrast, login, panel Papers fields, PWA Papers statuses and Google
  settings. Route: inline.
- T2: Android passphrase/import cards, renewal/reminder/alert days,
  participant labels, Google wait and contrast. Route: inline.
- T3: i18n catalog/locales, docs, changelog and verification. Route: inline.

## Log

L1: Brief from coordinator: implement deferred UX audit v2 batch 2 in one PR to
`staging`, tests/docs/changelog, Android bump 0.27.35, no production changes.
L2: Web implemented: 6 % gradient wash + contrast test; login password toggle
and alert/status regions; `DocumentAlertsFields`/`DocumentRenewalFields` for
panel Papers with conditional branches; Google profile timezone and
`formatDateTime`; disconnect confirmation; Paper action outcomes and
`role="status"` banners; interaction tests added.
L3: Android implemented: `PaperPassphraseDialog` modal `Dialog` with reveal
toggles; `PaperImportProgressCard`/`PaperImportResultCard` with classification
and retry; renewal radio groups, reminder row reflow, alert-day labels/48 dp
and preserved invalid value, participant labels/counts; Google browser wait
states with cancel/retry and duplicate row removed; 6 % gradient; version
0.27.35 (2735) and 9-locale changelog; strings in 9 locales.
L4: Verification: `pnpm lint` (0 errors, 21 prior warnings), `pnpm tsc`,
`pnpm i18n:check` (2618 strings, 9 locales), `pnpm --filter admin test`
(469 files / 3561 tests), `pnpm --filter @027apps/papers test` (87),
`pnpm --filter @027apps/i18n test` (26), `pnpm --filter admin build`, Android
`./gradlew :app:testDebugUnitTest` (full suite) and `:app:assembleDebug`.
