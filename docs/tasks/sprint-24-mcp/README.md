---
id: sprint-24-mcp
titulo: Servidor MCP con las tools declaradas en el manifest de cada módulo
area: core + web
estado: cerrada 2026-12-10 · 10/10 tareas · OAuth añadido por decisión del dueño · en producción (4c766b9b)
spec: docs/superpowers/specs/2026-10-26-mcp.md
plan: docs/superpowers/specs/2026-10-26-mcp.md
---

# Sprint 24 — Servidor MCP

La landing promete «API v1 **and the MCP server**» y `docs/api/README.md` confirma que el Core
**no expone ninguna ruta `/mcp`**. Este sprint construye el servidor y hace que el manifest de cada
módulo declare qué tools comparte, como pidió el propietario.

## Lo que ya existe (no se reinventa)

- `mcp_tools: [{ name, kind, description, scopes }]` **ya está en el esquema del manifest**
  (`packages/core/src/modules/manifest.ts:144-151`), validado al instalar contra `docs.mcp` del
  propio módulo (`packages/core/src/modules/service.ts:495-500`). Hoy está vacío en los dos módulos.
- `mcp_exposed` es una columna de instancia (`none | read | read_write`) que **nadie consulta**,
  ni el servidor (no existe) ni el gate de llamadas.
- Las claves API (`027_svc_`, `027_usr_`), los scopes por módulo, el rate limit y el error
  envelope ya funcionan; MCP los reutiliza sin OAuth.

## Decisiones de diseño

1. **Fuente de verdad: el manifest.** Las tools viajan con el código del módulo, se validan al
   instalar y no necesitan backfill ni migración. En base de datos queda solo la política de
   instancia.
2. **`mcp_exposed` es el techo, no la lista.** `none` no expone nada, `read` oculta las tools
   `write`, `read_write` las expone todas. Así no hay migración de columna, ni valores obsoletos,
   ni cambios en panel, PWA y DTOs de Android. Apagar una tool concreta en una instancia será
   `mcp_tools_disabled` (aditivo) si se pide.
3. **Fase 1: tools de módulos y descubrimiento.** El catálogo Core de administración queda para
   fase 2: exige `idempotency_keys` y `admin_actions`, tablas que **no existen** hoy, y arrastra el
   inventario de los sprints 21–23.

## Revisión del catálogo (2026-12-09)

Con el servidor ya en `staging` (57 tools, e2e 24/24), el propietario aprobó un giro de catálogo:
pocas tools públicas con descubrimiento por módulo, visibilidad por rol y un contrato que no se
rompa al añadir módulos. El diseño completo y las fases están en
[`plan.md`](plan.md).

Resumen: `/mcp` expone `me`, `list_modules`, `module_tools` y `module_call`; cada
`/mcp/<módulo>` expone las curadas; el manifest declara `audience`, `exposure`, `examples` y la
descripción del módulo; y un snapshot del catálogo en CI impide romperlo sin querer.

## Puertas

- [x] Lote 1: los dos módulos declaran sus tools y la instalación las valida.
- [x] Lote 2: `/mcp` responde `initialize`, `tools/list` y `tools/call` con una clave API.
- [x] Lote 3: el panel enseña qué expone cada módulo y permite cambiar el techo.
- [x] Lote 4: un cliente MCP real (no curl a mano) descubre y ejecuta una tool de cada módulo.

## Lotes y tareas

| # | Tarea | Lote | Entregable |
|---|---|---|---|
| 01 | Declarar `docs.mcp` y las tools de NotNow | 1 | `mcp_tools` con lectura y escritura, validadas |
| 02 | Declarar `docs.mcp` y las tools de OweNo | 1 | `mcp_tools` con lectura y escritura, validadas |
| 03 | Validación de tools en CI | 1 | Test que cruza `mcp_tools`, `docs.mcp` y los scopes |
| 04 | Transporte MCP stateless en `/mcp` | 2 | `initialize`, `tools/list`, `tools/call` |
| 05 | Gate por módulo | 2 | `active` + `mcp_exposed` + acceso + scope, por llamada |
| 06 | Registry tool → caso de uso | 2 | Cada tool mapea a su función de dominio con su zod |
| 07 | Errores y límites | 2 | JSON-RPC con `code` + `request_id`, rate limit por caller |
| 08 | Panel: tools y techo de exposición | 3 | Detalle del módulo con sus tools y selector de techo |
| 09 | Docs: declarar tools y conectar clientes | 3 | `module-system.md`, `api/README.md`, ejemplos de configuración |
| 10 | Prueba con un cliente MCP real | 4 | SDK cliente contra el server local, ambos módulos |

## Fuera de alcance, con motivo

- **OAuth (sprint 07)**: una instancia privada se conecta con una clave API; OAuth solo hace falta
  para conectores alojados por terceros. *(El propietario lo incorporó al sprint el 2026-12-09: ver
  «Cierre».)*
- **Tools de administración del Core**: dependen de tablas que no existen (ver decisión 3).
- **Apagar tools una a una por instancia**: `mcp_tools_disabled` aditivo, cuando se pida.

## Cierre (2026-12-10)

- 10 de 10 tareas entregadas. El catálogo curado quedó en **57 tools declaradas**: NotNow 29 (14 por
  defecto y 15 opcionales) y OweNo 28 (11 y 17), más las 4 de plataforma en `/mcp`.
- **OAuth entró al sprint por decisión del propietario**, aunque el alcance inicial lo dejaba al
  sprint 07: Supabase Auth es el Authorization Server, el Resource Server vive en `/mcp`, y la
  concesión propia (`oauth_grants`) es la fuente de verdad de los permisos: consentimiento por
  scopes, pantalla de Conexiones y revocación inmediata. Un JWT de sesión normal no sirve en `/mcp`.
- Migraciones **aditivas** aplicadas a producción, con backup previo: `0047` (`api_idempotency`),
  `0048` (`mcp_tools_optional_enabled`) y `0049` (`oauth_grants`).
- En producción desde `4c766b9b`; después, #335 (consentimiento tras el proxy), #340 (metadata solo
  OIDC), #346 (selector del techo) y #351 (icono del servidor).
- **Riesgos aceptados** de la auditoría OAuth: los que no se explotan sin una cuenta propia quedan
  documentados en su item, con la cobertura e2e pendiente de la Server Action del consentimiento.
- **Página pública**: `/integrations/ai` con las guías de siete clientes y la sección Soporte de la
  app, que llega a los usuarios con la release **v0.24.3**.

### Fuera de alcance, con motivo

- **Catálogo de administración del Core** (fase 2 del plan): exige `admin_actions` e
  `idempotency_keys`, tablas que no existen.
- **Apagar tools una a una por instancia**: `mcp_tools_disabled` aditivo, cuando se pida.
