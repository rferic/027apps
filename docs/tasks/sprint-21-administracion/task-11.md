---
id: sprint-21-task-11
titulo: Inicio, peticiones y salud
area: app + core
estado: pendiente
spec: docs/superpowers/specs/2026-12-05-administracion-en-app.md
---

**Alcance**: pantalla de inicio de Administración con salud (versión, jobs, mantenimiento) y el
registro de peticiones paginado con filtros, solo lectura. Endpoints `/v1/maintenance/status`,
`/v1/instance` y el registro creado en la tarea 03.

**TDD**: el inicio muestra el estado real; una petición fallida aparece en el registro; filtros y
paginación conservan el estado; `403` en «sin permiso».

**DoD**: DoD de Código + capturas.
