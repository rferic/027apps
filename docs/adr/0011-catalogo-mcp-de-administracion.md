# ADR 0011 — Catálogo MCP de administración: auditoría de acciones y puerta de rol

**Fecha:** 2026-12-10
**Estado:** Propuesta
**Decisora:** usuario (rferic), pendiente de aprobación
**Base:** [ADR 0004](0004-bordes-y-capa-de-aplicacion.md) (puertas delgadas, zod en el borde, invariantes en el caso de uso) · [ADR 0007](0007-manejo-de-errores.md) (un modelo de error por `code`; el servidor no localiza) · [ADR 0010](0010-entornos-y-ramas.md) (ramas y promoción)
**Resuelve:** la fase 2 del [plan del catálogo MCP](../tasks/sprint-24-mcp/plan.md) que el sprint 24 dejó fuera de alcance, y la tarea 06 del [sprint 25](../tasks/sprint-25-deuda-y-administracion/README.md)

## Contexto

El sprint 24 publicó el MCP de la instancia: `/mcp` (identidad, descubrimiento y despacho) y
`/mcp/<módulo>` (curadas por módulo). El plano `/mcp/admin` quedó **montado y vacío**: la ruta
existe, `initialize` responde, la puerta rechaza con un 404 uniforme a quien no administra y
`tools/list` devuelve cero tools. La fase 2 exige dos piezas que no existen:

1. **Un registro de lo que se hace.** Hoy no hay ninguna tabla de auditoría. Una escritura de
   administración deja rastro solo en el log del servidor (`request_id`, `actor`, `status`), que no
   responde «quién desactivó este módulo» tres meses después.
2. **Un almacén de idempotencia para las escrituras de administración.** `public.api_idempotency`
   (migración 0047) ya existe y `withIdempotency` ya envuelve toda tool `write` de módulo.

El plan del sprint 24 pedía «inventariar usuarios, módulos, claves y backups como tools». La mitad de
esa frase choca con decisiones ya tomadas y escritas en el código:

- `SERVICE_ADMIN_SCOPES` no incluye `api_keys:*`, con el motivo explícito de que una credencial no
  acuña ni gestiona credenciales (`packages/core/src/auth/guard.ts`).
- `requireSessionCaller` bloquea backups, simulacros y restauración a cualquier credencial que no sea
  una sesión: «a leaked key would otherwise wipe prod» (`apps/admin/src/lib/session-caller.ts`).
- `assertCanWrite` de ajustes rechaza cualquier `caller.kind !== 'session'`
  (`packages/core/src/settings/service.ts`).
- Desactivar, restaurar y purgar personas exige sesión `super_admin`
  (`packages/core/src/users/service.ts`).

El panel ya es un cliente de `/api/v1` que llama las rutas de Core **en proceso** con el token de la
sesión; la app Android llama por HTTP. Un catálogo MCP que reimplementara reglas tendría tres
comportamientos para la misma acción. Eso es lo que este ADR impide.

## Decisión

### 1. Una sola tabla de auditoría, escrita desde las puertas

`public.admin_actions` registra **toda** escritura de administración, venga del panel, de la app o de
MCP. Columnas: actor (`actor_kind`, `actor_id`, `actor_role`), `action` (código estable
`<recurso>.<verbo>`), `module_key`, `target_kind`/`target_id`, `payload_hash` (sha256 con el
`fingerprintOf` que ya usa la idempotencia), `via` (`panel`/`app`/`api`/`mcp`, fijada por el
servidor), `request_id`, `outcome` (`previewed`/`pending`/`succeeded`/`failed`/`denied`/`expired`),
`error_code`, `created_at` y `completed_at`.

Se escribe con el protocolo **claim → ejecutar → completar**: la fila `pending` existe antes del
caso de uso, y su cierre lleva el resultado. Un proceso que muere deja una fila `pending` visible, no
una escritura sin rastro. El claim va dentro del `invoke` idempotente, así que un reintento reproduce
la respuesta y no escribe una segunda fila.

La escritura vive en `withDoor` (cubre panel y app, que comparten las rutas de Core en proceso) y en
el despachador del plano admin de MCP. Las dos puertas, un helper, la misma tabla.

`payload_hash` y no el payload: no hay correos, nombres ni valores en reposo, y el hash no permite
reconstruir el dato. La tabla **no es un undo log**: no guarda el valor anterior.

### 2. `idempotency_keys` no se crea: se reutiliza `public.api_idempotency`

La tabla de 0047 ya tiene el contrato que la fase 2 pedía (clave por llamador y endpoint, replay por
payload idéntico, `conflict` por payload distinto, `in_flight` y caducidad de 24 h con purga en el
claim). Una tool de administración usa `endpoint = mcp/admin/<tool>` y nada más. `caller_kind` no
admite `'session'`, así que el panel no adopta `Idempotency-Key` en esta fase; si lo necesita, es un
`alter table` de una línea, nunca una tabla nueva.

Regla de orden, obligatoria: **redactar antes de completar**. La respuesta que se persiste para el
replay es la ya redactada, sin tokens ni secretos.

### 3. El catálogo reutiliza casos de uso; no reimplementa reglas

`/mcp/admin` publica **24 tools** declaradas en un único fichero de Core
(`packages/core/src/mcp/admin/catalogue.ts`), cada una con la operación de `/api/v1` que reutiliza,
el scope que exige, el rol cuando es `super_admin`, y el zod exportado por la capa de API. Nueve
lecturas, trece escrituras reversibles o aditivas y dos irreversibles con preview
(`admin_upgrade_module`, `admin_uninstall_module`), que solo ejecutan con un `confirm` procedente de
una fila `previewed` con el mismo payload y menos de diez minutos de antigüedad.

Se excluyen, con motivo escrito: claves API, backups, escritura de ajustes (ningún ajuste está
declarado `mcpAccess: 'write'`), cambios de rol, bajas y purgas de personas, dispositivos, enlaces de
invitación y `admin_run_maintenance`. La regla de producto: **un agente puede leer, invitar y ajustar
la exposición de un módulo; no puede quitar acceso a una persona, acuñar una credencial ni restaurar
una base de datos.**

El catálogo se ata a la realidad con tres comprobaciones de CI: contrato contra el OpenAPI generado
(mismo scope y mismo cuerpo que la operación que dice reutilizar), cobertura completa
(declaración ↔ implementación) y snapshot en `docs/mcp/admin-catalogue.snapshot.json`, como las tools
de módulo desde el sprint 24.

### 4. La puerta: service key con rol, y nada más

`/mcp/admin` sigue exigiendo `caller.kind === "service"` y `roleCap` `admin` o `super_admin`; todo lo
demás recibe el 404 uniforme. Un cliente OAuth no puede llegar por cuatro barreras independientes: el
verificador produce `kind: "oauth"`, `canAdministrate` exige `service`, el endpoint no publica
metadatos RFC 9728 (`/.well-known/oauth-protected-resource/mcp/admin` responde 404 y el reto `401` no
lleva `resource_metadata`) y `public.oauth_grants` no tiene scopes de administración que conceder.

Dentro del plano, **cada tool exige además su scope** con la misma `authorize` y el catálogo se
filtra por `effectiveScopes`: quitar `modules:manage` a una clave apaga siete tools sin tocar código.

### 5. Retención: 365 días, una fila por escritura

Una fila por escritura, sin payload: ~7.300 filas y ~3 MB al año en uso familiar, ~90 MB en un pico
sostenido de 500/día. Purga por rango en el claim (patrón de 0047) y en la lista `PURGES` del
mantenimiento; nunca borra `pending` ni `previewed`. El panel gana `/panel/activity` con la etiqueta
traducida de cada `action` (el servidor guarda el código, no el texto).

**Alcance en `/mcp/admin` (tarea 08).** El plano de administración registra **toda** llamada a una de
sus tools, lecturas incluidas: quien llama es una credencial de máquina y lo que lee es tan evidencia
como lo que escribe. El despachador abre la fila antes de ejecutar y la cierra con el resultado
(`succeeded`, `failed` o `denied`), con el mismo protocolo claim → completar y el mismo `request_id`.
Una lectura usa el verbo `list`/`get` en su código de acción (`users.list`, `module.get`, …). Las
otras dos puertas siguen como arriba: una fila por escritura. El coste de la tabla sigue siendo el de
las escrituras; un agente que haga veinte lecturas al día añade ~7.300 filas y ~3 MB al año, que la
retención de 365 días acota igual.

## Alternativas consideradas

- **Tabla `idempotency_keys` propia.** Descartada: duplica 0047, obliga a dos protocolos de claim y
  rompe el contrato que `docs/api/README.md` §7 y §10.5 ya documentan.
- **Auditoría solo en la capa MCP.** Descartada: el panel y la app seguirían sin rastro y la misma
  acción tendría dos comportamientos. La auditoría es del dominio, no de una puerta.
- **Guardar el payload (o el valor anterior) para poder deshacer.** Descartada: mete datos
  personales y secretos en reposo para un beneficio que las acciones reversibles ya tienen con su
  inversa auditada. Las irreversibles se protegen con preview, no con un undo.
- **Publicar claves API y backups porque la fase 2 los nombraba.** Descartada: contradice dos guardas
  escritas a propósito. Crear una clave devolvería el secreto al contexto del modelo y una clave
  filtrada podría acuñar más; restaurar un backup desde una credencial es el escenario que
  `requireSessionCaller` existe para impedir.
- **Un catálogo curado con descubrimiento (`admin_tools` + despacho) como en los módulos.**
  Descartada en esta fase: el plano admin lo conecta un agente con un propósito declarado; la
  indirección añade una llamada y un modo de fallo. Se replantea si el catálogo pasa de ~30 tools.
- **Un `call` genérico sin validación.** Prohibida por el principio 3 del plan del sprint 24; ninguna
  tool de este catálogo la necesita.

## Consecuencias

- La tarea 07 añade `supabase/migrations/0050_admin_actions.sql`, el helper de claim/completar, la
  opción `audit` en `withDoor` y la purga en `PURGES`. Tests: claim, cierre, fila `pending`, RLS,
  retención.
- La tarea 08 rellena el catálogo, envuelve las escrituras en idempotencia con redacción previa y
  relaja `GET /api/v1/maintenance/status` de sesión a `authorize` + `roleCap`.
- La tarea 09 pinta `/panel/activity`, actualiza `docs/mcp.md` (§3, §8 y una sección del catálogo de
  administración) y `docs/api/README.md` §10.1/§10.3, y publica la tabla de lo que se puede
  administrar por MCP. Nueve idiomas para las etiquetas; el servidor no localiza (ADR 0007).
- El panel y la app no cambian su contrato: la auditoría se escribe en la puerta que ya existe. El
  contrato de idempotencia de `/api/v1` no cambia: el panel sigue sin `Idempotency-Key` y MCP ya
  cumple §10.5.
- Un `027_svc_` filtrado sigue siendo un riesgo real, pero su alcance queda acotado: no acuña
  credenciales, no restaura backups, no quita acceso y no purga personas; y todo lo que hace queda
  escrito con su `request_id`.
