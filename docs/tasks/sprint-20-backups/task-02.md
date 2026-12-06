---
id: sprint-20-task-02
titulo: Modo mantenimiento
area: core + web
estado: finalizada
plan: docs/superpowers/plans/2026-12-04-backups-config.md
spec: docs/superpowers/specs/2026-12-04-backups-config.md
fuente: docs/tasks/sprint-20-backups/README.md
---

**Objetivo:** Con `instance.maintenance_mode` activo, toda escritura de producto responde
`503 { code: 'maintenance' }` y la lectura sigue sirviendo; el cron y el login quedan exentos.

**Ficheros:** `packages/core/src/api/door.ts` · `packages/core/src/api/door.test.ts` ·
`apps/admin/src/app/(panel)/layout.tsx` (banda) · `apps/admin/src/lib/{api/door,panel-settings,setting-text,settings-sections}.ts` ·
`packages/core/src/errors.ts` (código `maintenance`)

**Hecho cuando:** los cuatro casos del plan pasan (POST bloqueado, GET servido, cron exento, login
exento) y el panel avisa del modo activo, editable solo por `super_admin`.

**Estado (2026-12-05):** implementado y en test. El door bloquea métodos no seguros con
`503 maintenance` después de auth y rate limit (un POST anónimo no se convierte en lectura extra de
BD), deja pasar `GET/HEAD/OPTIONS`, exime `/api/v1/maintenance/*` y el PATCH que cambia
`instance.maintenance_mode` (single o batch de solo esa clave), para que la instancia restaurada
pueda salir del modo. Banda en el layout del panel; el catálogo ya lo marca `superAdminOnly` y la
sección `backups` aparece en `/panel/settings`. Evidencia: `door.test.ts` 62 casos (6 nuevos de mantenimiento), `maintenance.test.ts` y
`maintenance-auth.test.ts` como regresión, core 712, admin 1459, `tsc` y `lint` limpios, `i18n:check` 1214 claves.

**Cierre (2026-12-06):** aceptada por el propietario en staging, promovida a producción y con la auditoría de seguridad aplicada.
