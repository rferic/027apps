---
id: sprint-20-task-04
titulo: Panel de estado, historial y acciones
area: web
estado: finalizada
plan: docs/superpowers/plans/2026-12-04-backups-config.md
spec: docs/superpowers/specs/2026-12-04-backups-config.md
fuente: docs/tasks/sprint-20-backups/README.md
---

**Objetivo:** `/panel/backups` muestra el último backup, la edad del simulacro, el espacio usado y el
historial con versión de esquema, y permite *Backup ahora* y *Probar credenciales*.

**Ficheros:** `apps/admin/src/app/(panel)/panel/backups/{page.tsx,actions.ts,loading.tsx,page.test.tsx}` ·
`apps/admin/src/lib/backups.ts` · `apps/admin/src/lib/github-dispatch.ts` ·
`apps/admin/src/app/api/v1/backups/{route.ts,run/route.ts,verify/route.ts}` ·
`apps/admin/src/components/panel-nav.tsx` · `packages/i18n/src/dictionary.ts`

**Hecho cuando:** la página se ve con datos reales de staging, el disparo sin token devuelve un
error tipado y no un 500, un segundo backup en curso responde `409` y `pnpm i18n:check` pasa en los
nueve idiomas.

**Estado (2026-12-05):** implementado y en test. `/panel/backups` con resumen (última copia,
antigüedad del simulacro con badge, mantenimiento, número de runs), tabla con esquema/tamaño/duración
y acciones *Copiar ahora* y *Probar credenciales*. `dispatchWorkflow` devuelve códigos tipados
(`not_configured`, `dispatch_failed`) y nunca filtra el PAT; el claim manual responde 409 sin crear
fila; un fallo de dispatch marca el run como `failed`. `GET /api/v1/backups`, `POST
/api/v1/backups/{run,verify}` y el workflow acepta `run_id`/`retention`/`verify` para los disparos
manuales. Evidencia: admin 1471, core 734, db-tests 31, tsc/lint/i18n en verde. **Pendiente**: el
`GITHUB_DISPATCH_TOKEN` (gate del propietario) y desplegar para probar el disparo real; sin token la
UI muestra el aviso tipado, que es lo verificable en local.

**Cierre (2026-12-06):** aceptada por el propietario en staging, promovida a producción y con la auditoría de seguridad aplicada.
