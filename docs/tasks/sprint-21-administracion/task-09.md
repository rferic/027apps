---
id: sprint-21-task-09
titulo: Copias
area: app
estado: pendiente
spec: docs/superpowers/specs/2026-12-05-administracion-en-app.md
---

**Alcance**: estado del motor, historial con versión de esquema, «Backup ahora», simulacro,
probar credenciales y preparar restauración a un destino no productivo. **Sin restaurar
producción** (D2). Endpoints del sprint 20.

**TDD**: lanzar un backup lo deja en el historial; el simulacro caducado muestra badge; preparar
restauración exige confirmación y no toca producción; `403` en «sin permiso».

**Dependencia**: endpoints del sprint 20 en `main`. Si no están, la tarea queda parcial y el sprint
continúa.
