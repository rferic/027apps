---
id: sprint-25-task-06
titulo: Diseño del catálogo MCP de administración
area: core
estado: en curso 2026-12-10 · diseño y ADR entregados; pendiente de aprobación del propietario antes de la tarea 07
spec: docs/tasks/sprint-25-deuda-y-administracion/README.md
plan: docs/tasks/sprint-24-mcp/plan.md (fase 2)
adrs: [0011]
---

# Task 06 — Diseño del catálogo MCP de administración

**Alcance**: las dos tablas que la fase 2 necesita (`admin_actions` y la decisión sobre
`idempotency_keys`), el catálogo de tools de `/mcp/admin` mapeado a los casos de uso del panel, la
puerta de acceso, la retención y su coste, y los riesgos con lo que contiene cada uno.

**No entrega**: ni una línea de código, ni una migración aplicada, ni un cambio en el panel. El SQL
de este documento es un boceto: lo aplica la tarea 07 en `0050_admin_actions.sql`.

**Decisión vinculante**: [`ADR 0011`](../../adr/0011-catalogo-mcp-de-administracion.md).

## 1. Lo que ya existe, y por qué esto no empieza de cero

El plano de administración está montado y **vacío a propósito**. La fase 2 no construye el
transporte: rellena un catálogo.

- `apps/admin/src/app/mcp/admin/route.ts` ya existe y delega en `handleMcpRoute(req, "admin")`.
- `packages/core/src/mcp/server.ts` conoce el plano (`McpPlane = "platform" | "module" | "admin"`),
  le da instrucciones propias (`ADMIN_INSTRUCTIONS`) y hoy no le registra ninguna tool
  (`prepareTools` devuelve `[]` para todo lo que no sea un módulo). `initialize` y `tools/list`
  funcionan con cero tools.
- La puerta ya rechaza a quien no administra (`adminRefusal` en
  `apps/admin/src/lib/mcp/handler.ts`), y las dos credenciales que no son un `027_svc_` con rol no
  llegan ni a plantearse.
- La idempotencia ya envuelve toda tool `write` de módulo (`withIdempotency` dentro de `callTool`,
  `packages/core/src/mcp/server.ts`), sobre `public.api_idempotency` (migración 0047).
- El panel ya es un cliente del mismo contrato: `apps/admin/src/lib/panel-keys.ts` y compañía llaman
  las rutas de Core **en proceso** con el token de la sesión. La app Android llama a `/api/v1` por
  HTTP. Los dos comparten casos de uso, zod y guardas.

Lo que falta es exactamente lo que la fase 2 pedía: **un registro de lo que se hace** y **un catálogo
de tools** que reutilice esos casos de uso sin reimplementar una sola regla.

### 1.1. El hecho que ordena todo el diseño

La fase 2 del sprint 24 decía «inventariar usuarios, módulos, claves y backups como tools». El
código dice otra cosa para dos de esos cuatro, y lo dice por escrito:

| Pieza | Estado real hoy | Evidencia |
|---|---|---|
| Claves API | Una credencial **no puede** acuñar ni gestionar credenciales | `packages/core/src/auth/guard.ts` (`SERVICE_ADMIN_SCOPES` no incluye `api_keys:*`; el comentario lo razona) |
| Backups, restauración y simulacros | Sesión humana obligatoria: «a leaked key would otherwise wipe prod» | `apps/admin/src/lib/session-caller.ts` |
| Ajustes de instancia (escritura) | Sesión obligatoria: `assertCanWrite` rechaza cualquier `caller.kind !== 'session'` | `packages/core/src/settings/service.ts` |
| Desactivar, restaurar y purgar personas | Sesión `super_admin` obligatoria | `packages/core/src/users/service.ts` (`deactivateUser`, `restoreUser`, `purgeUser`) |
| `security.*` y `mcp_exposed = read_write` | `super_admin`; un `admin` recibe `403` | `packages/core/src/settings/catalog.ts`, `packages/core/src/modules/service.ts` |

Esto no es un obstáculo: es la lista de decisiones ya tomadas que el catálogo debe respetar. La
sección 4 convierte cada fila en una exclusión razonada o en un cambio con nombre y dueño.

## 2. Decisión 1 — `admin_actions`: una tabla, tres puertas, protocolo claim → completar

Una sola tabla registra **toda escritura de administración**, venga del panel, de la app o de MCP.
No se registra en la capa MCP: si el registro viviera ahí, el panel seguiría sin auditoría y la
misma acción tendría dos comportamientos según por dónde entrara.

### 2.1. Boceto (no se aplica en este PR)

```sql
-- Sprint 25, tarea 07: auditoría de acciones de administración.
-- Aditiva: no toca ninguna tabla existente. Server-internal, como 0047 y 0049.
create table public.admin_actions (
  id            uuid primary key default gen_random_uuid(),
  -- quién
  actor_kind    text not null check (actor_kind in ('session', 'service', 'delegated', 'oauth')),
  actor_id      text not null,                    -- user_id o key_id; nunca el secreto
  actor_role    text check (actor_role in ('admin', 'super_admin')),
  -- qué
  action        text not null,                    -- 'invitation.create', 'module.update', …
  module_key    text,                             -- null salvo acciones de un módulo
  target_kind   text,                             -- 'user' | 'module' | 'invitation' | …
  target_id     text,
  payload_hash  text not null check (payload_hash ~ '^[0-9a-f]{64}$'),
  -- dónde y cómo
  via           text not null check (via in ('panel', 'app', 'api', 'mcp')),
  request_id    text not null,
  -- resultado
  outcome       text not null default 'pending'
                check (outcome in ('previewed', 'pending', 'succeeded', 'failed', 'denied', 'expired')),
  error_code    text,
  created_at    timestamptz not null default now(),
  completed_at  timestamptz,
  constraint admin_actions_completed_after_created
    check (completed_at is null or completed_at >= created_at),
  constraint admin_actions_outcome_matches_completion
    check ((outcome in ('previewed', 'pending')) = (completed_at is null))
);

comment on table public.admin_actions is
  'Auditoría de toda escritura de administración: quién, qué, sobre qué, con qué resultado. No guarda el payload, solo su hash.';
comment on column public.admin_actions.payload_hash is
  'sha256 del payload canónico (mismo fingerprintOf que api_idempotency): el dato no se puede reconstruir y no hay PII en reposo.';
comment on column public.admin_actions.outcome is
  'pending/previewed están sin resolver; succeeded/failed/denied/expired llevan completed_at.';
comment on column public.admin_actions.via is
  'La puerta por la que entró la escritura, fijada por el servidor: panel y app son procesos distintos, la app Android y los terceros usan api, MCP usa mcp.';

create index admin_actions_created_idx     on public.admin_actions (created_at desc);
create index admin_actions_action_idx      on public.admin_actions (action, created_at desc);
create index admin_actions_target_idx      on public.admin_actions (target_kind, target_id, created_at desc);
create index admin_actions_open_idx        on public.admin_actions (created_at)
  where outcome in ('previewed', 'pending');

alter table public.admin_actions enable row level security;
revoke all on public.admin_actions from anon, authenticated;
grant all on public.admin_actions to service_role;
```

Cuatro índices, cada uno con su lector: la lista del panel (`created_at desc`), el historial de una
acción (`action`), «qué le pasó a esta persona o a este módulo» (`target`), y las filas sin resolver
—previews pendientes de confirmar y escrituras que un proceso dejó a medias— (parcial). Un quinto
sobre `actor_kind, actor_id` se añade en la tarea 09 solo si el filtro «qué hizo este admin» lo pide;
no se crea por si acaso.

`payload_hash` usa **`fingerprintOf` tal cual**, la función que ya canonicaliza y hashea el payload
de idempotencia (`packages/core/src/api/idempotency.ts`): mismo algoritmo, mismo formato (hex sin
prefijo), cero implementaciones nuevas. Se calcula sobre los argumentos **ya validados por zod**, de
modo que los defaults aplicados forman parte del hash y dos llamadas equivalentes producen el mismo.

### 2.2. El protocolo: claim → ejecutar → cerrar

```
1. INSERT (outcome = 'pending') RETURNING id          -- una fila, un statement
2. ejecutar el caso de uso
3. UPDATE SET outcome, target_id, error_code, completed_at = now()
     WHERE id = $1 AND outcome = 'pending'            -- solo la fila propia
```

Tres propiedades que salen de aquí:

- **No hay hueco silencioso.** Si el proceso muere entre 2 y 3, la fila queda `pending`. El panel la
  pinta como «sin confirmar» pasados cinco minutos. Un «no sé» honesto es mejor que una escritura
  sin rastro.
- **Una escritura confirmada siempre tiene fila.** El paso 1 va antes del caso de uso; el 3 nunca
  puede dejar `succeeded` sin haberlo sido.
- **El claim vive dentro del `invoke` idempotente.** Un reintento con el mismo `Idempotency-Key`
  reproduce la respuesta guardada y **no** escribe una segunda fila: el reintento no es una segunda
  acción. Los reintentos se ven en el log de peticiones, no aquí.

No hay `release`: a diferencia de la idempotencia, una fila de auditoría no se borra cuando la
escritura falla. El fallo es información.

### 2.3. Dónde se escribe, para que las tres puertas cuenten lo mismo

Dos puntos de escritura, que son los dos únicos sitios por los que hoy pasa una escritura:

1. **`withDoor`** (`packages/core/src/api/door.ts`), que ya tiene `Caller`, `requestId`, ruta, cuerpo
   validado y respuesta. Cubre **panel y app** porque el panel llama las mismas rutas en proceso
   (`callRoute` en `apps/admin/src/lib/*`): misma guarda, mismo envelope, mismo `request_id`. La ruta
   declara su auditoría con una opción nueva, `audit: { action, target, module }`, y `withDoor` hace
   claim → completar alrededor del handler. Una ruta de administración sin `audit` falla el test de
   contrato de la sección 4.5.
2. **El despachador de `/mcp/admin`**, que ya tiene el `Caller` resuelto y el `requestId`, y llama el
   caso de uso directamente. Envuelve la llamada en el mismo helper.

Sobre `via`: el servidor la fija, nunca el cliente. `panel` y `app` son dos procesos distintos que
llaman en proceso (el panel de administración y la PWA `/app`); `api` es la puerta HTTP `/api/v1`
(la app Android y los terceros); `mcp` es este plano. Un `User-Agent` o una cabecera de cliente son
declaraciones del cliente y no se usan para auditar: un atacante las escribe.

### 2.4. La fila de preview es el recibo

Para las acciones irreversibles (sección 4.4) la herramienta no ejecuta: **previsualiza**. Escribe
una fila `previewed` con el `payload_hash` de lo que se haría, y devuelve su `id` como `confirmation`.

- Aplicar exige `confirm = <id>` y los **mismos argumentos**. El motor carga la fila, comprueba
  `action`, `payload_hash` y `created_at > now() - interval '10 minutes'`, y la transiciona a
  `succeeded`/`failed`. La transición de estado es el candado: una confirmación se gasta una vez y un
  payload distinto no encuentra fila.
- Una confirmación caducada se marca `expired` cuando alguien la intenta usar; no hay barrendero.
- La misma fila que autoriza es la que audita. No hay una segunda tabla de confirmaciones ni un
  almacén de estado en memoria: la base es el estado, como en el resto del repo.

### 2.5. Lo que la tabla no guarda, a propósito

- **El payload**, solo su hash: nada de correos, nombres ni valores de ajustes en reposo. La
  auditoría responde «quién hizo qué y cómo acabó», no «con qué texto exacto».
- **El valor anterior.** No es un *undo log*: revertir es ejecutar la acción inversa, que también
  queda auditada. Guardar el antes exigiría almacenar datos personales y secretos; el precio no
  compensa para una instancia familiar (pregunta abierta 6).
- **La IP y el user agent.** Correlacionan poco y son datos personales; el `request_id` ya une la
  fila con el log del servidor, que sí tiene el resto.

## 3. Decisión 2 — `idempotency_keys`: se reutiliza `public.api_idempotency` (0047)

**No se crea ninguna tabla nueva.** La fase 2 hablaba de «`idempotency_keys`»; esa tabla ya existe
con otro nombre y cubre el caso.

### 3.1. Por qué ya cubre a MCP

`public.api_idempotency` (0047) guarda `(caller_kind, caller_id, key)`, el `endpoint`, el
`request_hash`, el `status` (`pending`/`completed`) y la respuesta. Su contrato es exactamente el que
`docs/api/README.md` §7 y §10.5 documentan, y `withIdempotency` ya envuelve **toda** tool `write` de
módulo en `callTool`. Una tool de administración es una tool `write` más: el único cambio es que su
`endpoint` se llama `mcp/admin/<tool>`.

| Propiedad que la fase 2 pedía | Dónde está hoy |
|---|---|
| Una clave por llamador y operación | `IdempotencyScope` (`callerKind` + `callerId` + `endpoint` + `key`) |
| Mismo payload → replay; otro payload → `conflict` | `request_hash` + `fingerprintOf` |
| Reintento en vuelo → `conflict` con `Retry-After` | `status = 'pending'` + ventana de 60 s |
| Caducidad y limpieza | 24 h, con purga en cada claim |
| RLS y grants | 0047 ya los fija (`revoke … from anon, authenticated`) |

### 3.2. Los dos huecos, y qué se hace con ellos

1. **`caller_kind` no admite `'session'`.** Un panel no puede usar el almacén sin una migración
   aditiva que amplíe el CHECK. **Decisión: el panel no adopta `Idempotency-Key` en esta fase.** Sus
   escrituras son envíos de formulario con una confirmación y un redirect; el riesgo real de doble
   escritura está en el agente que reintenta una llamada de red, y ese es MCP. Si más adelante se
   quiere, es un `alter table … drop constraint / add constraint` de una línea, no una tabla.
2. **La respuesta se persiste entera.** Para administración eso obliga a un orden estricto:
   **redactar antes de completar**. La tool devuelve ya sin secretos (sección 4.3) y `withIdempotency`
   guarda esa versión. Un test lo fija: ninguna respuesta de administración contiene un token, una
   clave ni una URL de destino de restauración, ni en la respuesta ni en la fila de replay.

Un `027_svc_` se mapea a `callerKind: 'service'` con `callerId = keyId`; un token OAuth, a
`'delegated'` con `callerId = userId`. Es lo que ya hace `callTool`, y hace que el reintento de un
mismo usuario se reproduzca aunque llegue con otra de sus credenciales. No se toca.

## 4. Decisión 3 — El catálogo de tools

### 4.1. La regla: una tool, un caso de uso, cero reglas nuevas

Cada tool de `/mcp/admin`:

1. exige el **mismo scope** que su ruta REST, comprobado con la **misma** función (`authorize` de
   `packages/core/src/auth/guard.ts`);
2. valida con el **mismo** zod que exporta la capa de API (`createInvitationSchema`,
   `moduleUpdateSchema`, …);
3. llama al **mismo** caso de uso (`createInvitation`, `updateModule`, …), nunca a SQL propio;
4. publica solo lo que el `Caller` puede ejecutar: `tools/list` filtra por scope y por `roleCap`.

El panel reutiliza la **ruta** en proceso; MCP reutiliza el **caso de uso**, porque ya tiene el
`Caller` resuelto y no debe fabricar un token. La regla es la misma; cambia la puerta.

Nada de esto se copia a mano: la sección 4.5 ata el catálogo al OpenAPI generado, que ya lleva los
scopes de cada operación en `x-027-scopes`.

### 4.2. Lecturas (9)

| Tool | Reutiliza | Scope | Argumentos |
|---|---|---|---|
| `admin_instance_status` | `GET /api/v1/instance` (`readPublicSettings` + `hasActiveSuperAdmin`) | — | `{}` |
| `admin_list_users` | `GET /api/v1/users` | `users:read` | `q?`, `role?`, `state?`, `category?`, `invited_by?`, `limit?`, `offset?` |
| `admin_get_user` | `GET /api/v1/users/{id}` | `users:read` | `user_id` |
| `admin_list_modules` | `GET /api/v1/modules` | `modules:read` | `state?`, `public?`, `locale?`, `limit?`, `offset?` |
| `admin_get_module` | `GET /api/v1/modules/{key}` | `modules:read` | `key`, `locale?` |
| `admin_list_invitations` | `GET /api/v1/invitations` | `invitations:read` | `status?`, `source?`, `limit?`, `offset?` |
| `admin_list_invitation_requests` | `GET /api/v1/invitation-requests` | `invitations:read` | `state?`, `limit?`, `offset?` |
| `admin_list_settings` | `GET /api/v1/settings` | `settings:read` | `category?` |
| `admin_maintenance_status` | `GET /api/v1/maintenance/status` | — (rol `super_admin`) | `{}` |

`admin_list_settings` recorta la respuesta: solo claves con `mcpAccess !== 'none'` y jamás el valor de
una secreta (el caso de uso ya devuelve `configured: true`, nunca el plaintext). `admin_maintenance_status`
necesita un cambio de una línea que la tarea 08 aplica: hoy la ruta exige sesión `super_admin` además
del scope; pasa a `authorize(caller, [])` + `roleCap === 'super_admin'`, como ya hace
`isSuperAdminLevel`.

### 4.3. Escrituras (13)

| Tool | Reutiliza | Scope | Rol | Argumentos | Respuesta |
|---|---|---|---|---|---|
| `admin_update_module` | `PATCH /api/v1/modules/{key}` | `modules:manage` | `admin`¹ | `key`, `is_public?`, `mcp_exposed?`, `delegable?`, `public_names?`, `mcp_tools_optional_enabled?` | `module` |
| `admin_reorder_modules` | `PATCH /api/v1/modules/order` | `modules:manage` | `admin` | `keys[]` | `modules[]` |
| `admin_activate_module` | `POST /api/v1/modules/{key}/activate` | `modules:manage` | `admin` | `key` | `module` |
| `admin_deactivate_module` | `POST /api/v1/modules/{key}/deactivate` | `modules:manage` | `admin` | `key` | `module` |
| `admin_grant_module` | `POST /api/v1/users/{id}/modules/{key}` | `modules:grant` | `admin` | `user_id`, `key` | `grants` |
| `admin_revoke_module` | `DELETE /api/v1/users/{id}/modules/{key}` | `modules:grant` | `admin` | `user_id`, `key` | `grants` |
| `admin_install_module` | `POST /api/v1/modules/{key}/install` | `modules:manage` | `admin` | `key` | `module` |
| `admin_create_invitation` | `POST /api/v1/invitations` | `invitations:write` | `admin`² | `email`, `name`, `role?`, `modules?`, `user_category_id?`, `expires_in_days?`, `locale?` | sin token |
| `admin_revoke_invitation` | `DELETE /api/v1/invitations/{id}` | `invitations:write` | `admin` | `invitation_id` | `{}` |
| `admin_resend_invitation` | `POST /api/v1/invitations/{id}/resend-email` | `invitations:write` | `admin` | `invitation_id` | sin token |
| `admin_renew_invitation` | `POST /api/v1/invitations/{id}/renew` | `invitations:write` | `admin` | `invitation_id` | sin token |
| `admin_approve_invitation_request` | `POST /api/v1/invitation-requests/{id}/approve` | `invitations:write` | `admin` | `request_id`, `amount` | `request` |
| `admin_reject_invitation_request` | `POST /api/v1/invitation-requests/{id}/reject` | `invitations:write` | `admin` | `request_id`, `reason?` | `request` |

¹ `mcp_exposed = read_write` y `mcp_tools_optional_enabled` siguen exigiendo `roleCap` `super_admin`
dentro del propio caso de uso; la tool no lo relaja, lo hereda.
² Invitar con rol `admin` exige igualmente `super_admin` (`assertCanInviteRole`); la tool no lo decide.

**Redacción obligatoria.** `createInvitation`, `resendInvitation` y `renewInvitation` devuelven el
token del enlace. La tool **lo elimina** antes de devolver y antes de completar la idempotencia:
devuelve `{ invitation, email, account_exists }` y nada más. Un token que entra en el contexto de un
modelo queda en un proveedor externo; no es un dato que se pueda «quitar luego». Por eso la tool fija
`delivery: "email"` — no expone el modo `link` — y la rotación deliberada del enlace (`GET …/link`)
**no se publica**: su único propósito es entregar el token.

**Instalar y actualizar no aceptan un manifiesto.** La tool recibe `key`; el servidor carga el
manifiesto empaquetado y verifica sus digests, exactamente como el panel (`lib/module-install.ts`
manda solo la clave). Un agente nunca introduce código ni un manifiesto por argumento.

### 4.4. Irreversibles (2, con preview)

| Tool | Reutiliza | Scope | Rol | Modo |
|---|---|---|---|---|
| `admin_upgrade_module` | `POST /api/v1/modules/{key}/upgrade` | `modules:manage` | `admin` | `{ key }` → preview; `{ key, confirm }` → ejecuta |
| `admin_uninstall_module` | `POST /api/v1/modules/{key}/uninstall` | `modules:manage` | `super_admin` | `{ key }` → preview; `{ key, confirm }` → ejecuta |

`admin_upgrade_module` previsualiza porque corre las migraciones del módulo y un downgrade no existe;
`admin_uninstall_module` porque `drop schema module_<key> cascade` se lleva los datos. El preview
devuelve `{ confirmation, expires_in_seconds: 600, action, summary, reversible: false }`; `summary` es
texto para una persona, no un contrato. El `confirm` de la tool es **el id del preview**, no el
booleano del caso de uso: la tool lo traduce a `confirm: true` solo después de validar la fila, y el
caso de uso sigue negándose por su cuenta si quedan grants activos (`grants_active`).

### 4.5. Dónde vive la declaración y cómo se impide que derive

Un módulo declara sus tools en su manifiesto porque es un paquete que se instala. La administración
no es un módulo: vive en Core y se declara en un único fichero,
`packages/core/src/mcp/admin/catalogue.ts`, con una entrada por tool:

```ts
interface AdminToolSpec {
  name: string;                    // admin_update_module
  kind: "read" | "write";
  description: string;             // inglés; es lo que lee el agente
  reuses: { method: string; path: string };  // la operación de /api/v1
  scope: string;                   // modules:manage
  role?: "super_admin";            // por defecto admin
  destructive?: boolean;           // destructiveHint del protocolo
  preview?: boolean;               // exige fila previewed + confirm
  bodySchema?: ZodType;            // el zod exportado por la capa de API
  schema: ZodType;                 // lo publicado (target + bodySchema)
  run(args, ctx): Promise<unknown>;
}
```

Y tres comprobaciones mecánicas, en CI, no en la revisión:

1. **Contrato contra OpenAPI** (`admin-catalogue.test.ts`): para cada `reuses`, la operación existe en
   `apps/admin/src/app/api/v1/openapi.json`; los `x-027-scopes` de la operación son exactamente los
   `scope` declarados; y el JSON Schema de `bodySchema` coincide con el `requestBody` de la operación.
   Una tool no puede pedir otro scope ni otro cuerpo que la ruta que dice reutilizar.
2. **Cobertura completa**: toda entrada declarada tiene `run`; ninguna `run` existe sin entrada
   (el invariante de `registryCoversTools`, aplicado al plano admin).
3. **Snapshot**: `docs/mcp/admin-catalogue.snapshot.json` generado desde la declaración. Renombrar o
   quitar una tool publicada falla el test hasta que el snapshot se actualice en el mismo PR, como
   `docs/mcp/catalogue.snapshot.json` desde el sprint 24.

Además: una ruta de administración de la sección 4.2–4.4 **sin** `audit` en `withDoor` falla el test
de contrato del registro; así el panel y la app no pueden quedarse sin auditoría mientras MCP la
tiene.

### 4.6. Lo que NO se publica, y por qué (esto es la mitad del diseño)

| Excluido | Motivo | Evidencia |
|---|---|---|
| Claves API (crear, editar, revocar, listar) | Una credencial no acuña credenciales: un `027_svc_` filtrado se convertiría en persistencia. Además la creación devuelve el secreto una vez y lo metería en el contexto del modelo. | `guard.ts`: `SERVICE_*_SCOPES` sin `api_keys:*`, con el motivo escrito |
| Backups (estado, ejecutar, simulacro, restaurar) | «a leaked key would otherwise wipe prod». El daño es irreparable y el valor de tenerlo en un agente es bajo. | `apps/admin/src/lib/session-caller.ts` |
| Ajustes: **escritura** | Ningún ajuste está declarado `mcpAccess: 'write'`; el manifiesto manda. Escribir ajustes tampoco es lo que un agente pregunta. | `packages/core/src/settings/catalog.ts` (30 claves: 9 `read`, 21 `none`, 0 `write`) |
| Personas: rol, desactivar, restaurar, purgar | Un cambio de rol o una baja quita acceso; el panel ya lo hace con una guarda de sesión `super_admin` y una confirmación humana. | `users/service.ts` |
| Ajuste de cuota de una persona (`invitation_level`) | Es una decisión de invitaciones que `approve_invitation_request` ya cubre con su propio flujo. | `users/api.ts` |
| Enlace de invitación (`…/link`, códigos QR, invitaciones de miembro, mis peticiones) | Entrega un token; son flujos de la propia cuenta, no de administración. | `invitations/member.ts`, `invitations/join-codes.ts` |
| Dispositivos | No existe un caso de uso de administración de dispositivos ajenos: `/api/v1/devices` es de la cuenta que llama. | `devices/service.ts` |
| Conexiones OAuth de otras personas | Hoy solo se listan y revocan las propias (`/app/settings/connections`). Inventariarlas sería un caso de uso nuevo, no una reutilización. | `packages/core/src/mcp/grants.ts` |
| `admin_run_maintenance` | Purga filas y publica el outbox; es una tarea operativa sin valor para un agente. El estado sí se publica. | `maintenance/service.ts` |

Resultado: **24 tools**. Ni una reimplementa una regla; 22 son lecturas o escrituras reversibles, y 2
son irreversibles y van con preview.

**Alternativa descartada**: publicar solo una lista curada y esconder el resto tras `admin_tools` +
despacho, como hace un endpoint de módulo con sus `optional`. Se descarta porque el plano admin lo
conecta un agente del propietario con un propósito declarado; una indirección de descubrimiento añade
una llamada y un modo de fallo para la audiencia que ya sabe qué quiere. Si el catálogo crece por
encima de ~30 tools, se replantea con el mismo mecanismo que los módulos.

## 5. Decisión 4 — La puerta de `/mcp/admin`

### 5.1. Como está hoy

`handleMcpRoute` resuelve el `Caller` y `adminRefusal` responde **404 uniforme** salvo cuando
`caller.kind === "service"` y `caller.roleCap` es `admin` o `super_admin`
(`apps/admin/src/lib/mcp/handler.ts`). El 404 es el mismo de un módulo oculto: quien no administra no
aprende ni que el plano existe. En `canAdministrate` hay una sola condición, y es la que hay que
mantener.

### 5.2. Por qué un cliente OAuth no puede llegar, y qué lo impide

Cuatro barreras independientes; basta que una aguante:

1. **El verificador OAuth produce `kind: "oauth"`.** `mcpCaller` solo llama a `resolveCaller` (que
   devuelve `service`/`delegated`) cuando el token empieza por `027_svc_`/`027_usr_`; cualquier otra
   cosa pasa por el verificador, y ese `Caller` lleva `kind: "oauth"`.
2. **`canAdministrate` exige `kind === "service"`.** Un `oauth` con un `roleCap` inventado no existe:
   el verificador no lee roles del token.
3. **No hay metadatos de recurso que lo anuncien.** `resourceMetadataUrl(req, "admin")` devuelve
   `undefined` y la ruta `/.well-known/oauth-protected-resource/mcp/admin` responde 404. Un cliente
   no tiene a dónde autorizar, y el `401` de ese endpoint no lleva `resource_metadata`.
4. **Los grants no tienen nada que conceder.** `public.oauth_grants` guarda scopes de módulo
   (`todo:read`, `owe-no:read_write`); no hay ningún scope de administración que un consentimiento
   pueda aprobar, y aunque lo hubiera, `caller.kind` seguiría siendo `oauth`.

La cookie del panel tampoco sirve: MCP no la lee, y un JWT de sesión presentado como `Bearer`
responde 403 «MCP requires an API key or an OAuth token» antes de llegar al plano.

### 5.3. Defensa en profundidad dentro del plano

El rol no basta: **cada tool exige además su scope**, y el catálogo publicado se filtra por
`effectiveScopes(caller)`, que para un service key es la intersección con
`SERVICE_SCOPES[roleCap]` (`guard.ts`). Consecuencias que el diseño fija:

- un `027_svc_` con `roleCap: admin` y scopes recortados no ve ni ejecuta las tools cuyo scope perdió:
  quitar `modules:manage` a la clave apaga siete tools sin tocar código;
- `admin_uninstall_module` y `admin_maintenance_status` solo se publican con `roleCap: super_admin`;
- el caso de uso vuelve a comprobar el rol donde ya lo hace (`isSuperAdmin`, `assertCanInviteRole`):
  el catálogo filtra, el dominio decide.

### 5.4. Los tests de la puerta

Un test por barrera, con el mismo 404 uniforme como aserción:

| Credencial | Esperado |
|---|---|
| clave delegada `027_usr_` | 404 en `initialize`; ninguna tool admin visible |
| token OAuth válido | 404; sin metadatos en `.well-known/…/mcp/admin` |
| JWT de sesión como `Bearer` | 403 (autenticado, no es su superficie) |
| `027_svc_` sin rol de administración | 404 |
| `027_svc_` `admin` con scopes recortados | 200; faltan las tools de los scopes perdidos |
| `027_svc_` `super_admin` | 200; catálogo completo, sin las tools excluidas en la sección 4.6 |
| cualquiera de los anteriores llamando una tool fuera de su catálogo | `Tool … not found`, nunca un 403 que confirme su existencia |

## 6. Retención y coste

### 6.1. Cuántas filas

Solo se escribe **una** fila por escritura de administración. No hay filas por lectura: un agente
leyendo no genera auditoría, o la tabla se comería ella sola el presupuesto.

| Escenario | Escrituras/día | Filas (periodo) | Tamaño con índices |
|---|---|---|---|
| Instancia familiar | ≤ 20 | ~7.300 al año | ~3 MB |
| Onboarding de un club | ~100 durante un mes | ~3.000 ese mes | ~1,5 MB |
| Pico sostenido | 500 | ~182.000 al año | ~90 MB |

Fila típica: ~250–400 B de datos y ~150 B por índice. El free tier de Supabase son 500 MB compartidos;
la tabla no es una preocupación ni en el pico. Sin payload ni PII, un `pg_dump` de la tabla sigue
siendo barato y no contiene secretos.

### 6.2. Cuánto tiempo, y con qué se purga

**365 días.** Es el único registro que responde «quién apagó el módulo» meses después; las otras
tablas del repo guardan 30 o 90 días porque su valor caduca.

La purga va en dos sitios, y ninguna depende de que alguien se acuerde de un botón:

1. **Oportunista en el claim**, un `delete` por rango sobre el índice de `created_at`, como ya hace
   `api_idempotency` en cada claim. Con la tabla casi siempre por debajo del umbral, borra 0 filas y
   cuesta un recorrido de índice.
2. **En la lista de purgas del mantenimiento** (`PURGES` en `packages/core/src/maintenance/service.ts`),
   junto a `outbox.purge` e `invitations.purge`, para que un mantenimiento manual haga el barrido
   completo. Nunca borra `pending` ni `previewed`: una fila sin resolver es evidencia.

La retención es una constante en la migración, no un ajuste: cambiarla es un PR, y 365 no necesita un
panel que la configure.

### 6.3. Qué enseña el panel (tarea 09)

Una página nueva `/panel/activity` (rol `admin`), paginada y filtrable por acción, actor, resultado y
fecha:

| Columna | Contenido |
|---|---|
| Cuándo | `created_at` en la zona del lector (ADR 0008) |
| Quién | nombre del actor + `session`/`service`; un `027_svc_` se muestra por su nombre de clave, nunca por su id |
| Qué | la etiqueta traducida de `action` (el servidor guarda el código; el panel traduce, ADR 0007) |
| Sobre qué | enlace a la persona, el módulo o la invitación cuando el `target` existe todavía |
| Resultado | `succeeded` / `failed` / `denied` / `sin confirmar` / `preview` |
| Id | `request_id` copiable, para cruzar con el log |

Además: una pestaña «Actividad» en la ficha de una persona (filas con ese `target`) y en la de un
módulo; y un aviso en la portada del panel si hay filas `pending` de más de cinco minutos — un «no
sé» que alguien debe mirar.

## 7. Riesgos y qué contiene cada uno

| Riesgo | Contención |
|---|---|
| Un agente ejecuta la acción equivocada | 24 tools, ninguna de quitar acceso a personas ni de tocar credenciales ni backups; descripciones en inglés con el efecto escrito; `destructiveHint` en las dos irreversibles |
| Un agente borra datos de un módulo | Solo `admin_uninstall_module` puede, exige `super_admin`, y solo se ejecuta con un `confirm` que procede de un preview de hace menos de 10 minutos con el mismo payload |
| Un reintento duplica una invitación o una activación | `withIdempotency` sobre `api_idempotency`: mismo key + mismo payload = replay; otro payload = `conflict` |
| Una escritura sin rastro | Claim antes de ejecutar y completar después; una fila `pending` es visible; no hay camino que escriba sin fila |
| Un secreto en el contexto del modelo | Las tres tools que devuelven token lo eliminan; las claves y backups no son tools; el test de redacción cubre respuesta y replay |
| Una clave de servicio filtrada | Solo alcanza lo que su `roleCap` y sus scopes permiten; no puede acuñar claves, ni restaurar backups, ni cambiar roles, ni purgar personas; su bucket es 30 req/min |
| Un `mcp_exposed = read_write` concedido por error | Sigue exigiendo `super_admin` en el caso de uso, no en el catálogo |
| La tabla crece sin control | Una fila por escritura, sin payload, purga por rango, tope de 365 días |
| El catálogo deriva de las rutas | Test contra el OpenAPI generado: mismo scope, mismo cuerpo; snapshot del catálogo |

**Lo que la auditoría no es**: no revierte nada y no guarda el valor anterior. Deshacer es ejecutar la
acción inversa, que también queda auditada. Las dos irreversibles no tienen inversa — por eso llevan
preview.

**Concurrencia**: dos administradores a la vez no se pisan porque los casos de uso ya serializan donde
importa (`withRoleLock` en personas, `withInviteTx` en invitaciones, un único `UPDATE` en módulos). El
claim de auditoría no es un candado y no pretende serlo.

## 8. Superficies (paridad de clientes)

| Superficie | Cambio |
|---|---|
| Panel (`/panel`) | Página nueva `/panel/activity` y pestañas de actividad en persona y módulo (tarea 09). El resto no cambia. |
| App Android | No cambia. La sección Administración sigue leyendo `/api/v1`; la auditoría no se pinta en la app en este sprint. |
| PWA (`/app`) | No cambia. `/app` no administra la instancia. |
| MCP | Plano `/mcp/admin` con 24 tools (tarea 08) y su catálogo documentado. |
| i18n (9 idiomas) | Etiquetas de acción de la página de actividad y sus filtros (tarea 09). El servidor no localiza. |
| Contrato / OpenAPI | No cambia: no se añade ni se toca ninguna ruta de `/api/v1`. El catálogo MCP se documenta en `docs/mcp.md` (tarea 09). |
| Landing | No cambia. No es una capacidad pública ni cambia el estado de ningún módulo. |

## 9. Tareas que abre

| # | Qué hace | Depende de |
|---|---|---|
| 07 | Migración `0050_admin_actions.sql`, helper `recordAdminAction`, `audit` en `withDoor`, purga en `PURGES`. Tests: claim/completar/pending, RLS, retención. | 06 |
| 08 | `/mcp/admin` con el catálogo, idempotencia y redacción; el cambio de guarda de `maintenance/status`; tests de puerta y de contrato OpenAPI. | 07 |
| 09 | Panel de actividad; `docs/mcp.md` §3, §8 y una sección del catálogo de administración; `docs/api/README.md` §10.1 y §10.3. | 08 |

## 10. Verificación de esta tarea

Ejecutado y leído:

- `node scripts/check-ai-docs.mjs` — pasa (manifiesto 1.2.0, 5 punteros comprobados).
- Rutas y símbolos citados comprobados contra el repo en `origin/staging` (`1a4593ae`); las tres
  rutas que todavía no existen (`packages/core/src/mcp/admin/catalogue.ts`,
  `docs/mcp/admin-catalogue.snapshot.json`, `supabase/migrations/0050_admin_actions.sql`) son
  entregables de las tareas 07 y 08, no código actual.
- PR [#362](https://github.com/rferic/027apps/pull/362) contra `staging`, commit `72d42465`: `admin`,
  `android`, `supabase`, `ai-docs`, `guard-secrets`, `commitlint` y Vercel en verde; `release` omitido
  por el evento.

No ejecutados en este worktree, y por qué: `node scripts/check-openapi.mjs` invoca `tsx` y este
worktree no tiene `node_modules`; el cambio no toca ninguna ruta de `/api/v1`, así que el documento
generado no puede cambiar, y el PR lo ejecuta en CI (se comprueba en verde antes de cerrar). `pnpm
lint`, `pnpm tsc`, `pnpm test` y `pnpm --filter admin build` tampoco aplican: solo se añaden dos
ficheros Markdown bajo `docs/`. `pnpm i18n:check` no aplica por el mismo motivo; las cadenas nuevas
llegan con la tarea 09.

Pendiente: revisión por un segundo agente (DoD de Docs) y aprobación del propietario de las
decisiones de la sección 4.6.

## 11. Preguntas abiertas para el propietario

1. **Claves API fuera del catálogo**: ¿las dejamos fuera del todo, o publicamos solo listar y revocar
   con `super_admin`? — Recomendación: fuera. Una credencial no acuña ni gestiona credenciales, y
   crear una obliga a devolver el secreto al modelo.
2. **Backups**: ¿estado de solo lectura en `/mcp/admin` (relajando `GET /backups` a service key), o
   nada? — Recomendación: nada en esta fase; es operación de panel y su daño es irreparable.
3. **Personas**: ¿confirmas que un agente no cambia roles ni desactiva a nadie, ni siquiera con
   `super_admin`? — Recomendación: sí; leer personas y crear invitaciones, nada que quite acceso.
4. **`admin_run_maintenance`**: ¿lo publicamos? — Recomendación: no; el estado sí, la purga no.
5. **Retención**: ¿365 días, o prefieres 90 como el resto? — Recomendación: 365; es el único registro
   que explica un cambio meses después y cuesta 3 MB al año.
6. **Undo real**: ¿quieres que la auditoría guarde el valor anterior para poder revertir desde el
   panel? — Recomendación: no; guardaría datos personales y secretos en reposo, y las acciones
   reversibles ya tienen su inversa auditada.
7. **`admin_install_module`**: ¿lo dejamos? — Recomendación: sí; solo acepta una `key` empaquetada con
   digests verificados, nunca un manifiesto del modelo.
