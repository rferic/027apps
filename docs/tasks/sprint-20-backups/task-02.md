---
id: sprint-20-task-02
titulo: Modo mantenimiento
area: core + web
estado: pendiente
plan: docs/superpowers/plans/2026-12-04-backups-config.md
spec: docs/superpowers/specs/2026-12-04-backups-config.md
fuente: docs/tasks/sprint-20-backups/README.md
---

**Objetivo:** Con `instance.maintenance_mode` activo, toda escritura de producto responde
`503 { code: 'maintenance' }` y la lectura sigue sirviendo; el cron y el login quedan exentos.

**Ficheros:** `packages/core/src/api/door.ts` · `packages/core/src/api/door.test.ts` ·
`apps/admin/src/app/(panel)/panel/settings/[section]/page.tsx`

**Hecho cuando:** los cuatro casos del plan pasan (POST bloqueado, GET servido, cron exento, login
exento) y el panel avisa del modo activo, editable solo por `super_admin`.
