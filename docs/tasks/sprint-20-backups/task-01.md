---
id: sprint-20-task-01
titulo: Esquema, catálogo y servicio de configuración
area: sql + core
estado: pendiente
plan: docs/superpowers/plans/2026-12-04-backups-config.md
spec: docs/superpowers/specs/2026-12-04-backups-config.md
fuente: docs/tasks/sprint-20-backups/README.md
---

**Objetivo:** Existe `public.backup_runs` con RLS y las siete claves de configuración (seis
`backups.*` y `instance.maintenance_mode`) en el catálogo y en la semilla, y la lógica pura que decide
«toca» y traduce la retención a `restic forget`.

**Ficheros:** `supabase/migrations/0044_backups.sql` · `packages/core/src/settings/catalog.ts` ·
`packages/core/src/backups/{types,schedule,retention,service}.ts` y sus tests ·
`packages/db-tests/src/rls/backups.test.ts`

**Hecho cuando:** el test de deriva catálogo↔semilla pasa con las siete claves nuevas, RLS impide
leer a un miembro y escribir por PostgREST, y los casos de hora, DST y retención están en verde.
