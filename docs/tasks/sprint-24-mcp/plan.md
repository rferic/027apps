---
id: sprint-24-mcp-plan
titulo: Plan del catálogo MCP — descubrimiento, curado y contrato para módulos que crecen
estado: ejecutado 2026-12-10 (catálogo y OAuth en producción)
---

# Plan del catálogo MCP

El servidor ya existe y funciona (57 tools, e2e 24/24 en `staging`). Este plan no lo rehace:
**cambia cómo se descubre y cómo se mantiene**. El objetivo no es el sprint de hoy; es que el
proyecto pueda sumar módulos durante años sin que el MCP se convierta en un cementerio de
herramientas ni se rompa en silencio con cada cambio.

## Principios

1. **El manifest es la única fuente de verdad.** El catálogo se declara; nunca se hardcodea en el
   servidor ni en el panel.
2. **Pocas tools en el contexto, todas accesibles.** El catálogo por defecto es corto; el resto se
   descubre con esquema y se invoca con validación.
3. **El tipado no se negocia.** Toda llamada se valida contra el `zod` real de su caso de uso. Un
   meta-tool nunca sustituye el esquema: lo entrega.
4. **La autorización vive en el servidor, no en el prompt.** Campos requeridos, sin defaults
   peligrosos, y previsualización en las escrituras de dinero.
5. **Nunca renombrar una tool publicada.** Se añade y se depreca; el contrato se prueba en CI.

## Descubrimiento: híbrido

**Plataforma, en `/mcp`** — cuatro tools, siempre:

| Tool | Qué hace |
|---|---|
| `me` | Quién soy: usuario, roles, módulos a los que tengo acceso |
| `list_modules` | Módulos disponibles, con su descripción y las preguntas que responden |
| `module_tools` | Las tools de un módulo **con su JSON Schema de argumentos** |
| `module_call` | Ejecuta una tool concreta; valida contra su `zod` y devuelve el schema esperado si falla |

**Por módulo, en `/mcp/<slug>`** — las curadas, para quien quiera precisión sin viajes:

| Módulo | Curadas |
|---|---|
| NotNow | `list_groups`, `create_group`, `list_tasks`, `my_tasks`, `get_task`, `create_task`, `update_task`, `claim_task`, `complete_task`, `list_requests`, `request_task`, `accept_request`, `deny_request`, `add_member` |
| OweNo | `list_groups`, `create_group`, `get_group`, `list_members`, `list_movements`, `create_movement`, `update_movement`, `delete_movement`, `get_balances`, `get_summary`, `add_member` |

El resto de tools sigue existiendo, se ve en `module_tools` y se ejecuta con `module_call`. Si se
quiere fijar en el catálogo, se habilita desde el panel por instancia.

**`instructions` en `initialize`.** El servidor envía el flujo que el modelo debe seguir: «para
crear un gasto, obtén `groupId` con `oweno_list_groups`, resuelve participantes con
`oweno_list_members`, y pregunta lo que falte». Es el sitio estándar para enseñar el camino.

## Contrato del manifest

Aditivo sobre `mcp_tools` (sin subir `contract`):

```json
"mcp": {
  "description": "Gastos compartidos entre amigos y familia.",
  "questions": ["¿Cuánto me debe alguien en todos los grupos?", "¿Quién pagó qué?"]
},
"mcp_tools": [{
  "name": "oweno_create_movement",
  "kind": "write",
  "audience": "user",
  "exposure": "default",
  "description": "Registra un gasto. Necesita groupId de oweno_list_groups...",
  "scopes": ["expenses:read_write"],
  "examples": ["Apunta 20 € de cena con Ana y Luis, pagué yo"]
}]
```

- `audience`: `user` | `admin`. El plano admin se sirve aparte y exige rol.
- `exposure`: `default` | `optional`.
- `examples`: preguntas reales que la tool resuelve; sirven de documentación y de test.
- `mcp.description` y `mcp.questions`: lo que `list_modules` devuelve para que el modelo sepa a
  quién preguntar.

Validación estricta en `manifestSchema` con `superRefine`: nombres únicos, scopes declarados,
`kind` coherente con el scope, `audience` válida, y toda tool presente en `docs.mcp`.

## Preguntas agregadas y entre módulos

«¿Cuánto me debe Javi en todos los grupos?» se resuelve de dos formas, y las dos deben existir:

1. **Composición por el modelo** (base, sin código nuevo): `me` → `oweno_list_groups` →
   `oweno_get_balances` por grupo → suma. Funciona hoy y sirve para preguntas imprevistas.
2. **Tools de consulta declaradas** (para lo frecuente): el módulo puede declarar lecturas
   agregadas, por ejemplo `oweno_balance_with_member`, que devuelve el saldo por grupo y el total
   en una sola llamada. No es magia genérica: es una tool de negocio como cualquier otra, con su
   esquema y su descripción.

Regla de diseño: si una pregunta aparece tres veces en el uso real, se convierte en tool de
consulta. Antes, no.

## Estandarizar el flujo de creación de módulos

Tres piezas, porque una sola no basta:

1. **`AGENTS.md` del repo**: al crear o cambiar un módulo, el agente **debe preguntar** si expone
   MCP, qué tools, con qué audiencia y exposición, y documentarlas. Sin respuesta, no hay módulo.
2. **`docs/ai/module-system.md`**: checklist con ejemplo completo y los errores que ya nos han
   costado un PR.
3. **CI que lo impide**: `mcp-contract.test.ts` valida manifest, docs, registry, coherencia de
   `kind`/scopes y el snapshot del catálogo.

## No romper el MCP

- **Snapshot del catálogo**: `docs/mcp/catalogue.snapshot.json` generado desde los manifests. Un
  test falla si cambia sin actualizar el snapshot en el mismo PR. Renombrar o quitar una tool deja
  de ser un accidente.
- **Deprecación**: una tool publicada no se renombra; se añade la nueva y la vieja queda marcada
  en su descripción durante un ciclo.
- **Registry obligatorio**: `registryCoversTools` ya devuelve 500 si el manifest declara una tool
  sin implementación. El snapshot lo caza antes de desplegar.
- **Plantilla de PR**: casilla «¿afecta al MCP?» con tools nuevas, cambiadas o deprecadas.

## Fases

| # | Entrega | Verificación |
|---|---|---|
| F1 | Manifest aditivo (`audience`, `exposure`, `examples`, `mcp.description/questions`) y curado de NotNow/OweNo | Tests de manifest; snapshot generado |
| F2 | `/mcp` de plataforma: `me`, `list_modules`, `module_tools`, `module_call`, `instructions`; gate por audiencia y rol | Tests de gate y de validación de `module_call` |
| F3 | `/mcp/<slug>` con curadas + `<slug>_list_tools` | Catálogo por endpoint exacto |
| F4 | Panel: dos listas por módulo y switch de opcionales | Tests de panel |
| F5 | Estandarización: `AGENTS.md`, `module-system.md`, plantilla de PR, `mcp-contract.test.ts` | CI en verde y un módulo de prueba que falla si se salta |
| F6 | e2e con cliente real y docs | `/mcp` 4 tools, `/mcp/notnow` 15, `/mcp/oweno` 12, listar el resto, `module_call` con schema, una opcional apagada que se ejecuta y otra que el switch sirve, `/mcp/admin` sin rol → 404 |

## Fuera de alcance, con motivo

- **Catálogo de administración de instancia**: es un sprint propio; requiere inventariar usuarios,
  módulos, claves y backups como tools.
- **OAuth**: una instancia privada se conecta con clave API.
- **`call` sin validación**: prohibido por principio 3.
- **Búsqueda semántica entre módulos**: la composición la hace el modelo; un índice propio es
  sobreingeniería hasta que el uso lo pida.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| El modelo no descubre una tool `optional` | `module_tools` devuelve esquemas y `instructions` enseña el flujo |
| Doble viaje en `module_call` | El catálogo curado cubre el uso diario |
| Un módulo nuevo olvida declarar MCP | `AGENTS.md`, plantilla de PR y checklist; el snapshot solo cubre lo declarado |
| Clientes sin `tools/list_changed` | No se depende de esa notificación: el catálogo es estable por endpoint |
