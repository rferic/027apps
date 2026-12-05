---
id: sprint-21-administracion
titulo: Administración completa del panel desde la app Android
area: app + core
estado: en curso 2026-12-05 · mockup aprobado · 02, 03, 04, 05, 08, 10, 11 y 13 en test · 06 y 07 completadas salvo capturas · 09 bloqueada por el sprint 20
spec: docs/superpowers/specs/2026-12-05-administracion-en-app.md
plan: docs/superpowers/plans/2026-12-05-administracion-en-app.md
---

# Sprint 21 — Administración en la app

El panel de administración se gestiona hoy solo por web. Este sprint lleva **todas** las funciones
del panel a una sección **Administración** de la app Android, visible solo para `admin` y
`super_admin`, sin retirar el panel web.

El panel y la app pasan a ser **dos clientes del mismo contrato** (`/api/v1`). La seguridad no se
basa en ocultar pantallas: el servidor resuelve el rol y los scopes (`caller.ts` + `guard.ts`), y un
`user` recibe `403` en cualquier endpoint de administración. La app nunca transporta una clave de
servicio.

## Puerta

- [x] **Mockup aprobado** (2026-12-05; arranque pedido por el propietario ese día) (`docs/mockups/sprint-21-administracion/`). Sin esto no se escribe
      Compose. Es la misma regla que la spec del acceso Android de 2026-11-12.
- [ ] Endpoints de copias del sprint 20 en `main` para la tarea 09 (si no, la 09 va parcial).

## Tareas

| # | Tarea | Área | Entregable | Depende |
|---|---|---|---|---|
| 01 | [Mockup navegable y aprobación](task-01.md) | docs | `docs/mockups/sprint-21-administracion/` con las pantallas en marcos de 390 px | — |
| 02 | [Cimiento de Administración](task-02.md) | app | Entrada en Ajustes, guard por rol desde `/v1/me`, navegación, estados | 01 |
| 03 | [Contrato y huecos de API](task-03.md) | core | Auditoría de `Server Actions`, endpoint de peticiones, manifiesto de pantallas admin de módulo | — |
| 04 | [Personas y roles](task-04.md) | app | Lista, ficha, rol, estado, purga y restauración | 02, 03 |
| 05 | [Invitaciones](task-05.md) | app | Crear, reenviar, renovar, enlace, revocar | 02, 03 |
| 06 | [Módulos](task-06.md) | app | Catálogo, instalar, activar, orden, ajustes y tareas del módulo | 02, 03 |
| 07 | [Accesos y categorías](task-07.md) | app | Acceso por usuario, grants por módulo, categorías | 02, 03 |
| 08 | [Claves API](task-08.md) | app | Lista, crear con scopes y caducidad, editar, revocar | 02, 03 |
| 09 | [Copias](task-09.md) | app | Estado, historial, backup ahora, simulacro, preparar restauración | 02, 03, sprint 20 |
| 10 | [Ajustes de la instancia](task-10.md) | app | Las 6 secciones con su rol mínimo; `security` solo `super_admin` | 02, 03 |
| 11 | [Inicio y peticiones](task-11.md) | app | Estado del mantenimiento y peticiones de invitación con aprobar/rechazar | 02 |
| 12 | [Seguridad, auditoría y cierre](task-12.md) | app + core | Tests de `403` por rol, auditoría de secretos, docs, cierre | 04–11, 13 |
| 13 | [Landing y documentación pública](task-13.md) | web + docs | `#panel` y la tabla de capacidades dejan de mentir | 04–11 |

Orden: 01 → 02 y 03 en paralelo → 04, 05, 06, 07 (paralelizables por pantallas) → 08, 09, 10, 11 →
13 → 12.

### Estado a 2026-12-05

| Tarea | Estado | Evidencia |
|---|---|---|
| 01 | finalizada | mockup aprobado por el propietario; commit `52dac436` |
| 02, 04, 05, 06, 07, 08, 10, 11 | `test` | código y tests en verde; commit por tarea; faltan capturas en claro/oscuro |
| 03 | `test` | auditoría de Server Actions, `admin_screens`, allowlist de scopes |
| 13 | `test` | landing y tabla de capacidades; el APK del cierre debe incluir la sección |
| 09 | **bloqueada** | el sprint 20 no ha publicado sus endpoints de copias en `main` |
| 12 | pendiente | cierre: matriz rol × endpoint, auditoría de secretos, docs, índice |

**Landing:** el sprint 21 cambia lo que la app puede hacer, y la landing lo afirma por escrito
(sección `#panel` y tabla `App · Panel · Estado`). La tarea 13 lo corrige con la regla del cierre del
sprint 19: solo se actualiza lo que se ha entregado y verificado; lo que quede para el 22 sigue en
`planned`.


## Decisiones del propietario (2026-12-05)

- **Todo el panel**, sin subconjunto: lo que se puede hacer en el panel se hace en la app.
- **Sección propia** «Administración», visible y accesible solo por `admin` y `super_admin`.
- **Sin token de panel en el cliente**: la app usa el JWT del propio usuario y el servidor decide.
- **Mockup obligatorio** dentro del sprint, antes de código.
- **El panel web se queda.** No se retira nada.
