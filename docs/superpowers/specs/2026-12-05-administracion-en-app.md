# Spec — Administración en la app Android

**Fecha:** 2026-12-05
**Estado:** Borrador para aprobación del propietario. La implementación no empieza hasta que el
mockup (`docs/mockups/sprint-21-administracion/`) esté aprobado.
**Sprint:** `docs/tasks/sprint-21-administracion/`
**Área:** app Android + core (API)

## 1. Qué se quiere

Hoy el panel de administración existe **solo** como web (`apps/admin`). El propietario quiere
gestionar **todo** lo que hace el panel desde la app Android, en una sección **Administración**
visible únicamente para `admin` y `super_admin`. El panel web se mantiene.

Al terminar, un administrador con el móvil en la mano no necesitará abrir un navegador para
ninguna tarea de administración.

La landing pública afirma por escrito que la administración es solo web — sección `#panel` y tabla
`App · Panel · Estado` en `docs/ai/landing.md`. Este sprint incluye corregirla (tarea 13): si la app
gestiona algo, la landing lo dice; si no se ha entregado, no se toca.


## 2. Seguridad: no hay «token del panel»

La petición del propietario fue: *«internamente los usuarios no deben disponer del token de acceso
al panel por mucho que luego no se consuma»*. Hay que ser preciso sobre cómo está resuelto, porque
cambia el diseño:

**No existe un token de panel.** Hay un único JWT de sesión, el del propio usuario, y el permiso
se resuelve en el servidor:

- `packages/core/src/auth/caller.ts` — `Authorization: Bearer <jwt>` se verifica con
  `getUser(jwt)` y el rol se lee de `profiles`. Token inválido → `401`.
- `packages/core/src/auth/guard.ts` — el rol de un llamador de sesión mapea a un **conjunto fijo
  de scopes**. `USER_SCOPES` no incluye `users:write`, `roles:assign`, `modules:manage`,
  `settings:write` ni `api_keys:*`. Un `user` que llame a `/api/v1/users` recibe
  `403 insufficient_scope`, sin enumerar el recurso.
- Las claves de máquina (`027_svc_` / `027_usr_`) tienen lista blanca cerrada y una clave delegada
  **siempre actúa como `user`**, así que no puede escalar a administración.

Consecuencias de diseño, que son el núcleo de esta spec:

| Regla | Por qué |
|---|---|
| La app **nunca** transporta una clave `027_svc_` ni un secreto de servicio | Ese sí sería un token de panel filtrado. Todo va con el JWT del usuario. |
| La app **nunca** decide permisos: solo los refleja | Ocultar la sección es ergonomía; la barrera es el `403` del servidor. |
| El rol llega al cliente por `/api/v1/me` y caduca con la sesión | Si el rol cambia, la sección desaparece al refrescar. |
| Toda operación de panel debe ser un endpoint de `/api/v1` | Un `Server Action` exclusivo del panel es inutilizable desde la app y acaba duplicando lógica. |
| Las acciones destructivas exigen confirmación escrita en la app | Mismo criterio que el panel: no basta un botón rojo. |

**Lo que hay que demostrar con tests (tarea 12):** un usuario con rol `user` recibe `403` en cada
endpoint de administración aunque la pantalla exista, y la sección no aparece en `/api/v1/me` con
rol `user`. Es el criterio de aceptación de seguridad del sprint.

## 3. Inventario: qué hay que llevar

Mapeo del panel actual (`apps/admin/src/app/(panel)/panel/`) a pantallas de la app:

| Panel | App | Endpoint | Nota |
|---|---|---|---|
| `/panel` (estado) | Administración › Inicio | `/v1/maintenance/status`, `/v1/instance` | tarjetas de salud, versión, jobs |
| `/panel/members` + `[id]` | › Personas | `/v1/users`, `/v1/users/[id]` | lista con búsqueda, ficha, rol, estado |
| `/panel/users/[id]` purga | › Persona › Zona de peligro | `/v1/users/[id]/purge`, `/restore` | doble confirmación |
| `/panel/invitations` + `new` + `[id]` | › Invitaciones | `/v1/invitations` (+ `resend`, `renew`, `link`) | crear, reenviar, renovar, enlace |
| `/panel/modules` + `[key]` | › Módulos | `/v1/modules`, `/[key]` | catálogo, estado, versión |
| `/panel/modules/install` | › Módulos › Instalar | `/v1/modules/[key]/install` | fuente y firma, sin subida de ficheros |
| `/panel/modules/[key]/settings` | › Módulo › Ajustes | `/v1/modules/[key]/settings` | formulario desde el descriptor del módulo |
| `/panel/modules/[key]/jobs` | › Módulo › Tareas | `/v1/modules/[key]/jobs` (+ `/run`) | ejecutar y ver resultado |
| `/panel/categories` | › Categorías | `/v1/user-categories` | CRUD con miembros y módulos |
| `/panel/[module]` | según módulo | a definir | **decisión abierta (D1)** |
| `/panel/keys` | › Claves API | `/v1/api-keys` (+ `[id]`) | crear con scopes y caducidad |
| `/panel/requests` | › Peticiones | `/v1/invitation-requests` (+ `approve`, `reject`) | **peticiones de invitación**, no un log HTTP: el endpoint ya existe |
| `/panel/settings/[section]` | › Ajustes | `/v1/settings` (+ `[category]/[key]`) | 6 secciones, `security` solo `super_admin` |
| backups (sprint 20) | › Copias | endpoints del sprint 20 | estado, historial, backup ahora, simulacro |

### Decisiones abiertas

**D1 — Pantallas admin que cada módulo define.** El panel tiene ruta genérica
`/panel/[module]/[route]`; cada módulo aporta sus pantallas. No hay contrato que la app pueda
renderizar genéricamente. Recomendación: **pantallas propias por módulo en la app** (hay dos
módulos), y en paralelo declarar en el manifiesto del módulo qué pantallas admin ofrece, para que
la app sepa qué entrada mostrar sin hardcodear.

**D2 — Restauración de copias.** El sprint 20 decidió que el panel **no** restaura producción:
prepara el destino y el propietario conmuta la URL. La app hereda esa misma decisión, sin
excepciones.

**D3 — Instalación de módulos.** Sin subida de ficheros desde el móvil: fuente, versión y clave.
La instalación desde fichero local sigue siendo tarea de escritorio.

## 4. Patrones de UI móvil

El panel es un producto de tablas y formularios anchos. La app no replica eso: lo traduce.

- **Tablas → listas**: cada fila del panel pasa a una tarjeta de una línea con el dato decisivo a
  la izquierda y el estado a la derecha. Búsqueda en la parte superior, filtros en una hoja.
- **Formularios → pasos**: un formulario de 12 campos se parte en 2-3 pasos con validación por
  paso. Nunca scroll infinito de campos.
- **Acciones destructivas**: hoja de confirmación con el nombre del recurso escrito a mano.
- **Estados**: carga (esqueleto), vacío con acción, error con reintento, **sin permiso** con
  explicación y salida.
- **Navegación**: `Ajustes › Administración` (única entrada; invisible sin rol). Dentro, una lista
  de secciones; sin barra inferior nueva, para no tocar la navegación de la app (variante B).
- **Densidad**: objetivos táctiles de 48 dp, una acción primaria por pantalla.

## 5. Cobertura de API y huecos

Endpoints existentes: 100+ rutas en `/api/v1`, con `openapi.json` y registro con test. Cubren
usuarios, invitaciones, módulos, accesos, categorías, claves, dispositivos, ajustes y backups.

Huecos a cerrar en el sprint:

1. **Pantallas admin de módulo** (D1): `admin_screens` en el manifiesto + endpoints si faltan.
2. **Auditoría de `Server Actions`**: 15 ficheros. Ninguno puede ser la única puerta de una
   función de panel; si lo es, se extrae a la capa de casos de uso y se expone. La auditoría deja
   dos huecos reales —el borrado admin de tareas y la administración de grupos de OweNo— que son
   contrato de módulo y se cierran en las tareas 06 y 07.

> Corrección del 2026-12-05: esta spec daba por hecho que `/panel/requests` era un registro de
> peticiones HTTP. No lo es: esa pantalla lista **peticiones de invitación**, y su endpoint ya
> existe. No hay hueco que cubrir ahí.

## 6. Fuera de alcance

- Sustituir o retirar el panel web.
- Restaurar producción desde la app (D2).
- Importadores de módulo con subida de ficheros (son del módulo, no del panel).
- Web para iOS: sprint siguiente.

## 7. Riesgos

| Riesgo | Mitigación |
|---|---|
| Duplicar la UI de administración y que se desincronice | Un contrato único (`/api/v1`) y la regla de que toda función nace ahí; el panel consume lo mismo |
| Confundir ocultar con proteger | Tests de `403` por rol en la tarea 12, no solo tests de UI |
| Un dedo gordo en producción | Confirmación escrita en destructivas; `security` solo `super_admin`; sin restauración de producción |
| 24 pantallas no caben en un sprint corto | Orden por valor: personas, invitaciones, módulos y copias primero; claves y ajustes después; el mockup fija el orden |
| Dependencia del sprint 20 (backups) | La sección Copias entra cuando los endpoints estén en `main`; si no, tarea parcial y seguimos con el resto |

## 8. Criterios de aceptación

1. El mockup está aprobado antes de la primera línea de Compose.
2. Un `admin` completa desde la app: invitar, cambiar un rol, conceder un módulo, crear una clave,
   lanzar un backup y cambiar un ajuste de instancia.
3. Un `user` no ve la sección y recibe `403` en cada endpoint de administración (test).
4. La app no contiene ninguna clave de servicio ni secreto (auditoría de la tarea 12).
5. Todas las pantallas nuevas están en los 9 idiomas y en claro/oscuro.
6. La landing y `docs/ai/landing.md` describen exactamente lo entregado: cero menciones obsoletas
   (`in development` / `planned` para algo ya disponible), y lo pendiente sigue marcado como tal.
7. `pnpm lint && pnpm tsc && pnpm test && pnpm build` en verde; auditoría de seguridad por ser
   superficie de administración.
