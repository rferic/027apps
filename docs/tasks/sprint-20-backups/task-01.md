---
id: sprint-20-task-01
titulo: Esquema, catálogo y servicio de configuración
area: sql + core
estado: finalizada
plan: docs/superpowers/plans/2026-12-04-backups-config.md
spec: docs/superpowers/specs/2026-12-04-backups-config.md
fuente: docs/tasks/sprint-20-backups/README.md
---

**Objetivo:** Existe `public.backup_runs` con RLS y las siete claves de configuración (seis
`backups.*` y `instance.maintenance_mode`) en el catálogo y en la semilla, y la lógica pura que decide
«toca» y traduce la retención a `restic forget`.

**Estado (2026-12-05):** implementado y en test. Migración `0044`, catálogo (7 categorías, 29
claves; `hourly_mode` decidido el 2026-12-05), `packages/core/src/backups/{types,schedule,retention,service}.ts`, RLS en
`packages/db-tests/src/rls/backups.test.ts` (admin lee; miembro 0 filas; anon sin grant; un solo run
`running`). Evidencia: `@027apps/core` 706 tests en verde, `db-tests` de catálogo/API/RLS backups en
verde (25), `pnpm tsc` y `pnpm lint` limpios. Nota: `db-tests` completo arrastra fallos de la base
local con módulos instalados y `SUPABASE_URL` sin exportar; no son de esta tarea.

**Cierre (2026-12-06):** aceptada por el propietario en staging, promovida a producción y con la auditoría de seguridad aplicada.

**Ficheros:** `supabase/migrations/0044_backups.sql` · `packages/core/src/settings/catalog.ts` ·
`packages/core/src/backups/{types,schedule,retention,service}.ts` y sus tests ·
`packages/db-tests/src/rls/backups.test.ts`

**Hecho cuando:** el test de deriva catálogo↔semilla pasa con las siete claves nuevas, RLS impide
leer a un miembro y escribir por PostgREST, y los casos de hora, DST y retención están en verde.
