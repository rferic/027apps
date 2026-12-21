# Sprint 27 — Dates branding and technical key

Objective: rename the events module on branch `sprint/27-eventos-impl` to technical key `dates`, public name Dates (es Fechas), fuchsia branding and P calendar icon; draft PR against `sprint/27-eventos-impl`. Test runner: `pnpm test`, `pnpm lint`, `pnpm tsc`, `pnpm check:openapi`, `pnpm check:ai-docs`, `pnpm i18n:check`.

Branch: `sprint/27-dates-branding` · delivery: draft PR to `sprint/27-eventos-impl`

## Specs

- S1: Technical key `events` becomes `dates`: package `@027apps/dates` in `packages/dates`, manifest key/name/settings/scopes/admin routes/assets, schema `module_dates`, tables/views/indexes/policies prefixed `dates_*`, API `/api/v1/dates`, panel `/panel/dates`, notification type `dates.reminder`, Core `EVENT_LINK_MODULE_KEY = "dates"`.
- S2: Branding: manifest `name: "Dates"`, `branding.color: "fuchsia"` (#A21CAF / #E879F9), icon `events-p-calendar.svg` copied to `assets/icon.svg`; `fuchsia` accepted in `MODULE_COLORS`, manifest schema, globals.css and docs.
- S3: Public names in the nine shipped locales: en Dates, es Fechas, ca Dates, it Date, fr Dates, pt Datas, gl Datas, eu Datak, de Termine.
- S4: No T10/T11/T12/T13/T14 work; do not touch `docs/mockups/`.
- S5: Tests, OpenAPI, i18n and docs updated; reported honestly what cannot run (db-tests without database).

## Tasks

- T1: Rename package, imports, workspace lockfile. Route: inline.
- T2: Rename module SQL namespace, manifest, digests, TS queries/tests. Route: inline.
- T3: Rename Core API paths, scopes, notification type, event-link key, openapi + docs. Route: inline.
- T4: Rename admin routes, panel paths, wrappers, tests, locales, branding/icon/color. Route: inline.
- T5: Run focused tests, suites, checks; commit; publish draft PR. Route: inline.

## Log

L1: Worker task: apply decided branding and technical key `dates` instead of `events` for the dates module in sprint 27; work on new worktree from origin/sprint/27-eventos-impl, branch sprint/27-dates-branding, draft PR against sprint/27-eventos-impl; report commit SHA, PR URL, commands/results, renamed summary and leftovers.
