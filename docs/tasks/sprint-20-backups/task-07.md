---
id: sprint-20-task-07
titulo: Runbook, segunda copia y documentación
area: core + docs
estado: parcial · runbook hecho, 2ª copia pendiente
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

**Estado (2026-12-05):** runbook y documentación hechos; la segunda copia queda **bloqueada**.
`backupRunbook` genera el markdown con el snapshot y el comando de `restore.sh`, sin cadenas ni
valores de entorno; `GET /api/v1/backups/{id}/runbook` lo sirve como `text/markdown` y el botón
*Runbook* lo copia. `docs/infrastructure.md` §4/§5 y `docs/flows/cicd.md` actualizados. Evidencia:
core 736 con el test del runbook, admin 1478, tsc/lint/i18n en verde. **Bloqueo**: `restic copy` a
un segundo bucket necesita que el propietario cree el bucket y sus secretos
(`RESTIC_REPOSITORY_2`, `RESTIC_PASSWORD_2`, `AWS_*_2`), y decidir si ambos repos comparten el par
de claves de R2; sin eso no se puede probar `restic snapshots --repo2` ni quitar el riesgo «pierdo
el bucket, pierdo todo» de §8. No se implementa a ciegas un comando cuyo modelo de credenciales no
está verificado. El comando del runbook lleva `--yes` (verificado: sin él `restore.sh` se niega a
escribir en un host no local).

**Cierre (2026-12-06):** runbook y documentación aceptados; la segunda copia queda como excepción pendiente de que el propietario cree el bucket y sus secretos.
