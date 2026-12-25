# Sprint 27 — T14 Dates landing, package docs, demo, security audit and local verification

Objective: close Dates (public name Dates/family calendar) with public landing and catalog entry, package documentation, Core demo hooks, a security audit of the module and an honest local verification attempt on a fresh worktree from `origin/sprint/27-eventos-impl`. Test runner: `pnpm test`, `pnpm lint`, `pnpm tsc`, `pnpm check:openapi`, `pnpm check:ai-docs`, `pnpm i18n:check`, `pnpm --filter admin build`.

Branch: `sprint/27-t14-landing-audit` · delivery: draft PR against `sprint/27-eventos-impl`

## Surfaces

- Panel (`/panel`): docs + demo hooks only; no UI change beyond the delivered Dates pages.
- App Android (`apps/android`): no change in T14.
- PWA (`/app`): no change in T14.
- i18n: new landing strings in the nine locales.
- Contract/OpenAPI: no contract change expected; security hardening stays inside the module and job SQL.

## Specs

- S1: Landing and `docs/ai/landing.md` present Dates with only delivered capabilities (calendar with the three time shapes, yearly birthdays/anniversaries, push reminders, panel/PWA/Android/widgets and MCP tools); no fake captures, no promise of a Documents consumer or file bytes.
- S2: `packages/dates` README/API/MCP/settings/events docs match the manifest 1.3.0, the `dates` key, branding, demo hooks and delivered surfaces.
- S3: Core demo dataset includes Dates through `demo.seed_fn` / `demo.clear_fn`, with neutral demo names, idempotent seed and scoped clear; existing demo modules keep working.
- S4: Security audit covers RLS, audience isolation, API/MCP scopes, idempotency/rate limits, push delivery filtered by access, source projections/port and absence of file bytes; high findings are fixed with tests and documented in `docs/tasks/sprint-27-eventos/security-audit.md`.
- S5: `scripts/verify-local.sh` is attempted; missing local environment is documented honestly and equivalent checks that can run are executed and reported.

## Tasks

- T1: Landing components, module logo, catalogue and translations. Route: inline.
- T2: Package documentation and demo migration. Route: inline.
- T3: Security audit, hardening and tests. Route: inline.
- T4: Verification commands, local attempt, commit and draft PR. Route: inline.

## Log

L1: Worker task: implement sprint 27 task 14 (Dates landing, package docs, demo, security audit and verify-local attempt) on a new worktree from `origin/sprint/27-eventos-impl`, branch `sprint/27-t14-landing-audit`, draft PR against `sprint/27-eventos-impl`; report commit SHA, PR URL, commands/results, audit findings and pending work. Branching had already been created with this worktree; all edits stay inline.
