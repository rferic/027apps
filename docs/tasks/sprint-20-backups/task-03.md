---
id: sprint-20-task-03
titulo: Tick, claim y ejecución programada
area: web + ci
estado: finalizada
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

**Estado (2026-12-05):** implementado y en test. Endpoints `GET /api/v1/maintenance/backup` y
`POST /api/v1/maintenance/backups/{id}` con token en tiempo constante; `loadBackupConfig` lee y
revalida el catálogo; el claim usa `ON CONFLICT DO NOTHING` (un segundo tick dentro de la hora no
aborta la transacción) y marca `failed` un run colgado de más de 40 min. `backup.yml` pasa a
`*/15`, decide contra el panel, pasa `KEEP_*` al script y reporta el resultado; `backup.sh` acepta
`KEEP_*` y escribe un JSON opcional de resultado, conservando 7/4/12 sin variables. Evidencia:
core 734, admin 1463, db-tests de servicio/RLS/catálogo 31 (6 nuevos del claim), tsc/lint/i18n en
verde. **Pendiente de despliegue** la prueba real staging→fila `success` (el endpoint nuevo no está
en producción hasta mergear); no es un fallo del código.

**Cierre (2026-12-06):** aceptada por el propietario en staging, promovida a producción y con la auditoría de seguridad aplicada.

**Corrección tras verificación (2026-12-05):** `restic snapshots --latest 1` sin `--path` devuelve
una entrada por *path* histórico y `.[0]` es la más antigua, así que el reporte habría guardado un
snapshot viejo. `backup.sh` filtra con `--path "$dump"` (el path único de este run); el reporte
responde `204` como dice la spec y el workflow falla el job si el reporte no llega. Añadidos los
tests de regresión del claim (manual vs tick sin abortar la transacción, 39 min no es stale,
`finishRun` desconocido no crea fila).
