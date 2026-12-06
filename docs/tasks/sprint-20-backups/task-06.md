---
id: sprint-20-task-06
titulo: Restaurar a un destino no productivo
area: web + ci
estado: finalizada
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

**Estado (2026-12-05):** implementado y en test. `POST /api/v1/backups/restore` valida el destino
contra `SUPABASE_DB_URL` (host+puerto+base normalizados, sin credenciales), reclama un run `restore`,
cifra la URL con AES-256-GCM (slot `backup_restore.target_url`) y la guarda; el job la lee **una vez**
en `GET /api/v1/maintenance/backups/{id}/target`, que la pone a `NULL` en la misma petición. El job
restaura, cuenta filas por tabla y reporta `target_counts`; el endpoint de fin calcula
`source_counts` y la página muestra el diff marcando en rojo >5%. El formulario exige el snapshot y
enlaza a activar mantenimiento antes. Evidencia: 1478 admin (cifrado, mismo destino, slot ajeno,
clave ausente), tsc/lint/i18n en verde. **Pendiente**: una base destino real y el PAT para probar el
flujo completo; no se persiste ni se registra la URL.

**Corrección tras verificación (2026-12-05):** el workflow y el runbook llamaban a `restore.sh`
sin `--yes`, y el script se niega a escribir en cualquier host no local: toda restauración real
habría fallado. Añadido `--yes` en ambos. El destino falla cerrado si falta `SUPABASE_DB_URL` (no se
puede demostrar que no es producción), la normalización quita el punto final del host, la lectura
del destino es un único `UPDATE ... RETURNING NULL` (dos GET concurrentes no lo reciben), el
cifrado se borra si el dispatch falla, y los recuentos usan `count(*)` exacto en vez de `n_live_tup`.

**Auditoría de seguridad (2026-12-05):** el guard comparaba `host:puerto/base` y la misma base tiene
tres alias (directa, session pooler 5432 y transaction pooler 6543), así que producción podía pasar
en un preview. Ahora compara el *ref* de Supabase (`supabaseProjectRef`) contra los refs de
`SUPABASE_DB_URL`, `NEXT_PUBLIC_SUPABASE_URL` y `BACKUP_PROTECTED_REFS`. El cifrado se borra al
terminar o marcar stale el run, y la lectura exige `status='running'`; las rutas del panel exigen
sesión (una API key no restaura); y `run_id` ya no se interpola en un `run:` del workflow. Tests:
11 de servicio (incluye el borrado del destino) y 9 de normalización/cifrado/refs.

**Cierre (2026-12-06):** aceptada por el propietario en staging, promovida a producción y con la auditoría de seguridad aplicada.
