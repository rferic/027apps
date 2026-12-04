---
id: sprint-19-task-13
titulo: Planificación y vencimiento de tareas puntuales
area: módulo todo + panel + app
estado: finalizada
plan: docs/superpowers/plans/2026-11-29-todo-planning.md
spec: docs/superpowers/specs/2026-11-29-todo-planning.md
fuente: docs/tasks/sprint-19-todo/README.md
---

**Objetivo:** Una tarea puntual puede llevar el **día en que se quiere hacer** y el **día límite**,
cada uno con su hora local; la lista ordena por planificación y luego vencimiento, «Planificadas»
filtra, y cada fecha produce un aviso push una sola vez.

**Ficheros:** `packages/todo/{sql/007-planning.sql,manifest.json,src/domain,admin/overview,docs}` ·
`packages/core/src/{modules/jobs.ts,openapi/todo.ts,notifications/catalog.ts}` ·
`apps/admin/src/app/api/v1/todo/**` · `apps/android/**`

**Hecho cuando:** los 10 criterios de aceptación de la parte A de la spec, con `tsc`, tests del
paquete, del panel, del OpenAPI, de i18n, los `db-tests` del módulo (restricciones, orden,
recordatorio único, coincidencia de instantes y DST con `Europe/Madrid`) y el APK de debug en
verde.

**Decisión de arquitectura:** el SQL de un módulo no puede escribir el outbox del Core, así que
`job_due` marca las filas y **devuelve** los avisos (`{ notices: [...] }`); el despachador los
encola en la misma transacción y el tick de `module-jobs` publica lo pendiente. Está documentado en
`docs/ai/module-system.md` y en `docs/flows/cicd.md`.

**Cierre (2026-12-04):** aceptada por el propietario en staging y publicada en v0.23.0–v0.23.1.
