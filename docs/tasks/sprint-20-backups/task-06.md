---
id: sprint-20-task-06
titulo: Restaurar a un destino no productivo
area: web + ci
estado: pendiente
plan: docs/superpowers/plans/2026-12-04-backups-config.md
spec: docs/superpowers/specs/2026-12-04-backups-config.md
fuente: docs/tasks/sprint-20-backups/README.md
---

**Objetivo:** Se puede restaurar un snapshot en un destino que no es producción, con la URL cifrada y
de un solo uso, y ver el diff de filas por tabla frente a los datos vivos.

**Ficheros:** `apps/admin/src/app/api/v1/backups/restore/route.ts` ·
`apps/admin/src/app/api/v1/maintenance/backups/[id]/target/route.ts` ·
`.github/workflows/restore-target.yml` · `apps/admin/src/app/(panel)/panel/backups/actions.ts` ·
`packages/core/src/backups/service.ts`

**Hecho cuando:** una URL de producción responde `400` sin disparar nada, la URL de destino no queda
en logs, respuestas ni filas tras terminar, y el diff por tabla se ve en la página.
