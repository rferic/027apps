---
id: sprint-21-task-12
titulo: Seguridad, auditoría y cierre
area: app + core
estado: pendiente
spec: docs/superpowers/specs/2026-12-05-administracion-en-app.md
---

**Alcance**: matriz rol × endpoint con `403 insufficient_scope` para `user` en todo lo de
administración; auditoría de secretos en la app (ninguna clave `027_svc_`, ninguna clave de
servicio de Supabase); revisión de superficie (cada función del panel con entrada en la app o
motivo escrito); documentación e índice de sprints.

**TDD**: los tests de la matriz corren en CI; la auditoría falla el build si aparece un patrón de
clave de servicio.

**DoD**: DoD de Código + auditoría de seguridad obligatoria + `pnpm lint && pnpm tsc && pnpm test &&
pnpm build` en verde.
