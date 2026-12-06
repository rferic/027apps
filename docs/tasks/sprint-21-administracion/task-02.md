---
id: sprint-21-task-02
titulo: Cimiento de la sección Administración
area: app
estado: finalizada 2026-12-06 · Administración en Ajustes con guard por rol, navegación, estados y capturas reales
spec: docs/superpowers/specs/2026-12-05-administracion-en-app.md
---

**Alcance**: entrada «Administración» en Ajustes, visible solo si `/v1/me` devuelve `admin` o
`super_admin`; navegación interna por secciones; un `ViewModel` por sección; estados de carga
(esqueleto), vacío con acción, error con reintento y **sin permiso** con explicación; componente
común de confirmación destructiva con el nombre escrito a mano; i18n en los 9 idiomas.

**TDD**: el rol `user` no ve la entrada; el rol `admin` sí; un `403` del servidor se traduce a
estado «sin permiso» y no a un crash; la confirmación destructiva exige el nombre exacto.

**DoD**: DoD de Código + capturas en claro y oscuro.
