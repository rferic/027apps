---
id: sprint-20-task-03
titulo: Tick, claim y ejecución programada
area: web + ci
estado: pendiente
plan: docs/superpowers/plans/2026-12-04-backups-config.md
spec: docs/superpowers/specs/2026-12-04-backups-config.md
fuente: docs/tasks/sprint-20-backups/README.md
---

**Objetivo:** El backup corre solo cuando toca, una vez por intervalo y sin duplicarse: endpoint de
decisión con claim transaccional, workflow cada 15 minutos y reporte final al historial.

**Ficheros:** `apps/admin/src/app/api/v1/maintenance/backup/route.ts` ·
`apps/admin/src/app/api/v1/maintenance/backups/[id]/route.ts` · `packages/core/src/backups/service.ts` ·
`.github/workflows/backup.yml` · `scripts/backup/backup.sh`

**Hecho cuando:** dos ticks en la misma hora producen un run, un run colgado no bloquea el
siguiente, y una fila real pasa de `running` a `success` con snapshot, tamaño y versión de esquema.
