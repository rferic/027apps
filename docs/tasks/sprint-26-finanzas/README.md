---
id: sprint-26-finanzas
titulo: Un módulo de finanzas: extractos bancarios, reglas y sobres
area: core + web + app
estado: planificado 2026-12-14 · spec escrita, pendiente de aprobación del propietario
spec: docs/tasks/sprint-26-finanzas/spec.md
plan: docs/tasks/sprint-26-finanzas/spec.md
---

# Sprint 26 — Finanzas

El propietario quiere saber **dónde se va el dinero** sin llevar una hoja de cálculo. La familia
tiene una o varias cuentas compartidas, dentro de ellas cuentas bancarias, y cada mes llegan
extractos en PDF o en CSV. Hoy eso se lee a mano. Este sprint diseña un módulo que sube el
extracto, extrae cada movimiento **en la petición**, devuelve la revisión al cliente y solo escribe
cuando el usuario confirma; de cada confirmación aprende para que el mes siguiente se clasifique
solo. Nada del extracto se guarda: ni el fichero, ni la respuesta del modelo.

**Este sprint es de diseño.** No hay código, ni migraciones aplicadas, ni pantallas: el entregable
es la [spec](spec.md) aprobable y el desglose de tareas. El número 26 se asigna con este
directorio (regla de [`docs/tasks/README.md`](../README.md)); la rama es `sprint/26-finanzas`.

## Lo que ya existe (no se reinventa)

- El **sistema de módulos** con manifest, DDL versionado, RLS por esquema, scopes, ajustes,
  páginas de panel, widgets, jobs, eventos e i18n: [`docs/ai/module-system.md`](../../ai/module-system.md).
- OweNo (`packages/owe-no`) como módulo de dinero ya ejercitado: dinero en céntimos (ADR 0008),
  RLS por vista de pertenencia, importador de CSV con preview y commit.
- El **cifrado de ajustes** (AES-256-GCM, `SETTINGS_ENCRYPTION_KEY`, `packages/core/src/crypto.ts`)
  que reutiliza el secreto de los conectores de IA.
- La **auditoría de acciones de administración** (`public.admin_actions`, migración 0050) y la
  **idempotencia** de escrituras (`public.api_idempotency`, 0047).
- La **puerta de errores** (ADR 0007) y el **contrato de API** con su check de OpenAPI.

## Lotes y tareas

Cada tarea declara sus tres superficies ([`client-parity.md`](../../conventions/client-parity.md))
y sus cadenas en los nueve idiomas. La aceptación de cada una está en el
[desglose de la spec](spec.md#15-desglose-de-tareas) y se repite aquí como puerta del lote.

### Lote 0 — Core: conectores de IA (base de todo lo demás)

| # | Tarea | Entregable | Aceptación |
|---|---|---|---|
| 01 | `ai_connectors` y `ai_usage`: migración 0051 | Tablas, RLS cerrada y revoke, clave cifrada, `key_status`, estados, tope, archivo, API de administración y auditoría | La clave no sale nunca en claro; `revoke all` + RLS sin política; archivar un conector en uso avisa; cada escritura deja `admin_actions` |
| 02 | Gateway de IA: hosts fijos, fallback, sin-saldo y tope | Una interfaz interna; 401/402/429 detectados, estado «sin saldo» con fecha, sin bucles; tope con cota superior antes de llamar; clave que no descifra falla cerrada | Con dos conectores falsos, un 402 cae al segundo; sin tope no hay llamada; sin clave no hay petición |

### Lote 1 — Módulo, reglas y extracción

| # | Tarea | Entregable | Aceptación |
|---|---|---|---|
| 03 | Manifest (1.2.0, dos scopes), paquete y migración 1.0.0 | Cuentas, miembros y `member_events`, cuentas bancarias, sobres, `category_groups` + catálogo (14 × 60), cinco atributos, API de miembros, RLS, `MODULE_PAGES`, icono y slot `graphite` | Instalar/activar/desinstalar limpio; RLS en todas las tablas; 14 grupos y 60 hojas en la semilla, los nueve locales y el test que cuenta (con `banca` y `finance.fees` en `finance`); `public_names` en los nueve; `assets/icon.svg` es la G copiada sin cambios y el test del manifest comprueba icono y `graphite`; `graphite` es el noveno slot en `MODULE_COLORS`, esquema, `module-system.md`, `--module-graphite` y el DS; alta por email sin filtrar existencia; último owner protegido |
| 04 | Motor de reglas y migración 1.1.0 | Normalización versionada, prioridad, excepciones ancladas a cuenta e importe, conceptos variables según el diccionario `concept_patterns` sin regla de concepto | Tabla de casos en verde; dos Bizum confirmados con categorías distintas no crean regla y el segundo no hereda el primero; al desmarcar el concepto, la siguiente confirmación crea la regla; una regla explícita con ancla de importe o contraparte sí se aplica; la extracción propone por regla y la confirmación crea/actualiza reglas salvo en conceptos variables |
| 05 | Extracción CSV/XLSX | Parser determinista, checksum, confianza, `identical_in_batch`, revisión y token firmado; **no escribe nada** | Un CSV de fixture extrae y revisa; dos filas idénticas llegan marcadas; un concepto variable lleva `category_variable` y nunca sale `high`; antes de confirmar la base sigue vacía (salvo `ai_usage`); el token caduca |
| 06 | Extracción PDF/OCR | Capa de texto, OCR, IA, esquema zod y dependencias con licencia; no se retiene la respuesta | Un PDF de fixture extrae; categoría desconocida queda sin categoría; un concepto variable nunca sale `high`; la respuesta cruda no se guarda |

### Lote 2 — Confirmación

| # | Tarea | Entregable | Aceptación |
|---|---|---|---|
| 07 | Confirmar (migración 1.2.0) | Validación, deduplicación contra existentes con ordinal de lote, transacción única (`imports` + `movements` + reglas + upsert de `category_variable`), idempotencia y acuse de checksum | Dos filas idénticas crean dos movimientos; reimportar el mismo mes crea 0 y lista los omitidos; una fila inválida no deja nada; doble confirm con la misma clave no duplica; `category_variable: false` quita la marca y crea la regla con actor y fecha |

### Lote 3 — Superficies

| # | Tarea | Entregable | Aceptación |
|---|---|---|---|
| 08 | Revisión en cliente (panel) y corrección | Editar/quitar filas, aviso de idénticas, aviso de categoría variable e interruptor variable / «este concepto siempre es X, recuérdalo», pastillas de grupo (con «no es gasto» en `banca.*`), `learn_rule`, acuse de checksum, confirmar; `PATCH /movements` después | 20 filas se confirman en una acción; el aviso permite quitar una idéntica; la fila variable muestra «categoría variable: no se recordará» y sus dos toggles; sin acuse no se confirma un checksum no verificado; recargar la revisión la pierde |
| 09 | Panel: cuentas, miembros, importaciones, reglas, ajustes, conceptos variables y dashboard | Páginas de módulo (con su `MODULE_PAGES`), alta/roles/bajas, selector de conectores, ajustes, widget; migración 1.3.0 (`concept_patterns`, 27 patrones sembrados marcados variables) y API `GET /concepts` + `PATCH /concepts/{id}` | Cada ruta abre con sesión; miembros y roles funcionan; el picker guarda ids válidos; la sección «Conceptos variables» lista patrón, motivo, autor y fecha y permite quitar la marca; el toggle registra `updated_by`/`updated_at` y la siguiente importación se comporta como se espera |
| 10 | Informe por sobre y año, con exportación | Rango de fechas, coste anual por sobre, bloque de trabajo, bloque de banca, agrupación por beneficiario, CSV | El informe cuadra con los movimientos y excluye los internos, el trabajo y la banca del total de consumo; banca va junto a trabajo y por encima de internos |
| 11 | API `/api/v1/finances` + OpenAPI | Extracción, confirmación, imports, miembros, catálogo localizado, conceptos variables, idempotencia, envelope | `pnpm check:openapi` en verde; `POST /imports` exige `Idempotency-Key`; el catálogo llega traducido; `GET /concepts` y `PATCH /concepts/{id}` documentados |
| 12 | App Android | Pantalla del módulo, miembros (owner), extracción, revisión en ViewModel, informe y widget | APK con `versionName` y `Changelog.kt`; extraer un PDF deja la revisión en memoria; recargar la pierde |
| 13 | PWA (`/app`) | Extracción, revisión en memoria, informe y miembros (owner) | Mismo flujo que la app sin widgets ni FCM; categorías en el idioma de la petición |

### Lote 4 — Cierre

| # | Tarea | Entregable | Aceptación |
|---|---|---|---|
| 14 | MCP del módulo | Tres tools `read`: `finances_list_accounts`, `finances_list_movements` y `finances_report`; `docs/mcp.md` y catálogo | Las tres empiezan por `finances_`, responden con `finanzas:read`, ninguna `write` y el snapshot pasa |
| 15 | Landing, documentación y auditoría | Catálogo de `docs/ai/landing.md`, docs del paquete, auditoría de seguridad, `verify-local.sh` | La landing solo afirma lo entregado; auditoría sin hallazgos altos abiertos |

## Reglas del sprint

- Cada tarea declara panel, app Android y PWA, y sus cadenas en los nueve idiomas. Olvidar un
  cliente es un defecto, no una decisión.
- Un solo PR por sprint, en draft contra `staging` desde el arranque; acumula los cambios y se
  squash-mergea a `staging` una vez con orden del usuario. La promoción a `main` es un PR
  `staging → main`, no un cherry-pick (AGENTS.md, ADR 0010).
- La `key` es **`finanzas`** y el nombre público **Finances** (D1 resuelta): la `key` se fija en la
  primera migración y no se renombra sin migración.
- La privacidad no es un ajuste opcional: **el extracto no se guarda nunca** (ni fichero, ni copia
  temporal, ni respuesta cruda), el IBAN no se persiste y se prefieren proveedores de retención cero
  (spec §4.8 y §9). Cerrar la revisión antes de confirmar la pierde: es el precio aceptado.
  `ai_usage` (conector, tokens, coste; **sin contenido**) es la única escritura antes de confirmar y
  no es un extracto guardado: es la contabilidad que sostiene el tope mensual.
- El MCP de v1 es **solo lectura**: tres tools con `finanzas:read`. Abrir escritura por MCP necesita
  la confirmación y las reglas en producción y una decisión aparte (spec §11.2).
- Lo que no entre se anota en [`backlog.md`](../backlog.md) al cerrar.

## Antes de arrancar

1. Aprobación de la [spec](spec.md) por el propietario.
2. Confirmación de los ajustes de privacidad recomendados (sin guardar extractos).

Resueltas por el propietario: D1 (nombre **Finances**, slug **`finances`**, `key` **`finanzas`**),
D2 (MCP solo lectura, tres tools `finances_*`) y D13 (el extracto nunca se guarda).