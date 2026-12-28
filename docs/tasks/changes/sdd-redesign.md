---
id: sdd-redesign
titulo: Rediseño del SDD y de los guardrails de 027apps
rama: chore/sdd-redesign
estado: test
base: origin/staging
---

# Rediseño del SDD y de los guardrails

**Objetivo:** sustituir las garantías en prosa del SDD por mecanismos verificables (spec viva con
trazabilidad, planner de validación, hooks locales, guards con tests negativos, verificación previa
en CI), unificar el registro de tareas y reducir las puertas del propietario a lo irreversible y a
las decisiones de producto.

**Fuente:** encargo del propietario aprobado el 2026-12-28; auditoría previa del SDD (2026-12-28).

## Supuestos y decisiones

- **Supuesto:** la spec viva vive en `docs/specs/` con IDs `REQ-<área>-NNN`, criterios
  Given/When/Then y `docs/specs/traceability.json`; los specs y planes de `docs/superpowers/`
  quedan como archivo histórico sin borrar nada.
- **Supuesto:** el registro canónico de tareas es `docs/tasks/`; los cambios nuevos van a
  `docs/tasks/changes/<slug>.md` y los 35 ficheros de `odd/tasks/` se movieron allí (puente en
  `odd/README.md`). Los sprints quedan como archivo (ADR 0012).
- **Supuesto:** `staging` sigue siendo rama larga y entorno de pruebas; las ramas de trabajo son
  cortas y el merge a `staging` es automático con checks y verificación en verde. La promoción
  `staging → main` sigue siendo PR con merge commit y orden explícita del propietario.
- **Default aplicado:** los tests preexistentes de `packages/finances` (`movements.test.ts`,
  `movements-bulk.test.ts`) ya estaban corregidos en `origin/staging` (commit `3b9e3a95`); no se
  cuarentena nada y el CI ejecuta todos los tests del workspace (excepto `db-tests`, que corre en
  el job `supabase` contra un stack limpio).
- **Default aplicado:** `pnpm test` ejecuta todos los paquetes excepto `db-tests`; `pnpm test:db`
  (o `pnpm --filter db-tests test`) es la suite contra el stack local, que resuelve credenciales
  con `supabase status` si no hay `.env.local` y falla con mensaje accionable si no hay stack.
- **Preguntas al propietario:** ninguna que cambie el diseño; las acciones de GitHub pendientes
  quedan enumeradas en `docs/flows/git.md` §5 y en el PR (no aplicadas por el agente).

## Specs (delta de la spec viva)

- Crea la spec viva completa: `docs/specs/ui.md` (`REQ-ui-001`…`006`), `docs/specs/modules.md`
  (`REQ-modules-001`…`007`), `docs/specs/parity.md` (`REQ-parity-001`…`004`),
  `docs/specs/platform.md` (`REQ-platform-001`…`007`) y `docs/specs/delivery.md`
  (`REQ-delivery-001`…`007`), con trazabilidad en `docs/specs/traceability.json`.
- No altera comportamiento de producto salvo el glosario en español (`REQ-ui-001`): se cambian
  las 6 cadenas que aún decían «caducidad» en `packages/i18n/locales/es.json` y las cadenas de
  claves API en la app Android (`Sin vencimiento`, `Vence`), con bump 0.27.44 (2744) y su entrada
  en `Changelog.kt` en los nueve idiomas. Sin tocar claves técnicas ni `expires_on`.

## Superficies (paridad de clientes)

- **Panel (`/panel`):** solo cambia el texto en español de la cadena de vencimiento de claves API
  («vencimiento»); ninguna pantalla nueva.
- **App Android (APK: `versionName` + `Changelog.kt`):** «Sin vencimiento» y «Vence» en las claves
  API; versión 0.27.44 (2744) y entrada de changelog en 9 idiomas.
- **PWA (`/app`):** hereda el catálogo español actualizado de claves API; sin cambios de UI.
- **i18n (9 idiomas) / contrato API-OpenAPI / landing:** `i18n:check` en verde; sin cambios de
  OpenAPI ni landing.

## Tareas

- **T1:** spec viva + trazabilidad + `check:traceability` + `check:docs-links` + tests + CI.
- **T2:** registro único de tareas (`docs/tasks/changes/`), archivo de `docs/superpowers/` y
  corrección de deriva documental (puntos del DoD, testing-strategy, listas de jobs).
- **T3:** `validation-plan`, hooks `.githooks/`, instalador, tests negativos de guards, `db-tests`
  con resolución de entorno accionable, `verify-local.sh` en el job `supabase`, baseline verde y
  `agent-runtime-guardrails.md`.
- **T4/T5:** flujos, `AGENTS.md`, `new-module.md` (supuestos/defaults), plantillas, ADR 0012,
  `staging-sync-guard` actualizado y cambios de GitHub enumerados.

## Log / evidencia

- `pnpm check:traceability` → `Traceability check passed (31 requirements, each covered by existing tests).`
- `pnpm check:docs-links` → `Docs check passed (57 files, 15 jobs, 31 root scripts).`
- `pnpm test:guardrails` (`node --test scripts/__tests__/*.test.mjs`) → 34 tests, 0 fallos.
- `pnpm check:secrets`, `pnpm check:destructive-db`, `pnpm check:ai-docs`, `pnpm check:landing`,
  `pnpm check:openapi` → en verde.
- `pnpm lint` → 0 errores (21 warnings preexistentes); `pnpm tsc` → todos los proyectos OK.
- `pnpm test` → todos los paquetes del workspace (admin 3693, core 1210, finances 412, dates 225,
  papers 93, todo 61, owe-no 26, i18n 26) en verde.
- `pnpm --filter admin build` → OK (evidencia en el PR).
- Android: `./gradlew :app:testDebugUnitTest :app:assembleDebug` → 1247 tests, 1 fallo de aserción
  obsoleta en `ApiKeysStateTest` (esperaba «caduca el»); actualizado a «vence el» y re-ejecutado
  `:app:testDebugUnitTest --tests "*ApiKeysStateTest*" :app:assembleDebug` → BUILD SUCCESSFUL;
  `pnpm check:android-changelog` → `0.27.44 (2744)`. La suite completa de Android se re-verifica en
  el job `android` del PR.
- `db-tests`: en este worktree sin `.env.local` y sin `SUPABASE_DB_URL` exportado, resuelve
  credenciales con `supabase status` y `pnpm --filter db-tests exec vitest run
  src/rls/profiles.test.ts` pasa 9/9 con el teardown limpio; la suite completa contra la base del
  propietario tiene fallos preexistentes de datos no limpios, documentados en
  `packages/db-tests/README.md`, y el CI la corre contra un stack nuevo. El caso «sin stack» lo cubre
  el test negativo del resolvedor.
- `verify-local.sh` añadido al job `supabase`. Primera ejecución en CI (run 52261604657): los
  jobs `admin`, `android`, `ai-docs`, `guard-secrets` y `commitlint` pasan; `supabase` falla en
  `verify-local.sh` por `/login` 307 en una instancia nueva (redirige a `/setup`) y por faltar
  `SETTINGS_ENCRYPTION_KEY` en el `.env.local` que crea el CI. Corregido: el script sigue la
  redirección y comprueba la página final; el CI añade una clave de test determinista de 32 bytes
  (no es un secreto real). Segunda ejecución (run 52262865884): `verify-local.sh` avanza hasta el
  final del camino feliz de Finanzas y falla en la aserción obsoleta «catálogo 60 hojas» (el
  catálogo actual tiene 69 hojas tras el sprint 29); corregida a 69 en el script y en
  `pre-delivery-verification.md`. Tercera ejecución (run 52264222758, commit `9f908a04`): **todos
  los jobs en verde** — `admin`, `android`, `supabase` (incluido `verify-local.sh`: «All local
  checks passed»), `guard-secrets`, `commitlint`, `ai-docs` y Vercel; `release` omitido por no ser
  tag. La rama queda en verde en ese commit.

## Pendientes

- Verificación en CI del PR (jobs `admin`, `android`, `supabase` con `verify-local.sh`, `ai-docs`,
  `guard-secrets`, `commitlint`) y de `git push` de la rama.
- Acciones de GitHub que solo puede aplicar el propietario: activar *Allow auto-merge* (lista
  completa en `docs/flows/git.md` §5 y en `docs/flows/agent-runtime-guardrails.md`).
- Aplicar los permisos preventivos de OpenCode y el sandbox de credenciales propuestos en
  `docs/flows/agent-runtime-guardrails.md`.
- Revisión de la PR por un segundo agente y auditoría de seguridad antes de `finalizada`.
- Desviaciones conocidas de `REQ-ui-003` (selects nativos sin migrar en pantallas PWA) quedan
  listadas en `docs/specs/ui.md` para una tarea posterior.
