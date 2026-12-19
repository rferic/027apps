---
id: sprint-21-administracion
titulo: Administración completa del panel desde la app Android
area: app + core
estado: cerrada 2026-12-06 · 12/13 finalizadas · 11 parcial (maintenance/status sin tipar) · promovida a producción (PR #274, merge 48aa4691) · tag v0.24.0 con el APK publicado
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
- [x] Endpoints de copias del sprint 20 en `main` para la tarea 09 (promovidos en #260 el 2026-12-06).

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

### Estado final (2026-12-06)

| Tarea | Estado | Evidencia |
|---|---|---|
| 01 | finalizada | mockup aprobado por el propietario; commit `52dac436` |
| 02–10, 12 | finalizada | código, tests en verde y capturas reales del emulador en claro/oscuro; commit por tarea |
| 03 | finalizada | auditoría de Server Actions, `admin_screens`, allowlist de scopes y registro de peticiones en OpenAPI |
| 09 | finalizada | contra el contrato de copias del sprint 20, ya en `main` (#260); capturas de estado, historial y ajustes |
| 11 | parcial | inicio y peticiones hechas; `maintenance/status` no se pinta porque el contrato no declara su forma |
| 13 | finalizada | copy y tabla publicadas en producción con capturas reales; APK 0.24.0 en el release `v0.24.0` y `/download/android` sirviendo 0.24.0 |
| 12 | finalizada | matriz de autorización (5 tests), auditoría de secretos limpia, lint/tsc/test/build y CI en verde |

### Evidencia global del sprint (2026-12-05)

- `pnpm lint` → 0 errores (22 avisos preexistentes). `pnpm tsc` → verde.
  `pnpm --filter admin build` → build de producción OK.
- `pnpm test` → i18n 26, core 691, owe-no 26, todo 61, admin 1458 en verde; `packages/db-tests` falla
  por `SUPABASE_DB_URL` ausente (ambiental, anterior al sprint).
- `pnpm check:openapi` → 157/157 operaciones. `pnpm i18n:check` → 1199 cadenas, 9 idiomas.
- Android: `./gradlew :app:testDebugUnitTest` → 273 tests, 0 fallos;
  `./gradlew :app:assembleDebug` → APK debug generado.
- **Lo que no está probado**: ninguna pantalla se ha renderizado en un dispositivo ni emulador. La
  verificación es compilación, tests de lógica y build; las capturas del DoD siguen pendientes.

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

## Cierre (2026-12-06)

Primera promoción con el PR [#264](https://github.com/rferic/027apps/pull/264) (`staging → main`,
merge commit `b48cd34d`), retirada el mismo día en el PR
[#268](https://github.com/rferic/027apps/pull/268) hasta verificar el APK. Los hallazgos se
arreglaron en #266, #270, #271 y #272 y el sprint volvió a producción con el PR
[#274](https://github.com/rferic/027apps/pull/274) (merge commit `48aa4691`), ya con el
`versionName` 0.24.0.

**Evidencia**

- CI de staging en `7366320b` (run [47678768043](https://github.com/rferic/027apps/actions/runs/47678768043)):
  `admin`, `android`, `supabase`, `ai-docs` y `guard-secrets` en verde; `commitlint` y `release`
  omitidos por el evento.
- PR de promoción #264: `admin`, `android`, `supabase`, `ai-docs`, `guard-secrets` y `commitlint`
  en verde, más el deploy de Vercel; merge commit `b48cd34d`.
- PR de promoción #274 (`48aa4691`): `admin`, `android`, `supabase`, `ai-docs`, `guard-secrets`,
  `commitlint` y Vercel en verde.
- Release [`v0.24.0`](https://github.com/rferic/027apps/releases/tag/v0.24.0) publicado el
  2026-12-06 sobre `main`, con `027apps-v0.24.0.apk` firmado por el CI (Environment `release`;
  sha256 `61f1aa56…`).
- `/download/android` sirve ese mismo APK: descargado el 2026-12-06, 19 254 011 bytes y sha256
  `61f1aa56…`, idéntico al asset del release; `content-disposition: 027apps-v0.24.0.apk`.
- Producción: `/` y `/self-host` responden 200 con las capturas reales de la app
  (`/showcase/admin-*.png`).
- Android: 273 tests unitarios y `assembleDebug` en verde; capturas reales del emulador en claro y
  oscuro (`docs/mockups/sprint-21-administracion/captures-real/`) con la sección Administración
  completa.
- El volcado `apps/android/.kotlin/errors/*.log` que se coló en el squash se retiró en el PR de
  promoción y `apps/android/.kotlin/` quedó ignorado.

**Aceptación y seguridad**

- [Aceptación funcional en la app](../../qa/sprint-21-app-acceptance.md): emuladores, una sesión
  `super_admin` y una `user` real, los defectos encontrados y su arreglo.
- [Matriz de autorización](../../security/authorization-matrix.md): `pnpm qa:authz` recorre las 56
  operaciones de administración con `user`, `admin` y `super_admin`.

**Excepciones registradas (no trabajo terminado)**

- **11 parcial — `maintenance/status`.** Inicio pinta versión, personas, módulos y peticiones; el
  estado de mantenimiento no se pinta porque `GET /maintenance/status` no declara la forma de su
  respuesta (arrays polimórficos). La decisión está escrita en `AdminHomeScreen.kt`; se añade cuando
  el contrato la tipe.

## Seguimiento — bloque IA en la app (0.26.31)

La sección **Administración → IA** (`AdminSection.AI`, clave `ai`, visible para `admin` y
`super_admin`) cierra la paridad con las pantallas de IA que el panel añadió después del sprint 21:

- **Conectores** (`/api/v1/settings/ai/connectors` y `/{id}`): lista activa con logo oficial del
  proveedor, estado (`Activo`, `Sin saldo`, `Error`), estado de la clave (`Clave OK` /
  `Clave ilegible`), insignia «En uso», últimos 4 caracteres enmascarados, gasto mensual frente al
  tope y resultado de la última prueba; acciones Probar, Editar y Archivar (confirmación, rechazo
  del primario sin respaldo y aviso de historial conservado), sección de archivados con Restaurar
  y formulario de alta/edición (proveedor, nombre, clave de solo escritura, tope mensual, moneda
  y confirmación de retención cero al crear). La clave nunca se muestra ni se registra.
- **Uso** (solo lectura, `GET /api/v1/settings/ai/usage`): totales del mes por conector y por
  módulo, listado paginado de llamadas con filtros simples de conector, módulo y resultado, y
  carga incremental; solo metadatos, nunca contenido ni claves.
- El estado de cada bloque (carga, vacío, denegado, error) sigue el patrón del resto de
  Administración y los mensajes de error pasan por `adminMessage`.
