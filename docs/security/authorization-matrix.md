# Matriz de autorización de la administración (sprint 21)

**Fecha de la medición**: 2026-12-06
**Entorno**: instancia local (`http://localhost:3000`) contra Supabase local (`http://127.0.0.1:54321`).
**Reproducción**: `pnpm qa:authz` (requiere el stack local arriba y el dev server del admin).
**Test**: `scripts/qa-authorization-matrix.mjs`.

## Qué mide

Crea tres sesiones reales en la base **local** (roles `user`, `admin`, `super_admin`), un miembro
desechable y credenciales de máquina, y llama a **todos** los endpoints de administración por HTTP
con la expectativa escrita antes de mirar la respuesta. La expectativa sale del contrato servido
(`docs/api/openapi.json`, campo `x-027-scopes`) y de las reglas de `super_admin` que se aplican
debajo del *door*.

- `user` debe recibir **403 `insufficient_scope`** en todo lo de administración.
- `admin` debe recibir **403** solo donde se exige `super_admin`.
- `super_admin` debe pasar el guard; solo se aceptan reglas de negocio (409) o bloqueos de entorno.

El script falla (exit 1) si:

- un rol sin permiso recibe 200/201/204 (agujero) o un 404 que demuestre que la petición llegó al recurso;
- un rol con permiso es rechazado por el guard;
- se rompe una invariante de contenido (por ejemplo, `settings` con `security.*` visible para un admin).

Solo local: se niega a correr contra un Supabase o un panel que no sea loopback/LAN. Crea y borra
cuentas, instala y desinstala el módulo de pruebas `fixture`, y revoca las claves que crea.

## Leyenda

- `403 insufficient_scope`: el guard rechazó la petición por falta de scope.
- `403 not_available`: la autorización pasó, pero la acción de backup solo existe en un despliegue
  de producción. **No se puede distinguir el éxito funcional en local.**
- `401 unauthorized`: endpoint de cron; no acepta sesiones, solo el secreto de cron.
- `409`: regla de negocio (estado, última super_admin, rol propio, versión de módulo, etc.).
- `404`: el recurso de prueba (UUID ficticio o módulo privado) no existe para ese rol; la
  autorización sí pasó.
- `—`: caso no ejecutado para ese rol (ver notas).

## Matriz por endpoint

Casos: **234**. Fallos: **0**. Endpoints con 2xx donde tocaba 403: **0**.

| Endpoint | user | admin | super_admin | service |
|---|---|---|---|---|
| `POST /api/v1/api-keys` | 201 | 403 insufficient_scope | 201 | — |
| `GET /api/v1/users` | 403 insufficient_scope | 200 | 200 | — |
| `GET /api/v1/users/{id}` | 403 insufficient_scope | 200 | 200 | — |
| `GET /api/v1/users/{id}/modules` | 403 insufficient_scope | 200 | 200 | — |
| `POST /api/v1/users/{id}/modules/todo` | 403 insufficient_scope | 204 | 204 | — |
| `DELETE /api/v1/users/{id}/modules/todo` | 403 insufficient_scope | 204 | 204 | — |
| `GET /api/v1/users/{id}/invitation-grants` | 403 insufficient_scope | 200 | 200 | — |
| `POST /api/v1/users/{id}/invitation-grants` | 403 insufficient_scope | 201 | 201 | — |
| `DELETE /api/v1/users/{id}/invitation-grants/{id}` | 403 insufficient_scope | 204 | 204 | — |
| `PATCH /api/v1/users/{id}` | 403 insufficient_scope | 403 insufficient_scope | 409 conflict | — |
| `DELETE /api/v1/users/{id}` | 403 insufficient_scope | 403 insufficient_scope | 200 | — |
| `POST /api/v1/users/{id}/restore` | 403 insufficient_scope | 403 insufficient_scope | 200 | — |
| `DELETE /api/v1/users/{id}/purge` | 403 insufficient_scope | 403 insufficient_scope | 204 | — |
| `GET /api/v1/invitations` | 403 insufficient_scope | 200 | 200 | — |
| `POST /api/v1/invitations` | 403 insufficient_scope | 201 | 201 | — |
| `GET /api/v1/invitations/{id}` | 403 insufficient_scope | 200 | 200 | — |
| `POST /api/v1/invitations/{id}/link` | 403 insufficient_scope | 200 | 200 | — |
| `POST /api/v1/invitations/{id}/renew` | 403 insufficient_scope | 409 invitation_not_expired | — | — |
| `POST /api/v1/invitations/{id}/resend-email` | 403 insufficient_scope | 200 | — | — |
| `DELETE /api/v1/invitations/{id}` | 403 insufficient_scope | 204 | 204 | — |
| `GET /api/v1/invitation-requests` | 403 insufficient_scope | 200 | 200 | — |
| `POST /api/v1/invitation-requests/{id}/approve` | 403 insufficient_scope | 404 not_found | 404 not_found | — |
| `POST /api/v1/invitation-requests/{id}/reject` | 403 insufficient_scope | 404 not_found | 404 not_found | — |
| `GET /api/v1/modules` | 200 | 200 | 200 | — |
| `GET /api/v1/modules/todo` | 200 | 200 | 200 | — |
| `GET /api/v1/modules/{key}/settings` | 403 insufficient_scope | 200 | 200 | — |
| `GET /api/v1/modules/{key}/icon` | 200 | — | — | — |
| `POST /api/v1/modules/{key}/install` | 403 insufficient_scope | 201 | 409 conflict | — |
| `GET /api/v1/modules/fixture` | 404 not_found | 200 | 200 | — |
| `POST /api/v1/modules/{key}/activate` | 403 insufficient_scope | 200 | 200 | — |
| `POST /api/v1/modules/{key}/deactivate` | 403 insufficient_scope | 200 | 200 | — |
| `PATCH /api/v1/modules/fixture` | 403 insufficient_scope | 200 | 200 | — |
| `PATCH /api/v1/modules/{key}/settings` | 403 insufficient_scope | 200 | 200 | — |
| `GET /api/v1/modules/{key}/grants` | 403 insufficient_scope | 200 | 200 | — |
| `GET /api/v1/modules/{key}/jobs` | 403 insufficient_scope | 200 | 200 | — |
| `POST /api/v1/modules/{key}/jobs/ping/run` | 403 insufficient_scope | 200 | 200 | — |
| `PATCH /api/v1/modules/order` | 403 insufficient_scope | 200 | 200 | — |
| `POST /api/v1/modules/{key}/upgrade` | 403 insufficient_scope | 409 conflict | 409 conflict | — |
| `POST /api/v1/modules/{key}/uninstall` | 403 insufficient_scope | 403 insufficient_scope | 204 | — |
| `GET /api/v1/user-categories` | 403 insufficient_scope | 200 | 200 | — |
| `POST /api/v1/user-categories` | 403 insufficient_scope | 201 | 201 | — |
| `GET /api/v1/user-categories/{id}` | 403 insufficient_scope | 200 | 200 | — |
| `PATCH /api/v1/user-categories/{id}` | 403 insufficient_scope | 200 | 200 | — |
| `POST /api/v1/user-categories/{id}/members/{id}` | 403 insufficient_scope | 204 | 204 | — |
| `DELETE /api/v1/user-categories/{id}/members/{id}` | 403 insufficient_scope | 204 | 204 | — |
| `GET /api/v1/user-categories/{id}/modules` | 403 insufficient_scope | 200 | 200 | — |
| `POST /api/v1/user-categories/{id}/modules/todo` | 403 insufficient_scope | 200 | 200 | — |
| `DELETE /api/v1/user-categories/{id}/modules/todo` | 403 insufficient_scope | 200 | 200 | — |
| `DELETE /api/v1/user-categories/{id}` | 403 insufficient_scope | 204 | 204 | — |
| `GET /api/v1/settings` | 403 insufficient_scope | 200 | 200 | — |
| `GET /api/v1/settings-categories` | 403 insufficient_scope | 200 | 200 | — |
| `PATCH /api/v1/settings/instance/name` | 403 insufficient_scope | 200 | 200 | — |
| `PATCH /api/v1/settings/security/jwt_expiry` | 403 insufficient_scope | 409 conflict | 409 conflict | — |
| `PATCH /api/v1/settings` | 403 insufficient_scope | 200 | 200 | — |
| `PATCH /api/v1/settings/security/cors_allowlist` | 403 insufficient_scope | 403 insufficient_scope | 200 | — |
| `GET /api/v1/backups` | 403 insufficient_scope | 200 | 200 | — |
| `GET /api/v1/backups/{id}/runbook` | 403 insufficient_scope | 404 | 404 | — |
| `POST /api/v1/backups/run` | 403 insufficient_scope | 403 not_available | 403 not_available | — |
| `POST /api/v1/backups/drill` | 403 insufficient_scope | 403 not_available | 403 not_available | — |
| `POST /api/v1/backups/verify` | 403 insufficient_scope | 403 not_available | 403 not_available | — |
| `POST /api/v1/backups/restore` | 403 insufficient_scope | 403 not_available | 403 not_available | — |
| `GET /api/v1/maintenance/status` | 403 insufficient_scope | 403 insufficient_scope | 200 | — |
| `POST /api/v1/maintenance/run` | 403 insufficient_scope | 403 insufficient_scope | 403 insufficient_scope | 200 |
| `GET /api/v1/maintenance/backup` | 401 unauthorized | 401 unauthorized | 401 unauthorized | — |
| `POST /api/v1/maintenance/backups/{id}` | 401 unauthorized | 401 unauthorized | 401 unauthorized | — |
| `GET /api/v1/maintenance/backups/{id}/target` | 401 unauthorized | 401 unauthorized | 401 unauthorized | — |
| `POST /api/v1/maintenance/backups/drill` | 401 unauthorized | 401 unauthorized | 401 unauthorized | — |
| `GET /api/v1/maintenance/module-jobs` | 401 | 401 | 401 | — |
| `GET /api/v1/api-keys` | 200 | 200 | 200 | 403 insufficient_scope |
| `GET /api/v1/api-keys/scopes` | 200 | 200 | 200 | — |
| `GET /api/v1/api-keys/{id}` | 200 | — | 200 | — |
| `PATCH /api/v1/api-keys/{id}` | 200 | — | 200 | — |
| `DELETE /api/v1/api-keys/{id}` | 204 | — | 204 | — |
| `GET /api/v1/devices` | — | — | — | 403 insufficient_scope |

## Detalle de los casos que la tabla agrupa

### Usuarios y roles (`PATCH /api/v1/users/{id}`)

El scope del *door* es vacío a propósito: el servicio decide entre editar el propio perfil y
administrar a otro. Casos observados:

| Acción | user | admin | super_admin |
|---|---|---|---|
| Editar `display_name` de otro miembro | 403 | 200 | 200 |
| Promover un miembro a `admin` | 403 | 200 | 200 |
| Promover un miembro a `super_admin` | — | **403** | — |
| Cambiar el rol de un `super_admin` | — | **403** | — |
| Degradar a un miembro | — | 200 | 200 |
| Cambiarse el propio rol | — | — | **409** (no puedes cambiar tu propio rol) |
| Degradar al usuario *root* | — | — | **409** (el root no se puede degradar) |
| Desactivar / restaurar / purgar | 403 | **403** | 200 / 200 / 204 |

La regla de "última super_admin" existe en el servicio (409), pero no se ejerció: la instancia local
tiene varias cuentas `super_admin` y no se van a degradar cuentas reales para provocarla. Está
cubierta por los tests unitarios de `packages/core/src/users`.

### Claves de API (`POST /api/v1/api-keys`)

| Caso | user | admin | super_admin |
|---|---|---|---|
| Crear clave **delegada** propia | 201 | — | 201 |
| Crear clave **de servicio** | **403** | **403** | 201 |
| Crear clave delegada para otro usuario (`user_id`) | — | — | 201 |
| Listar claves | 200 (solo las suyas) | 200 (solo las suyas) | 200 (todas) |
| Leer / renombrar / revocar una clave propia | 200 / 200 / 204 | — | 200 / 200 / 204 |

Invariante comprobada: la lista de un `user` no incluye la clave de servicio del `super_admin`.
Una clave de servicio no puede listar claves (403) ni tocar datos personales (`/devices` → 403).

### Service keys y `role_cap`

| Caso | service (`admin`) | service (`super_admin`) |
|---|---|---|
| `GET /users` | 200 | — |
| `DELETE /users/{id}` | 403 | — |
| `POST /maintenance/run` | **403** | 200 |
| `GET /api-keys` | — | 403 |

El `role_cap` es radio de impacto, no un rol: solo el cap `super_admin` ejecuta mantenimiento.

### Settings

| Caso | user | admin | super_admin |
|---|---|---|---|
| `GET /settings` | 403 | 200 **sin** `security.*` | 200 con `security.*` |
| `GET /settings-categories` | 403 | 200 **sin** ajustes `security.*` | 200 con ellos |
| `PATCH /settings/instance/name` | 403 | 200 | 200 |
| `PATCH /settings` (lote) | 403 | 200 | 200 |
| `PATCH /settings/security/cors_allowlist` | 403 | **403** | 200 |
| `PATCH /settings/security/jwt_expiry` | 403 | 409 (read-only) | 409 (read-only) |

`security.jwt_expiry` es de solo lectura para todos: devuelve 409 antes de evaluar el rol. La regla
`super_admin` se comprueba con `security.cors_allowlist`, que sí es escribible.

### Backups

`POST /backups/{run,drill,verify,restore}` solo existen en un despliegue con `VERCEL_ENV=production`
(`apps/admin/src/lib/production-only.ts`). En local, un admin o un super_admin reciben
`403 not_available`, no `insufficient_scope`: la autorización pasó. **El éxito funcional no se puede
probar en local sin arriesgar un dispatch real**, y no se ha probado. Un `user` recibe
`403 insufficient_scope` antes de llegar al guard de producción.

### Mantenimiento

- `GET /maintenance/status`: solo `super_admin` (403 para user y admin).
- `POST /maintenance/run`: **solo una clave de servicio con cap `super_admin`**; una sesión
  `super_admin` recibe 403. Es el contrato (`assertInstanceKey`).
- `GET /maintenance/backup`, `POST /maintenance/backups/{id}`, `GET .../target`,
  `POST /maintenance/backups/drill` y `GET /maintenance/module-jobs`: no van por el *door*; exigen
  el secreto de cron. Con sesión devuelven 401 para todos los roles. No son endpoints de rol.

## Hallazgos

### 1. AGUJERO (encontrado y corregido): `GET /modules/{key}/jobs`

Antes del fix, un `user` recibía **200** y podía leer el historial de ejecuciones de los jobs de
cualquier módulo (incluidos errores internos y duraciones). El endpoint declaraba `modules:read`,
que es un scope de usuario porque la app necesita listar sus módulos; el historial de jobs es
administración y su hermano `POST /modules/{key}/jobs/{job}/run` sí exige `modules:manage`.
`docs/api/README.md` ya documentaba `modules:manage` para ambos: el código era la excepción.

Corrección aplicada en este mismo cambio:

- `packages/core/src/modules/api.ts`: el scope pasa a `modules:manage`.
- `packages/core/src/openapi/registry.ts`: contrato actualizado (`docs/api/openapi.json` regenerado).
- `packages/core/src/modules/api.test.ts`: test unitario que fija 403 para `user` y 200 para `admin`.
- `scripts/qa-authorization-matrix.mjs`: caso e2e que falla si vuelve a aflojarse.

Después del fix: `user` 403 `insufficient_scope`, `admin` y `super_admin` 200.

### 2. Sin otros 2xx donde tocaba 403

Tras el fix, los 234 casos pasan. Ningún endpoint de administración devolvió 200/201/204 a un rol sin
permiso. Los 200 que un `user` conserva son por contrato:

- `GET /modules` y `GET /modules/{key}` de un módulo público activo: `modules:read` es un scope de
  usuario; la app lista sus módulos. La visibilidad la decide `hasAccess` (público activo o grant).
- `GET /modules/{key}/icon`: branding público, sin datos.
- `/api-keys` propios y `GET /devices` propios: son datos del propio usuario.
- `PATCH /users/{id}` sobre uno mismo con `display_name`: autoservicio de perfil.

### 3. Observaciones (no son agujeros de autorización)

- **`admin_screens` vacío en todos los módulos instalados.** El campo se publica (es un array) pero
  `todo`, `owe-no` y `fixture` declaran `admin_pages`, no `admin_screens`. El detalle no se puede
  verificar con contenido real hasta que un módulo declare pantallas de app.
- **Endpoints de cron** (`/maintenance/*` de backup y `module-jobs`): 401 por diseño; no aceptan
  sesiones. Un 401 no es un 403 y no debe interpretarse como fallo de autorización.
- **Backups**: el éxito funcional no se ejerció en local (ver arriba). La autorización sí: `user`
  corta con `insufficient_scope` y admin/super pasan al guard de producción (`not_available`).
- **Instancia local compartida**: durante la medición había otro proceso ejecutando una matriz
  parecida (usuarios `qa-matrix-*`, `todo` desactivado). Los resultados finales se tomaron con la
  instancia en reposo y `todo` activo. El script instala y desinstala `fixture`; **no ejecutarlo en
  paralelo con otro proceso que toque el registro de módulos**.
- **Higiene de datos**: las cuentas de la matriz usan `@example.test`, no `@test.local`, para no
  chocar con el teardown de `packages/db-tests` (que borra todo `@test.local`). Aun así, cada
  ejecución deja invitaciones revocadas (la API no permite borrarlas) y filas de historial; la
  suite `db-tests` espera una base limpia, así que en una instancia de desarrollo con datos
  acumulados puede fallar por conteos ajenos a este cambio.

## Veredicto

El sprint 21, tal como está en local, **no tiene agujeros de autorización conocidos** en los
endpoints de administración medidos, una vez corregido `GET /modules/{key}/jobs`. El contrato de
scopes se cumple: `user` corta en todo lo de administración, `admin` corta en lo de `super_admin`, y
`super_admin` solo se detiene en reglas de negocio. La matriz queda pinneada por
`pnpm qa:authz`, que falla si mañana un permiso se afloja.

## Cómo reproducir

```bash
# 1. Supabase local arriba y apps/admin escuchando en :3000
supabase start
pnpm --filter admin dev

# 2. Matriz completa (crea y limpia sus propios datos)
pnpm qa:authz

# 3. Tabla Markdown
pnpm qa:authz --markdown
```

## Verificación del cambio

| Comprobación | Resultado |
|---|---|
| `pnpm qa:authz` | 234 casos, 0 fallos, 0 agujeros |
| `pnpm lint` | 0 errores (22 warnings preexistentes) |
| `pnpm tsc` | verde |
| `pnpm --filter @027apps/core test` | 755 tests, verde |
| `pnpm --filter admin test` | 1485 tests, verde |
| `pnpm check:openapi` | 167 operaciones, paridad correcta |
| `pnpm --filter db-tests test` | **no concluyente en esta máquina**: la instancia local tiene `todo` instalado y datos acumulados de desarrollo; los 11 fallos son de conteos/estado esperado (base limpia), no del endpoint cambiado |

