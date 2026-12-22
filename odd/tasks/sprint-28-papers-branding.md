# Sprint 28 — Papers branding and technical key

Objective: rename the documents module on branch `sprint/28-documentos-impl` to technical key `papers`, public name Papers (es Papeles), cyan branding and P folder icon; update the events module key to `dates` in the shared event link port; draft PR against `sprint/28-documentos-impl`. Test runner: `pnpm test`, `pnpm lint`, `pnpm tsc`, `pnpm check:openapi`, `pnpm check:ai-docs`, `pnpm i18n:check`.

Branch: `sprint/28-papers-branding` · delivery: draft PR to `sprint/28-documentos-impl`

## Specs

- S1: Technical key `documents` becomes `papers`: package `@027apps/papers` in `packages/papers`, manifest key/name/settings/scopes/admin routes/assets, schema `module_papers`, tables/views/indexes/policies prefixed `paper*`/`papers`, API `/api/v1/papers`, panel `/panel/papers`, widget keys `papers.*`, Core event-link source module key `papers`.
- S2: Branding: manifest `name: "Papers"`, `branding.color: "cyan"` (#0E7490 / #22D3EE), icon `documents-p-folder.svg` copied to `assets/icon.svg`; `cyan` accepted in `MODULE_COLORS`, manifest schema, globals.css and docs.
- S3: Public names in the nine shipped locales: en Papers, es Papeles, ca Papers, it Carte, fr Papiers, de Papiere, pt Papéis, gl Papeis, eu Paperak.
- S4: Events module key `events` becomes `dates` in `EVENT_LINK_MODULE_KEY` and references/tests; visible mentions of the events module use Dates/Fechas.
- S5: No T10/T11/T12/T13/T14/T15 work; do not touch `docs/mockups/`.
- S6: Tests, OpenAPI, i18n and docs updated; reported honestly what cannot run (db-tests without database).

## Tasks

- T1: Rename package folder, package name, imports, workspace lockfile. Route: inline. Status: done (packages/papers, @027apps/papers, pnpm-lock.yaml).
- T2: Rename module SQL namespace, manifest, digests, TS queries/tests. Route: inline. Status: done (module_papers, paper_* tables/views/indexes/policies, manifest 1.3.0 digests recomputed).
- T3: Rename Core API paths, scopes, settings, widget keys, event-link key, openapi + docs. Route: inline. Status: done (/api/v1/papers, papers:read*, papers.*, EVENT_LINK_MODULE_KEY=dates, openapi regenerated).
- T4: Rename admin routes, panel paths, wrappers, tests, locales, branding/icon/color. Route: inline. Status: done (/panel/papers, cyan, P folder icon, nine public names).
- T5: Run focused tests, suites, checks; commit; publish draft PR. Route: inline. Status: done.

## Log

L1: Worker task: apply decided branding and technical key `papers` instead of `documents` for the documents module in sprint 28; work on new worktree from origin/sprint/28-documentos-impl, branch sprint/28-papers-branding, draft PR against sprint/28-documentos-impl; report commit SHA, PR URL, commands/results, renamed summary and leftovers.

L2: Decisions: schema module_papers; tables papers, paper_categories, paper_holders, paper_numbers, paper_renewals, paper_event_links; views my_papers, my_paper_holders; domain identifiers in TS/SQL columns (DocumentView, document_id) kept as allowed. Italian public name chosen as Carte (from Documenti/Carte in the README list).
L3: Evidence: papers 65 tests passed, core 1064 passed, admin 2623 passed, i18n 26 passed, finanzas 151 passed, owe-no 26 passed, todo 61 passed; lint 0 errors (19 existing warnings); tsc, check:openapi, check:ai-docs, i18n:check, admin build passed; Android :app:testDebugUnitTest passed with ANDROID_HOME set; db-tests could not run (SUPABASE_DB_URL unset).
