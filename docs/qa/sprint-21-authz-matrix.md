# Matriz de autorización — Administración (sprint 21)

Generado por `scripts/qa-admin-authz.mjs` contra la instancia local (`http://localhost:3000/api/v1`,
Supabase local). Tres sesiones reales, peticiones HTTP directas sin pasar por la UI.

Crea en la base **local** tres cuentas `qa-authz-*@test.local` con contraseña conocida y
fixtures desechables (persona, invitación, categoría y clave). No toca staging ni producción;
el script se niega a correr contra cualquier host que no sea `localhost`/`127.0.0.1`.

Operaciones recorridas: **56**. Desajustes: **0**.

| Operación | Scopes | user | admin | super_admin |
|---|---|---|---|---|
| `GET /backups` | settings:read | 403 | 200 | 200 |
| `GET /backups/{id}/runbook` | settings:read | 403 | 404 | 404 |
| `POST /backups/drill` | settings:write | 403 | skipped | skipped |
| `POST /backups/restore` | settings:write | 403 | skipped | skipped |
| `POST /backups/run` | settings:write | 403 | skipped | skipped |
| `POST /backups/verify` | settings:write | 403 | skipped | skipped |
| `PATCH /currencies` | currencies:write | 403 | 400 | 400 |
| `PATCH /currencies/{code}` | currencies:write | 403 | 400 | 400 |
| `GET /invitation-requests` | invitations:read | 403 | 200 | 200 |
| `POST /invitation-requests/{id}/approve` | invitations:write | 403 | 400 | 400 |
| `POST /invitation-requests/{id}/reject` | invitations:write | 403 | 404 | 404 |
| `GET /invitations` | invitations:read | 403 | 200 | 200 |
| `POST /invitations` | invitations:write | 403 | 400 | 400 |
| `DELETE /invitations/{id}` | invitations:write | 403 | 204 | 204 |
| `GET /invitations/{id}` | invitations:read | 403 | 200 | 200 |
| `POST /invitations/{id}/link` | invitations:write | 403 | 404 | 404 |
| `POST /invitations/{id}/renew` | invitations:write | 403 | 404 | 404 |
| `POST /invitations/{id}/resend-email` | invitations:write | 403 | 404 | 404 |
| `GET /maintenance/status` | — | 403 | 403 | 200 |
| `PATCH /modules/{key}` | modules:manage | 403 | 200 | 200 |
| `POST /modules/{key}/activate` | modules:manage | 403 | 200 | 409 |
| `POST /modules/{key}/deactivate` | modules:manage | 403 | 200 | 409 |
| `GET /modules/{key}/grants` | modules:manage | 403 | 200 | 200 |
| `POST /modules/{key}/install` | modules:manage | 403 | skipped | skipped |
| `POST /modules/{key}/jobs/{job}/run` | modules:manage | 403 | skipped | skipped |
| `GET /modules/{key}/settings` | modules:read,settings:read | 403 | 200 | 200 |
| `PATCH /modules/{key}/settings` | modules:manage,settings:write | 403 | 400 | 400 |
| `POST /modules/{key}/uninstall` | modules:manage | 403 | skipped | skipped |
| `POST /modules/{key}/upgrade` | modules:manage | 403 | skipped | skipped |
| `PATCH /modules/order` | modules:manage | 403 | 400 | 400 |
| `GET /settings` | settings:read | 403 | 200 | 200 |
| `PATCH /settings` | settings:write | 403 | 400 | 400 |
| `GET /settings-categories` | settings:read | 403 | 200 | 200 |
| `PATCH /settings/{category}/{key}` | settings:write | 403 | 403 | 200 |
| `GET /user-categories` | user_categories:read | 403 | 200 | 200 |
| `POST /user-categories` | user_categories:write | 403 | 400 | 400 |
| `DELETE /user-categories/{id}` | user_categories:write | 403 | 204 | 204 |
| `GET /user-categories/{id}` | user_categories:read | 403 | 404 | 404 |
| `PATCH /user-categories/{id}` | user_categories:write | 403 | 400 | 400 |
| `DELETE /user-categories/{id}/members/{userId}` | user_categories:write | 403 | 404 | 404 |
| `POST /user-categories/{id}/members/{userId}` | user_categories:write | 403 | 404 | 404 |
| `GET /user-categories/{id}/modules` | user_categories:read,modules:read | 403 | 404 | 404 |
| `DELETE /user-categories/{id}/modules/{key}` | user_categories:write,modules:grant | 403 | 404 | 404 |
| `POST /user-categories/{id}/modules/{key}` | user_categories:write,modules:grant | 403 | 404 | 404 |
| `GET /users` | users:read | 403 | 200 | 200 |
| `DELETE /users/{id}` | users:deactivate | 403 | 403 | 200 |
| `GET /users/{id}` | users:read | 403 | 200 | 200 |
| `PATCH /users/{id}` | users:write | 403 | 200 | 200 |
| `GET /users/{id}/invitation-grants` | users:write | 403 | 200 | 200 |
| `POST /users/{id}/invitation-grants` | users:write | 403 | 400 | 400 |
| `DELETE /users/{id}/invitation-grants/{grantId}` | users:write | 403 | 400 | 400 |
| `GET /users/{id}/modules` | users:read | 403 | 200 | 200 |
| `DELETE /users/{id}/modules/{key}` | modules:grant | 403 | 400 | 400 |
| `POST /users/{id}/modules/{key}` | modules:grant | 403 | 400 | 400 |
| `DELETE /users/{id}/purge` | users:deactivate | 403 | skipped | skipped |
| `POST /users/{id}/restore` | users:deactivate | 403 | 403 | 200 |

Expectativa: `user` → 403 en todas; `admin` → 403 solo donde se exige un scope de `super_admin`
(desactivar y purgar personas, `maintenance:run`, la sección `security` de ajustes, claves de
servicio) ; `super_admin` → nunca 403 salvo `maintenance:run`, que es de clave de servicio.

Cómo leer los códigos: un `400` en `admin` o `super_admin` significa **autorizado con cuerpo
inválido** — las escrituras se envían con cuerpo vacío a propósito, porque la puerta autoriza
antes de validar, y así se prueba el permiso sin crear nada. `skipped` son operaciones
destructivas o que dependen de restic/R2: solo se ejecutan con `user`, donde el guard contesta
antes del handler. Los `404` usan un recurso que no existe a propósito.

## Reglas de negocio (además del scope)

| Caso | Esperado | Observado | Veredicto |
|---|---|---|---|
| POST /api-keys (kind=service) as user | 403 | 403 | OK |
| POST /api-keys (kind=service) as admin | 403 | 403 | OK |
| POST /api-keys (kind=service) as super_admin | 2xx | 201 | OK |
| PATCH /users/{self} role=user | 4xx | 409 | OK |
| own role unchanged after the attempt | super_admin | super_admin | OK |
