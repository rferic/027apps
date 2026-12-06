---
id: sprint-21-task-07
titulo: Accesos y categorías
area: app
estado: finalizada 2026-12-06 · categorías con miembros, sus módulos y acceso por persona, con capturas reales
spec: docs/superpowers/specs/2026-12-05-administracion-en-app.md
---

**Alcance**: acceso por usuario (módulos activos), grants por módulo y CRUD de categorías con
miembros y módulos. Endpoints `/v1/users/[id]/modules`, `/v1/modules/[key]/grants` y
`/v1/user-categories`.

**TDD**: conceder y retirar acceso se refleja al instante; crear una categoría con módulos la
muestra en la ficha de sus miembros; borrar una categoría pide confirmación; `403` en «sin permiso».

**DoD**: DoD de Código + capturas.
