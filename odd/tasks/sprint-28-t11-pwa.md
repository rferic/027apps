# Sprint 28 — T11: Papers PWA (`/app/papers`)

Objective: implement the Papers module PWA screens (list, detail, create/edit, alerts switch) with metadata only, no files, session-gated routes, expiry bands, due-soon block, category/group filters, category order, masked number reveal, renewal/history/state and event link only when available.

Branch: `sprint/28-t11-pwa` · delivery: draft PR to `sprint/28-documentos-impl` · test runner: `pnpm --filter admin test`, `pnpm --filter @027apps/papers test`, `pnpm --filter @027apps/i18n test`, `pnpm lint`, `pnpm tsc`, `pnpm check:openapi`, `pnpm check:ai-docs`, `pnpm i18n:check`, `pnpm --filter admin build`.

## Specs

- S1: PWA routes `/app/papers`, `/app/papers/new`, `/app/papers/[id]`, `/app/papers/[id]/edit` open only with a session and check the `papers` module grant through the same service/use cases as `/api/v1/papers`.
- S2: List filters by category and group, also state and expiry band, sort by expiry or category order; shows expiry label plus band (`days_left`), due-soon block, state, archived marker, masked number with last four only, alerts chip only when `available()` and alerts are enabled.
- S3: Detail shows category/group/subject/holder/issuer/state/visibility/dates, expiry band and due-soon line, masked number with on-demand reveal (`Reveal number`), renewal history, renewal actions (start/finish with later date/cancel), archive/unarchive, delete confirmation.
- S4: Create/edit form requires a category from the seeded catalogue (grouped optgroups) and holder (create); optional subject, issuer, number, dates, visibility. Number is never prefilled on edit; empty keeps it, checkbox removes it. Alerts switch appears only with `expires_on`, a non-archived document and `available()`; no alert/event copy or client props leak when unavailable.
- S5: No files on the PWA: no file input, no upload, no file API; list, detail and form show “Files are stored only on the Android app”.
- S6: No widget or FCM work; no API/OpenAPI, module contract, branding, Android, T12/T14/T15 or `docs/mockups/` changes.
- S7: Tests and copy in all nine locales; English-code/docs/commits.

## Tasks

- T1: Pure PWA helpers (`papers-query.ts`, `papers-labels.ts`) and filter labels extended (`document-expiry.ts`, PWA `DocumentListFilters`). Route: inline. Status: done.
- T2: Server data/mutations (`lib/app/papers.ts`) with module-scope gate and metadata-only loaders + server actions in `app/app/papers/actions.ts`; tests for loaders/gate and actions. Route: inline. Status: done.
- T3: PWA components and routes (`PaperForm`, `PaperAlertsSwitch`, `PaperDetailActions`, header/list/detail sections, four pages, CSS); page/component/CSS tests. Route: inline. Status: done.
- T4: Focused and full checks, task doc, work-unit commit, draft PR. Route: inline. Status: done.

## Log

L1 (verbatim task): Implementa la T11 del sprint 28 en el repo 027apps: PWA (`/app`) del módulo papers (papeles, «Papeles»). Trabaja en un worktree NUEVO desde `origin/sprint/28-documentos-impl` ... rama `sprint/28-t11-pwa`, PR en borrador contra `sprint/28-documentos-impl` (nunca staging ni main). Aceptación de T11 (fila 11): PWA: lista, detalle, alta e interruptor de alertas; sin archivos. Mismo flujo que la app sin widgets ni FCM; el interruptor solo con caducidad y `available()`; no guarda, sube ni enseña archivos y la ficha dice que solo se guardan en la app Android; cualquier ruta abre con sesión; filtros por categoría y grupo, orden por categoría, bandas de caducidad (`days_left`), bloque «Por vencer», número enmascarado con «Mostrar» (revelado bajo demanda), renovación/historial y estado/trámite, alta con categoría obligatoria, enlace de evento (solo con `available()`, sin mencionar el módulo de fechas si no está). Reglas: TDD donde aplique; ejecuta tests focalizados y las suites que pida el repo; documenta con honestidad lo que no puedas ejecutar por entorno; no toques staging, no hagas merge ni `git push --force`; no toques otros worktrees ni `docs/mockups/`; no cambies branding ni el contrato de API/servidor salvo lo imprescindible; no toques Android ni implementes T12/T14/T15. Código, tests y docs en inglés; commits convencionales en inglés.

L2: Decisions: routes follow the PWA pattern (`/app/papers`, `/app/papers/new`, `/app/papers/[id]`, `/app/papers/[id]/edit`); event/alerts labels and error strings are blanked/generic when the event port is unavailable so client props carry no dates-module copy; `paperAccess` checks `door.moduleScopes(caller, "papers")` for reads (`papers:read`) and writes (`papers:read_write`); PWA filters also expose state, expiry band and include-archived to mirror the panel list.

L3: Evidence: focused paper tests 77+ then labels/CSS; full admin suite 2696 passed (348 files); `@027apps/papers` 65 passed, `@027apps/i18n` 26 passed, core 1064, finanzas 151, owe-no 26, todo 61; `pnpm lint` 0 errors (19 pre-existing warnings); `pnpm tsc` passed all packages; `pnpm check:openapi` up to date; `pnpm check:ai-docs` passed; `pnpm i18n:check` OK (1885 strings, 9 locales); `pnpm --filter admin build` passed.
L4: Environment limits: `packages/db-tests` failed because `SUPABASE_DB_URL` is unset (527 tests could not reach Postgres); `scripts/verify-local.sh` exited 2 because `apps/admin/.env.local` is missing (and no local Supabase stack). No API/OpenAPI or branding changes.
