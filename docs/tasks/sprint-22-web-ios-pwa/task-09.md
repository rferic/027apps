---
id: sprint-22-task-09
titulo: NotNow — listas y tareas
area: web
estado: pendiente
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
