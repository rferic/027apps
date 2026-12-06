---
id: sprint-21-task-05
titulo: Invitaciones
area: app
estado: test · código y tests en verde 2026-12-05 · faltan capturas
spec: docs/superpowers/specs/2026-12-05-administracion-en-app.md
---

**Alcance**: lista con estado y caducidad, crear invitación por pasos (email, rol, módulos y
caducidad), reenviar, renovar, copiar enlace y revocar. Endpoints `/v1/invitations` y sus acciones.

**TDD**: crear invitación inválida muestra el error del servidor; reenviar actualiza el estado;
el enlace se copia y se comparte; revocada deja de aparecer como activa; `403` en «sin permiso».

**DoD**: DoD de Código + capturas.
