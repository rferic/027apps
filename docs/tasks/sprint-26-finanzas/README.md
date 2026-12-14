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
extracto, extrae cada movimiento, lo propone clasificado, deja que el usuario lo confirme y
aprende de cada confirmación para que el mes siguiente se clasifique solo.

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
| 01 | `ai_connectors` y `ai_usage`: migración 0051 | Tablas, clave cifrada, estados, tope mensual, archivo y auditoría | La clave no sale nunca en claro; archivar un conector en uso avisa y cae al siguiente; el panel lista con la clave enmascarada |
| 02 | Gateway de IA: adaptadores, fallback y sin-saldo | Una interfaz interna; 401/402/429 detectados, estado «sin saldo» con fecha, sin bucles; tope comprobado antes de llamar | Con dos conectores falsos, un 402 cae al segundo y queda registrado; con el tope agotado no hay llamada |

### Lote 1 — Módulo: cuentas, catálogo e importación

| # | Tarea | Entregable | Aceptación |
|---|---|---|---|
| 03 | Manifest, paquete y migración 1.0.0 | Cuentas, miembros, cuentas bancarias, sobres, catálogo sembrado (13 grupos × 56 hojas), cinco atributos, RLS | Instalar, activar y desinstalar limpio; la suite de aislamiento falla entre cuentas; 56 hojas × 9 idiomas y el test que cuenta coincide |
| 04 | Máquina de estados de importación (1.1.0) | Subida, hash, deduplicación, estados, checksum, reintento, parser CSV/XLSX | Reimportar el mismo mes crea 0 movimientos y deja el estado `review`; un CSV corrupto acaba `failed` con código |
| 05 | PDF, OCR y extracción por IA | Detección de capa de texto, OCR si escaneado, esquema zod, retención de la extracción | Un PDF de fixture extrae; una categoría fuera del catálogo se rechaza; el job borra la extracción cruda a los 30 días |

### Lote 2 — Clasificación

| # | Tarea | Entregable | Aceptación |
|---|---|---|---|
| 06 | Motor de reglas y normalización (1.2.0) | Normalización versionada, prioridad, excepciones ancladas a importe | Tabla de casos en verde; la segunda importación clasifica sin llamar a la IA |
| 07 | Confirmación, excepción y cambio de categoría | Confirmar crea regla; «solo este» no la toca; auditoría de cada decisión | Confirmar un comercio nuevo crea regla y el siguiente import la usa; una excepción no altera la regla |

### Lote 3 — Superficies

| # | Tarea | Entregable | Aceptación |
|---|---|---|---|
| 08 | Bandeja de revisión (panel) | Propuestas, confirmar en bloque, cambiar categoría/atributos/sobre, descartar | 20 propuestas se confirman en una acción; un descarte no crea regla |
| 09 | Panel: cuentas, extractos, reglas, ajustes y dashboard | Páginas de módulo, ajustes en `/panel/modules/finance`, widget de panel | Cada ruta abre con sesión; el ajuste de conector primario y respaldos se guarda |
| 10 | Informe por sobre y año, con exportación | Rango de fechas, coste anual por sobre, bloque de trabajo, agrupación por beneficiario, CSV | El informe cuadra con los movimientos confirmados y excluye los internos y el trabajo del total personal |
| 11 | API `/api/v1/ledger` + OpenAPI | Endpoints, scopes, idempotencia, envelope | `pnpm check:openapi` en verde; una escritura repetida no duplica |
| 12 | App Android | Pantalla del módulo, subida, revisión, informe | APK con `versionName` y `Changelog.kt`; subir un PDF desde el dispositivo deja el extracto en `review` |
| 13 | PWA (`/app`) | Subida, revisión, informe | Mismo flujo que la app sin widgets ni FCM |

### Lote 4 — Cierre

| # | Tarea | Entregable | Aceptación |
|---|---|---|---|
| 14 | MCP del módulo | Tres tools `read`: `finance_list_accounts`, `finance_list_movements` y `finance_report`; `docs/mcp.md` y catálogo | Las tres responden con `finance:read`; ninguna `write`; el snapshot del catálogo pasa |
| 15 | Landing, documentación y auditoría | Catálogo de `docs/ai/landing.md`, docs del paquete, auditoría de seguridad, `verify-local.sh` | La landing solo afirma lo entregado; auditoría sin hallazgos altos abiertos |

## Reglas del sprint

- Cada tarea declara panel, app Android y PWA, y sus cadenas en los nueve idiomas. Olvidar un
  cliente es un defecto, no una decisión.
- Rama por tarea desde `origin/staging`; PR a `staging`; promoción a `main` por cherry-pick, como
  los sprints 24 y 25.
- La `key` del módulo y su nombre público se deciden **antes** de la tarea 03: la `key` se fija en
  la primera migración y no se renombra sin migración (spec §16, D1).
- La privacidad no es un ajuste opcional: PDF no guardado por defecto, IBAN truncado, extracción
  cruda con caducidad y proveedores de retención cero (spec §9).
- El MCP de v1 es **solo lectura**: tres tools con `finance:read`. Abrir escritura por MCP necesita
  la bandeja y una decisión aparte (spec §11.2).
- Lo que no entre se anota en [`backlog.md`](../backlog.md) al cerrar.

## Antes de arrancar

1. Aprobación de la [spec](spec.md) por el propietario.
2. Nombre público y slug (§16, D1), y confirmación de los ajustes de privacidad recomendados.

D2 (MCP) ya está respondida: solo lectura, tres tools (`finance_list_accounts`,
`finance_list_movements`, `finance_report`) con `finance:read` y ninguna de escritura.