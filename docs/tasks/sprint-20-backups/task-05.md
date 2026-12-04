---
id: sprint-20-task-05
titulo: Simulacro programado y desde el panel
area: ci + web
estado: pendiente
plan: docs/superpowers/plans/2026-12-04-backups-config.md
spec: docs/superpowers/specs/2026-12-04-backups-config.md
fuente: docs/tasks/sprint-20-backups/README.md
---

**Objetivo:** El simulacro se lanza solo cada trimestre y desde el panel, deja su resultado en el
historial, y la cabecera marca en rojo cuando el último correcto supera el umbral configurado.

**Ficheros:** `.github/workflows/restore-drill.yml` ·
`apps/admin/src/app/api/v1/backups/drill/route.ts` · `apps/admin/src/lib/backups.ts` ·
`packages/core/src/backups/service.ts`

**Hecho cuando:** el `schedule` trimestral deja una fila `drill` visible, un simulacro fallido no
cuenta como último correcto y el badge cambia al cruzar `backups.drill_stale_days`.
