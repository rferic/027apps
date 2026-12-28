# Security fixes v2 (audit 2026-12-24)

- Objective: implement findings F-01..F-12 from `security-audit-2026-12-24-v2.md`.
- Branch: `security-fixes-v2` (base `origin/staging` @ 3a956967); PR against `staging`.
- Delivery: conventional commits; squash-merge when green.
- Test runners: vitest (core/dates/papers/admin), `pnpm --filter db-tests test` (local Supabase), gradle (Android).

## Specs

- S1 (F-01 High): gate the independent Google sync tick and every due-connection claim on an active profile and current Dates access; re-check authorization in the OAuth callback; revoke/delete connections on deactivation. Tests: no Google API call after user deactivation, grant revocation, and global Dates deactivation, including another member editing a shared selected event.
- S2 (F-02 High): after OAuth verification, require the profile to exist and be active before returning the caller; fail uniformly. Regression: valid OAuth token + active grant + deactivated profile → denied.
- S3 (F-03 Medium): namespace Android Papers store by instance+user; clear unlock/view caches on logout/instance change; export enforces current owner's visible document IDs; no prune because another account can't see an ID. Two-account regression tests; preserve same-account behavior; document migration choice.
- S4 (F-04 Low): purge must revoke Google OAuth tokens and delete module credentials/sensitive records per policy; document Papers retention.
- S5 (F-05 Low): clear financial statement bytes/drafts on logout/account change and enforce short TTL on Android and PWA.
- S6 (F-06 Low): stop persisting full bearer deep links in plaintext Android preferences (store SHA-256 + timestamp).
- S7 (F-07 Low): scope Papers pending-removal drain by owner.
- S8 (F-08 Low): Vercel bypass must not be compiled into release Android variants.
- S9 (F-09 Low): custom-scheme invite confirmation must validate/preserve target instance host.
- S10 (F-10 Low): inspect `pnpm audit --prod`; apply safe upgrades or report recommendations.
- S11 (F-11 Info): note deployment checks in docs, don't mutate live settings.
- S12 (F-12 Info): add RLS for dev fixture `module_fixture.job_log` (migration) + schema test.

## Tasks

- T1 inline — F-02 MCP OAuth active-profile gate (core + admin wiring + tests)
- T2 inline — F-01 Google sync lifecycle gating (store SQL + tick gate + callback re-check + deactivation cleanup + tests)
- T3 inline — F-07 Papers drain owner scope + test
- T4 inline — F-12 fixture job_log RLS migration + schema test
- T5 inline — F-04 purge revokes Google + deletes credentials, deactivation cleanup; document Papers retention
- T6 inline — F-06 Android deep-link hash + test
- T7 inline — F-08 Vercel bypass debug-only + assertion
- T8 inline — F-09 invite host confirmation
- T9 inline — F-05 financial statement cleanup (Android + PWA) + tests
- T10 inline — F-03 Android Papers namespace + migration + tests
- T11 inline — F-10 dependency audit triage + lockfile/doc
- T12 inline — F-11 deployment notes in docs + changelog/version bump

## Log

- L1 (verbatim): "Implement the security fixes from the v2 audit report at /Users/ericrf/Sites/sharky-share/audits/security-audit-2026-12-24-v2.md"
