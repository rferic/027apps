---
id: sprint-21-task-11
titulo: Inicio, peticiones y salud
area: app + core
estado: parcial 2026-12-06 · inicio (versión, personas, módulos, peticiones) y peticiones de invitación con capturas reales; `maintenance/status` no se pinta porque el contrato no declara su forma (decisión escrita en `AdminHomeScreen`)
spec: docs/superpowers/specs/2026-12-05-administracion-en-app.md
---

**Alcance**: pantalla de inicio de Administración con salud (versión, jobs, mantenimiento) y las
**peticiones de invitación** con su estado y las acciones aprobar/rechazar. Endpoints
`/v1/maintenance/status`, `/v1/instance` y `/v1/invitation-requests` (+ `approve`, `reject`), que
ya existen.

**TDD**: el inicio muestra el estado real; una petición pendiente se aprueba y cambia de estado; una rechazada deja de estar pendiente; `403` en «sin permiso».

**DoD**: DoD de Código + capturas.
