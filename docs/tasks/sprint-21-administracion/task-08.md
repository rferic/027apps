---
id: sprint-21-task-08
titulo: Claves API
area: app
estado: finalizada 2026-12-06 · lista, creación con la allowlist del Core, secreto una vez y revocación, con capturas reales
spec: docs/superpowers/specs/2026-12-05-administracion-en-app.md
---

**Alcance**: lista con scopes y caducidad, crear clave con tipo, scopes y expiración, editar y
revocar. La clave completa se muestra **una sola vez** en una hoja que obliga a copiarla. Endpoints
`/v1/api-keys` y `/v1/api-keys/[id]`.

**TDD**: la clave no se puede releer tras cerrar la hoja; crear sin scopes válidos falla; revocar
pide confirmación; el rol `admin` no puede emitir una clave de servicio (solo `super_admin`).

**DoD**: DoD de Código + checklist de seguridad.
