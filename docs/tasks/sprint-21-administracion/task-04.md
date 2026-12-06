---
id: sprint-21-task-04
titulo: Personas y roles
area: app
estado: finalizada 2026-12-06 · personas, roles, activación y purga con capturas reales
spec: docs/superpowers/specs/2026-12-05-administracion-en-app.md
---

**Alcance**: lista de personas con búsqueda y filtros (rol, estado, categoría), ficha con perfil,
cambio de rol, activación y purga/restauración con confirmación escrita. Endpoints `/v1/users` y
`/v1/users/[id]` (+ `purge`, `restore`).

**TDD**: lista vacía, búsqueda sin resultados, cambio de rol de `user` a `admin` visible al
refrescar, purga exige el nombre exacto, `403` en estado «sin permiso». Accesibilidad: objetivos de
48 dp y etiquetas.

**DoD**: DoD de Código + capturas en claro y oscuro.
