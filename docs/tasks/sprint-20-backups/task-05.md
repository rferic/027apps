---
id: sprint-20-task-05
titulo: Simulacro programado y desde el panel
area: ci + web
estado: finalizada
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

**Estado (2026-12-05):** implementado y en test. `restore-drill.yml` corre trimestral (1 de
enero/abril/julio/octubre, 05:00) y desde el panel; reclama una fila `drill` antes de restaurar
(`POST /api/v1/maintenance/backups/drill`, cron) o usa la que reclamó el panel
(`POST /api/v1/backups/drill` con `snapshot` validado) y reporta `status` al terminar con
`if: always()`. La cabecera de `/panel/backups` muestra la edad del último simulacro correcto y
badge `Stale` al superar `backups.drill_stale_days`; un simulacro `failed` no cuenta. Evidencia:
admin 1473 (tests de edad 91/89/exacta/never), core 734, db-tests 31, tsc/lint/i18n en verde.
**Pendiente**: `APP_URL_PRODUCTION` + `CRON_SECRET_PRODUCTION` y desplegar para ver una fila real.

**Cierre (2026-12-06):** aceptada por el propietario en staging, promovida a producción y con la auditoría de seguridad aplicada.
