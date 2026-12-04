---
id: sprint-20-task-07
titulo: Runbook, segunda copia y documentación
area: core + docs
estado: pendiente
plan: docs/superpowers/plans/2026-12-04-backups-config.md
spec: docs/superpowers/specs/2026-12-04-backups-config.md
fuente: docs/tasks/sprint-20-backups/README.md
---

**Objetivo:** El panel genera el runbook con el snapshot ya rellenado y sin secretos, y el repositorio
tiene una copia semanal en un segundo proveedor; la documentación deja de aceptar el punto único.

**Ficheros:** `packages/core/src/backups/runbook.ts` + test ·
`apps/admin/src/app/api/v1/backups/[id]/runbook/route.ts` · `.github/workflows/backup.yml` ·
`docs/infrastructure.md` · `docs/flows/cicd.md`

**Hecho cuando:** el markdown generado se pega en una terminal y restaura, `restic snapshots --repo2`
lista la copia semanal, y §4, §5 y §8 de infraestructura describen lo que hay.
