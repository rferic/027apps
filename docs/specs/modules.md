# Spec viva — Sistema de módulos

**Estado:** vigente
**Última revisión:** 2026-12-28
**Fuentes:** `docs/ai/module-system.md` (contrato canónico), `docs/flows/new-module.md`,
`docs/superpowers/specs/2026-10-26-modulo-system.md` y `2026-10-24-027apps-design.md` (comportamiento
vigente).

## Requisitos

### REQ-modules-001 — El manifest es el contrato único y se valida mecánicamente

**Estado:** vigente

- **Given** un módulo empaquetado en `packages/<key>/`,
- **When** se valida en CI,
- **Then** su `manifest.json` cumple `docs/ai/manifest.schema.json`, la versión de manifest coincide
  entre esquema y `docs/ai/module-system.md`, y los tests del módulo cubren capacidades, digests y
  migraciones `up`/`down`.

### REQ-modules-002 — Contrato MCP coherente con el catálogo

**Estado:** vigente

- **Given** un módulo que expone herramientas MCP,
- **When** se ejecuta el contrato MCP,
- **Then** `manifest.json`, `packages/<key>/docs/mcp.md` y
  `docs/mcp/catalogue.snapshot.json` cuentan las mismas herramientas, scopes y niveles de exposición;
  `mcp-contract.test.ts` falla si divergen.

### REQ-modules-003 — Instalación, activación, actualización y desinstalación atómicas

**Estado:** vigente

- **Given** un módulo instalado o actualizado en una transacción,
- **When** falla a mitad,
- **Then** no queda registro sin esquema ni ajustes huérfanos; instalar, activar, desactivar,
  actualizar y desinstalar dejan el estado consistente y reversible.

### REQ-modules-004 — Aislamiento RLS en las tablas de módulos y Core

**Estado:** vigente

- **Given** dos usuarios o grupos con datos que comparten emails y fechas,
- **When** uno intenta leer o escribir lo del otro,
- **Then** la RLS y la API lo impiden (sin enumeración) y la suite de aislamiento lo demuestra.

### REQ-modules-005 — Todo módulo empaquetado tiene ficha en la landing

**Estado:** vigente

- **Given** un módulo en `packages/`,
- **When** se ejecuta `pnpm check:landing`,
- **Then** existe su ficha en `apps/admin/src/lib/landing-content.ts`; si está `available` tiene
  textos, al menos tres características, captura real existente y traducción en los ocho locales no
  ingleses; las páginas `/` y `/self-host` usan la misma fuente.

### REQ-modules-006 — Textos de módulo en los nueve idiomas

**Estado:** vigente

- **Given** un texto visible de un módulo,
- **When** se revisa el catálogo i18n,
- **Then** el inglés es la clave y los ocho locales no ingleses tienen exactamente las mismas claves
  y placeholders (`pnpm i18n:check` en verde).

### REQ-modules-007 — Criterios de aceptación de un módulo nuevo

**Estado:** vigente

- **Given** un módulo nuevo declarado terminado,
- **When** se comprueba su definición de terminado,
- **Then** tiene manifest válido, DDL reversible con `group_id` y RLS, ajustes categorizados,
  locales en los nueve idiomas, herramientas MCP con `kind`/scopes si se exponen, ficha pública
  actualizada y auditoría de seguridad sin críticos ni altos; el contrato de referencia es
  `docs/ai/module-system.md`.
