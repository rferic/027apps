---
id: sprint-21-task-06
titulo: Módulos
area: app
estado: test · catálogo, detalle, ajustes escalares, tareas y reordenar 2026-12-05 · faltan capturas; admin_screens espera a que el módulo tenga pantallas admin
spec: docs/superpowers/specs/2026-12-05-administracion-en-app.md
---

**Alcance**: catálogo con estado y versión, instalar (fuente y versión, sin subida de ficheros),
activar/desactivar, reordenar, ajustes del módulo desde su descriptor, y tareas del módulo con
ejecución y resultado. Endpoints `/v1/modules` y descendientes. Entradas de pantallas admin del
módulo según `adminScreens` (tarea 03).

**TDD**: instalar un módulo ya instalado muestra el error; desactivar pide confirmación; ejecutar
una tarea muestra el resultado; un módulo sin `adminScreens` no pinta entrada admin.

**DoD**: DoD de Código + capturas.
