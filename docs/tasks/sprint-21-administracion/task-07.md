---
id: sprint-21-task-07
titulo: Accesos y categorías
area: app
estado: test · categorías, acceso por persona y concesión por módulo en verde 2026-12-05 · faltan capturas y miembros/módulos de una categoría
spec: docs/superpowers/specs/2026-12-05-administracion-en-app.md
---

**Alcance**: acceso por usuario (módulos activos), grants por módulo y CRUD de categorías con
miembros y módulos. Endpoints `/v1/users/[id]/modules`, `/v1/modules/[key]/grants` y
`/v1/user-categories`.

**TDD**: conceder y retirar acceso se refleja al instante; crear una categoría con módulos la
muestra en la ficha de sus miembros; borrar una categoría pide confirmación; `403` en «sin permiso».

**DoD**: DoD de Código + capturas.
