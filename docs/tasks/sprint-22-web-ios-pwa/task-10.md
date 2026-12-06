---
id: sprint-22-task-10
titulo: NotNow — peticiones y powers
area: web
estado: pendiente
spec: docs/superpowers/specs/2026-12-06-web-ios-pwa-design.md
plan: docs/superpowers/plans/2026-12-06-web-ios-pwa.md
fuente: docs/tasks/sprint-22-web-ios-pwa/README.md
---

**Objetivo:** cerrar la paridad de NotNow: peticiones de tareas y el ciclo de powers y temporadas.

**Ficheros:** `apps/admin/src/app/app/todo/[id]/requests/page.tsx` ·
`apps/admin/src/app/app/todo/[id]/power/page.tsx` ·
`apps/admin/src/app/app/todo/[id]/seasons/page.tsx` ·
`apps/admin/src/components/app/todo/requests/`.

**Alcance:** crear petición, aceptar o rechazar con el estado visible para quien la pidió, powers
con su pantalla de resultados y temporadas con apertura y cierre.

**TDD:** aceptar una petición crea la tarea asignada; rechazarla no la crea y avisa; una temporada
cerrada no admite cambios; quien no es miembro no ve peticiones.

**Hecho cuando:** el mismo ciclo hecho en la web y en la app produce los mismos estados y las mismas
notificaciones internas.
