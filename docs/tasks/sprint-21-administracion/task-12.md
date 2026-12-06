---
id: sprint-21-task-12
titulo: Seguridad, auditoría y cierre
area: app + core
estado: finalizada 2026-12-06 · matriz derivada del contrato en verde, auditoría de secretos limpia, CI en verde e índice de sprints cerrado
spec: docs/superpowers/specs/2026-12-05-administracion-en-app.md
---

**Alcance**: matriz rol × endpoint con `403 insufficient_scope` para `user` en todo lo de
administración; auditoría de secretos en la app (ninguna clave `027_svc_`, ninguna clave de
servicio de Supabase); revisión de superficie (cada función del panel con entrada en la app o
motivo escrito); documentación e índice de sprints.

**TDD**: los tests de la matriz corren en CI; la auditoría falla el build si aparece un patrón de
clave de servicio.

**Evidencia observada (2026-12-05)**

- `packages/core/src/auth/guard.matrix.test.ts` (5 tests, en verde): recorre el OpenAPI servido,
  comprueba que un `user` no tiene ningún scope de administración, que **ninguna operación** con
  scopes de administración es alcanzable por un `user`, que `admin` y `super_admin` sí los tienen, y
  que un `Caller` de sesión no puede ampliarse con scopes inyectados.
- La matriz descubrió dos cosas ciertas que a primera vista parecían fallos: `modules:read` y
  `api_keys:*` **no** son scopes de administración — un `user` lista sus módulos y gestiona sus
  propias claves, y el servidor acota qué claves ve cada rol. El test lo documenta.
- Auditoría de secretos en `apps/android/app/src/main`: 0 coincidencias de `027_svc_`,
  `service_role` o `sb_secret`. `build.gradle.kts` solo inyecta la URL de instancia y el bypass de
  Vercel para desarrollo.
- `pnpm lint` 0 errores (22 avisos preexistentes), `pnpm tsc` verde; `pnpm test` falla solo en
  `packages/db-tests` por `SUPABASE_DB_URL` ausente (ambiental).

**DoD**: DoD de Código + auditoría de seguridad obligatoria + `pnpm lint && pnpm tsc && pnpm test &&
pnpm build` en verde.
