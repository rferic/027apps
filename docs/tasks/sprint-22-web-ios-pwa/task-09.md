---
id: sprint-22-task-09
titulo: NotNow — listas y tareas
area: web
estado: test 2026-12-07 · verificado por el coordinador (25 tests propios); pendiente iPhone real y auditoría de seguridad
spec: docs/superpowers/specs/2026-12-06-web-ios-pwa-design.md
plan: docs/superpowers/plans/2026-12-06-web-ios-pwa.md
fuente: docs/tasks/sprint-22-web-ios-pwa/README.md
---

**Objetivo:** el uso diario de NotNow desde el móvil: mis tareas y las listas.

**Ficheros:** `apps/admin/src/app/app/todo/page.tsx` · `apps/admin/src/app/app/todo/my/page.tsx` ·
`apps/admin/src/app/app/todo/[id]/page.tsx` · `apps/admin/src/app/app/todo/actions.ts` ·
`apps/admin/src/components/app/todo/`.

**Alcance:** listas (antes grupos), mis tareas asignadas con filtros mínimos y tarjetas compactas,
tarea con crear, editar, reclamar, completar y deshacer; periodicidad diaria y fecha de fin de la
repetición.

**TDD:** completar y deshacer deja el estado correcto; una tarea repetida no duplica la siguiente;
una lista sin tareas muestra vacío; sin sesión no se llega.

**Hecho cuando:** una tarea creada en la web aparece en la app con el mismo vencimiento.

**Verificación del coordinador (2026-12-07):** 25 tests de NotNow (`lib/app`, componentes y las cuatro
rutas) ejecutados a mano en verde. Los datos salen de los mismos proveedores de dependencias que
`/api/v1/todo`, sin `fetch` desde el navegador. Commit `da2b4ca6`.
