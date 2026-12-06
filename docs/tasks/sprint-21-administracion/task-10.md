---
id: sprint-21-task-10
titulo: Ajustes de la instancia
area: app
estado: finalizada 2026-12-06 · seis secciones con su rol y edición por tipo, con capturas reales
spec: docs/superpowers/specs/2026-12-05-administracion-en-app.md
---

**Alcance**: las seis secciones (`instance`, `localization`, `security`, `notifications`,
`rate-limits`, `invitations`) con su rol mínimo; `security` solo `super_admin`; edición por pasos y
validación del servidor. Endpoints `/v1/settings` y `/v1/settings/[category]/[key]`.

**TDD**: un `admin` no ve `security` y recibe `403` si la llama; un valor inválido muestra el error
del servidor; el cambio se refleja al refrescar; los valores sensibles nunca se muestran completos.

**DoD**: DoD de Código + capturas.
