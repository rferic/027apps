# Finances envelopes and manual rules

Objective: implement the backlog items #1 and #2 for Finances (envelope create/edit and manual rule create) across the module API, panel and docs. Branch: `finances-envelopes-rules` (from `origin/staging`). Test runner: `pnpm --filter @027apps/finances test`, `pnpm --filter admin test`.

## Specs

- S1: `POST /api/v1/finances/envelopes` creates a report envelope (`account_id`, `name`, optional `color_slot` from the eight envelope tokens) with `finances:read_write`, owner/member write permission, active-membership scope, ID validation and `Idempotency-Key` required.
- S2: `PATCH /api/v1/finances/envelopes` edits `name` and/or `color_slot` of one envelope identified by body `id`, with the same permissions, validation, conflicts and `Idempotency-Key`.
- S3: Panel `/panel/finances/envelopes?account=<groupId>` lists the group's envelopes and lets owners/members create and edit them with the shared `Select` component, dialog actions (Cancel text on the left, primary Save on the right) and per-field errors; viewers are read-only.
- S4: `POST /api/v1/finances/rules` creates a manual account-scoped rule (`origin = manual`) with normalised pattern, category, match, the five closed attributes and optional envelope; same permission, coherence and validation rules as learned rules, `Idempotency-Key` required.
- S5: Panel `/panel/finances/rules` offers a New rule dialog using the shared classification fields, per-field errors and the standard dialog actions; the rules page also loads the group's envelopes for the picker.
- S6: New copy exists in the nine module locales and the nine core locales (en catalog + eight translations); OpenAPI registry/document, module docs and README reflect the new routes and panel page. Android and PWA remain read-only consumers of envelopes and do not add creation forms.

## Tasks

- T1 API and domain: envelopes use case, manual rule creation, routes, OpenAPI, client helpers, error labels, tests (done).
- T2 Panel UI: envelopes page/manager, rule creation dialog, wrapper/registry/manifest, UI tests (done).
- T3 Documentation and locales: nine locales, core catalog, `docs/api.md`, README and OpenAPI document (done).

## Log

- L1 (2026-12-26): Coordinator task: "Sobres: implementar alta y edición de sobres — endpoints POST y PATCH de /api/v1/finances/envelopes ... y UI en el panel (/panel/finances) para crear y editar un sobre. 2) Reglas manuales: implementar POST /api/v1/finances/rules ... y UI en la página de reglas del panel (/panel/finances/rules) para dar de alta una regla a mano".
- L2 (2026-12-26): Envelopes page placed at the group-scoped panel route `/panel/finances/envelopes?account=<id>` following the existing workspace pattern (`rules`, `report`, etc.).
- L3 (2026-12-26): `pnpm --filter admin test` 3633 passing; `pnpm --filter @027apps/finances test` shows two pre-existing failures in `movements.test.ts` / `movements-bulk.test.ts` unrelated to this change (coherence normalisation vs stale expectation), untouched.
