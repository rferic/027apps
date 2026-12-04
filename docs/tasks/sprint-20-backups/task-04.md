---
id: sprint-20-task-04
titulo: Panel de estado, historial y acciones
area: web
estado: pendiente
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
