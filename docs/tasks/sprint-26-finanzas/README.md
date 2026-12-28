---
id: sprint-26-finanzas
titulo: Un módulo de finanzas: extractos bancarios, reglas y sobres
area: core + web + app
estado: cerrada 2026-12-15 · 15/15 tareas · en producción (v0.26.52, 2026-12-20)
spec: docs/tasks/sprint-26-finanzas/spec.md
plan: docs/tasks/sprint-26-finanzas/spec.md
---

# Sprint 26 — Finanzas

El propietario quiere saber **dónde se va el dinero** sin llevar una hoja de cálculo. La familia
tiene una o varias cuentas compartidas, dentro de ellas cuentas bancarias, y cada mes llegan
extractos en PDF o en CSV. Hoy eso se lee a mano. Este sprint diseña e implementa un módulo que sube
el extracto, extrae cada movimiento **en la petición**, devuelve la revisión al cliente y solo
escribe cuando el usuario confirma; de cada confirmación aprende para que el mes siguiente se
clasifique solo. Nada del extracto se guarda: ni el fichero, ni la respuesta del modelo.

**Estado.** El sprint queda cerrado con 15/15 tareas y en producción desde el 2026-12-20
(v0.26.52), incluida la tarea 15 (landing, documentación del paquete, demo y auditoría de
seguridad). La [spec](spec.md) recoge las decisiones del propietario cerradas con el prototipo
clicable, que es local y vive fuera del repositorio (sus PNG de pantallas no se versionan). El
número 26 se asigna con este directorio (regla de
[`docs/tasks/README.md`](../README.md)); la rama es `sprint/26-finanzas`.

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
- El **Core de IA** ya mergeado: `ai_connectors` y `ai_usage` (0051 y 0052 con los cinco
  proveedores `openai`, `gemini`, `opencode_console`, `anthropic` y `openrouter`), gateway con
  hosts fijos, tope y fallback, y API de administración.
- El **módulo Finanzas** ya mergeado: paquete y DDL 1.0.0–1.6.0, catálogo 14 × 69 (1.14.0), motor de reglas,
  extracción CSV/XLSX/PDF con respaldo de visión por IA, confirmación idempotente, API
  `/api/v1/finances` con catálogo, conceptos, reglas, movimientos, informe y CSV, hooks de demo
  (1.6.0) y superficies panel, app Android, PWA y MCP de solo lectura.

## Lotes y tareas

Cada tarea declara sus tres superficies ([`client-parity.md`](../../conventions/client-parity.md))
y sus cadenas en los nueve idiomas. La aceptación de cada una está en el
[desglose de la spec](spec.md#15-desglose-de-tareas) y se repite aquí como puerta del lote.

### Lote 0 — Core: conectores de IA (base de todo lo demás)

| # | Tarea | Entregable | Aceptación |
|---|---|---|---|
| 01 | `ai_connectors` y `ai_usage`: migraciones 0051, 0052 (check de proveedor para `anthropic` y `openrouter`) y 0053 (separa conector y modelo; `ai_usage.model`) | Tablas, RLS cerrada y revoke, clave cifrada, `key_status`, estados, tope, archivo, API de administración con endpoint de modelos por conector, auditoría, Ajustes → IA con rejilla de proveedores (sin modelo; Probar con modelo de prueba por defecto) y Uso de IA en Platform | Rejilla de cinco proveedores con logos oficiales, clave visible con mostrar/ocultar que nunca se devuelve y solo `last4` guardado/mostrado como `····last4`, sin campos de modelo/precios/máximos en el conector, opciones avanzadas plegables (tope y moneda), Probar/Editar/Archivar; modelos del proveedor con host fijo y fallback curado; Uso de IA global con filtro de módulo, modelo, outcomes `ok|cap_blocked|quota|rate_limited|error`, tokens y coste estimado/reservado y real en €, 13 meses sin contenido; la clave no sale nunca en claro; `revoke all` + RLS sin política; cada escritura deja `admin_actions` |
| 02 | Gateway de IA: hosts fijos de los cinco proveedores, fallback, sin-saldo y tope | Una interfaz interna; 401/402/429 detectados, estado «sin saldo» con fecha, sin bucles; tope con cota superior antes de llamar; clave que no descifra falla cerrada | Con dos conectores falsos, un 402 cae al segundo; sin tope no hay llamada; sin clave no hay petición; `api.anthropic.com` (Messages API) y `openrouter.ai` (compatible OpenAI) son hosts fijos, sin `base_url` |

### Lote 1 — Módulo, reglas y extracción

| # | Tarea | Entregable | Aceptación |
|---|---|---|---|
| 03 | Manifest (1.6.0, dos scopes) con ajustes genéricos más `finances.ai` (sin `ai_connectors`; `max_file_mb` 1–4, defecto 4; `max_pages` 60), paquete y migración 1.0.0 | Cuentas, miembros y `member_events`, cuentas bancarias, sobres, `category_groups` + catálogo (14 × 60), cinco atributos, API de miembros, RLS, `MODULE_PAGES`, icono y slot `graphite` | Instalar/activar/desinstalar limpio; RLS en todas las tablas; 14 grupos y 60 hojas en la semilla, los nueve locales y el test que cuenta (con `banca` y `finance.fees` en `finance`); `public_names` en los nueve; `assets/icon.svg` es la G copiada sin cambios y el test del manifest comprueba icono y `graphite`; `graphite` es el noveno slot en `MODULE_COLORS`, esquema, `module-system.md`, `--module-graphite` y el DS; ajustes sin `ai_connectors`, `finances.ai` para conector/modelo y `max_file_mb` 1–4 con 4 por defecto; alta por email sin filtrar existencia; último owner protegido |
| 04 | Motor de reglas y migración 1.1.0 | Normalización versionada, prioridad, excepciones ancladas a cuenta e importe, conceptos variables según el diccionario `concept_patterns` sin regla de concepto | Tabla de casos en verde; dos Bizum confirmados con categorías distintas no crean regla y el segundo no hereda el primero; al desmarcar el concepto, la siguiente confirmación crea la regla; una regla explícita con ancla de importe o contraparte sí se aplica; la extracción propone por regla y la confirmación crea/actualiza reglas salvo en conceptos variables |
| 05 | Extracción CSV/XLSX (camino principal; incluido el CSV real de CaixaBank `Concepto;Fecha;Importe;Saldo`, `;`, 4 cabeceras, `dd/MM/YYYY`, negativo = gasto) | Parser determinista, checksum, confianza, `identical_in_batch`, revisión y token firmado; **no escribe nada** | Un CSV de fixture (y uno de CaixaBank) extrae y revisa; dos filas idénticas llegan marcadas; un concepto variable lleva `category_variable` y nunca sale `high`; antes de confirmar la base sigue vacía (salvo `ai_usage`); el token caduca |
| 06 | Extracción PDF/OCR (respaldo del CSV/XLSX) | Capa de texto, OCR, IA, esquema zod y dependencias con licencia; no se retiene la respuesta | Un PDF de fixture extrae; categoría desconocida queda sin categoría; un concepto variable nunca sale `high`; la respuesta cruda no se guarda |

### Lote 2 — Confirmación

| # | Tarea | Entregable | Aceptación |
|---|---|---|---|
| 07 | Confirmar (migración 1.2.0) | Validación, deduplicación contra existentes con ordinal de lote, transacción única (`imports` + `movements` + reglas + upsert de `category_variable`), idempotencia y acuse de checksum | Dos filas idénticas crean dos movimientos; reimportar el mismo mes crea 0 y lista los omitidos; una fila inválida no deja nada; doble confirm con la misma clave no duplica; `category_variable: false` quita la marca y crea la regla con actor y fecha |

### Lote 3 — Superficies

| # | Tarea | Entregable | Aceptación |
|---|---|---|---|
| 08 | Revisión en cliente (panel) y corrección | Editar/quitar filas, aviso de idénticas, aviso de categoría variable e interruptor variable / «este concepto siempre es X, recuérdalo», pastillas de grupo (con «no es gasto» en `banca.*`), `learn_rule`, acuse de checksum, confirmar; `PATCH /movements` después | 20 filas se confirman en una acción; el aviso permite quitar una idéntica; la fila variable muestra «categoría variable: no se recordará» y sus dos toggles; sin acuse no se confirma un checksum no verificado; recargar la revisión la pierde |
| 09 | Panel: cuentas, miembros, importaciones, Movimientos (`/panel/finances/movements`), reglas, ajustes genéricos del módulo, conceptos variables y dashboard | Páginas de módulo (con su `MODULE_PAGES`), alta/roles/bajas, ajustes estándar (sin picker de conectores), widget, filtros comunes con botón «Filtros»/modal/chips; migración 1.3.0 (`concept_patterns`, 27 patrones sembrados marcados variables) y API `GET /concepts` + `PATCH /concepts/{id}` | Cada ruta abre con sesión, incluida `/panel/finances/movements` en `admin_pages`; miembros y roles funcionan; ajustes genéricos con `max_file_mb` 1–4 y aviso exacto de 4 MB antes de subir; Movimientos tiene listado filtrado, detalle y corrección; la sección «Conceptos variables» lista patrón, motivo, autor y fecha y permite quitar la marca; el toggle registra `updated_by`/`updated_at` y la siguiente importación se comporta como se espera |
| 10 | Informe por sobre y año, con exportación y filtros comunes | Filtros por rango de fechas, varias categorías agrupadas con seleccionar todo, atributos cerrados y sobre (botón «Filtros» y chips quitables); coste anual por sobre, bloque de trabajo, bloque de banca, agrupación por beneficiario, CSV | El informe cuadra con los movimientos y excluye los internos, el trabajo y la banca del total de consumo; banca va junto a trabajo y por encima de internos; CSV con las mismas cifras y filtros |
| 11 | API `/api/v1/finances` + OpenAPI | Extracción, confirmación, imports, miembros, catálogo localizado, conceptos variables, idempotencia, envelope y filtros comunes del informe | `pnpm check:openapi` en verde; `POST /imports` exige `Idempotency-Key`; el catálogo llega traducido; `GET /concepts` y `PATCH /concepts/{id}` documentados; `POST /extract` limita a `finances.max_file_mb` (1–4, defecto 4 MB) y por encima de 4,5 MB responde 413 |
| 12 | App Android | Pantalla del módulo, miembros (owner), extracción, revisión en ViewModel, Movimientos con filtros/detalle/corrección, informe con filtros y widget | APK con `versionName` y `Changelog.kt`; extraer un PDF deja la revisión en memoria; el owner echa y cambia roles; Movimientos e informe usan botón «Filtros» con hoja inferior y chips; corrección donde la API lo permite; recargar la pierde |
| 13 | PWA (`/app`) | Extracción, revisión en memoria, Movimientos con filtros/detalle/corrección, informe con filtros y miembros (owner) | Mismo flujo que la app sin widgets ni FCM; botón «Filtros» con hoja inferior y chips quitables; corrección donde la API lo permite; categorías en el idioma de la petición |

### Lote 4 — Cierre

| # | Tarea | Entregable | Aceptación |
|---|---|---|---|
| 14 | MCP del módulo | Tres tools `read`: `finances_list_accounts`, `finances_list_movements` y `finances_report`; `docs/mcp.md` y catálogo | Las tres empiezan por `finances_`, responden con `finances:read`, ninguna `write` y el snapshot pasa |
| 15 | Landing, documentación y auditoría | Catálogo de `docs/ai/landing.md`, docs del paquete, auditoría de seguridad, `verify-local.sh` | La landing solo afirma lo entregado; auditoría sin hallazgos altos abiertos |

## Mejoras posteriores

- **Petición 171 — extracción en fases sin estado (2026-12-18).** Tras los dos fallos de tiempo de
  staging, CSV/XLSX se extraen con tres llamadas cortas (`/extractions`, `/extractions/part`,
  `/extractions/complete`) unidas por tokens firmados de 30 minutos; el servidor no guarda el
  extracto ni los trozos y no hay trabajo de limpieza. `/extract` sigue igual para PDF y clientes
  antiguos, con `?deterministic=1` como respaldo determinista. Panel, PWA y Android muestran
  «Interpretando lote X de Y»; la app sube a 0.26.33. El módulo sigue en 1.12.0 y no hay migración.
- **Petición 174 — cuadre falso en extracción por partes (2026-12-18).** El CSV de CaixaBank de
  375 movimientos marcaba `checksum.mismatch` al derivar cada parte su propio saldo de apertura y
  cierre (o leer `Saldo disponible` como saldo del extracto) y fusionar el primero con el último.
  El prompt v5 pide conservar el orden exacto de la parte y rellenar saldos/totales solo si el
  texto los etiqueta literalmente; la fusión conserva apertura/cierre solo si coinciden todos los
  valores no nulos y totales solo si todas las partes declaran el mismo valor no nulo, descartando
  el resto a `null` para derivar saldos y continuidad de las filas. Fixture anonimizado de 375
  filas y pruebas en `/extract` y `complete`; la app sube a 0.26.36. Módulo 1.12.0 sin migración.
- **Petición 176 — más variedad en el grupo `shopping` del catálogo (2026-12-18).** El
  propietario echó en falta variedad en las categorías de compras. La spec §5.1 y el
  generador añaden ocho hojas después de `shopping.personal_care` (`shopping.home`,
  `shopping.sports`, `shopping.toys`, `shopping.books`, `shopping.gifts`,
  `shopping.jewelry`, `shopping.pets` y `shopping.general`) con sus nueve traducciones e
  iconos ya existentes en la paleta (74 sin cambios); el catálogo pasa de 60 a 69 hojas.
  La nueva migración `1.14.0` (`sql/015-other-transfers.sql`) añade la hoja de gasto `otros.transferencias` («Transferencias»), separada del traspaso interno entre cuentas propias; es aditiva e idempotente. La migración `1.13.0` (`sql/014-shopping-categories.sql`) es aditiva e idempotente
  sin renumerar filas existentes (las migraciones aplicadas 001, 008 y 009 quedan
  congeladas con sus digests) y su `down` solo borra las ocho claves si ninguna regla ni
  movimiento las usa. En staging hay que desplegar el paquete y actualizar el módulo
  (`POST /api/v1/modules/finances/upgrade`); sin cambios en la app Android.

## Reglas del sprint

- Cada tarea declara panel, app Android y PWA, y sus cadenas en los nueve idiomas. Olvidar un
  cliente es un defecto, no una decisión.
- Un solo PR por sprint, en draft contra `staging` desde el arranque; acumula los cambios y se
  squash-mergea a `staging` una vez con orden del usuario. La promoción a `main` es un PR
  `staging → main`, no un cherry-pick (AGENTS.md, ADR 0010).
- La `key` es **`finances`** y el nombre público **Finances** (D1 resuelta): la `key` se fija en la
  primera migración y no se renombra sin migración. El propietario corrigió la clave técnica de
  `finanzas` a `finances` el 2026-12-15, antes de producción: las migraciones 1.0.0–1.6.0 se
  editaron en su sitio (manifest 1.6.0) y **staging debe desinstalar `finanzas` con el build
  anterior y reinstalar `finances`**.
- La privacidad no es un ajuste opcional: **el extracto no se guarda nunca** (ni fichero, ni copia
  temporal, ni respuesta cruda), el IBAN no se persiste y se prefieren proveedores de retención cero
  (spec §4.8 y §9). Cerrar la revisión antes de confirmar la pierde: es el precio aceptado.
  `ai_usage` (conector, tokens, coste; **sin contenido**) es la única escritura antes de confirmar y
  no es un extracto guardado: es la contabilidad que sostiene el tope mensual.
- El MCP de v1 es **solo lectura**: tres tools con `finances:read`. Abrir escritura por MCP necesita
  la confirmación y las reglas en producción y una decisión aparte (spec §11.2).
- Lo que no entre se anota en las notas privadas del propietario al cerrar.

## Estado de arranque

- [x] [Spec](spec.md) aprobada por el propietario y actualizada con las decisiones del prototipo
  clicable (2026-12-15): conectores de IA como administración del Core con Uso de IA en Platform;
  ajustes genéricos del módulo y límite de 4 MB; filtros comunes y pantalla Movimientos; CSV real
  de CaixaBank como camino principal.
- [x] Privacidad confirmada: el extracto no se guarda nunca, ni el fichero ni la respuesta cruda.
- [x] T1–T14 mergeadas en `staging` (incluidas `banca`, `concept_patterns`, panel, informe,
  Android, PWA y las tres tools MCP). T15 en su PR de cierre.

Resueltas por el propietario: D1 (nombre **Finances**, slug **`finances`**, `key` **`finances`**
tras la corrección del 2026-12-15),
D2 (MCP solo lectura, tres tools `finances_*`) y D13 (el extracto nunca se guarda).

## Cierre (2026-12-15)

- **Landing y docs.** `docs/ai/landing.md`, `/` y `/self-host` presentan Finanzas con lo
  realmente entregado (cuentas compartidas y bancarias, importación CSV/XLSX/PDF con respaldo de
  visión por IA, revisión en memoria y confirmación explícita, reglas y conceptos variables,
  sobres, Movimientos con filtros, informe con coste anual/desglose/CSV y superficies panel, app,
  PWA y MCP de solo lectura). La ficha usa el logo G en `graphite` y texto; las capturas reales
  de la PWA (`/app`) se añadieron después en el PR de landing del 2026-12-17.
  `packages/finances/README.md`, `docs/api.md`, `docs/mcp.md`, `docs/settings.md` y
  `docs/api/README.md` reflejan el manifest 1.6.0, las migraciones 1.0.0–1.6.0, los cuatro ajustes
  genéricos y `finances.ai` sin `ai_connectors` y las rutas realmente implementadas (sobres y reglas manuales sin
  alta en v1, anotadas en el backlog).
- **Demo.** Migración 1.6.0 (`sql/007-demo.sql`) con `seed_demo(ids)` y `clear_demo()`, registrados
  en el manifest: cuenta `Familia Demo` con Ana/Luis/Marta, dos cuentas bancarias, cuatro sobres,
  una regla aprendida, una importación confirmada y diez movimientos españoles realistas
  (consumo, ingreso, ahorro `banca`, trabajo y traspaso interno). Idempotente; `clear_demo()` borra
  solo esa cuenta. Prueba en `packages/db-tests/src/demo/service.test.ts` y contrato/digests en
  `manifest.test.ts`.
- **Auditoría.** Informe en [`security-audit.md`](security-audit.md): sin hallazgos críticos,
  altos ni medios; RLS en las doce tablas, sin fichero/respuesta cruda/IBAN completo/clave
  expuesta, scopes, idempotencia, rate limit y auditoría respetados. Se añadió la prueba de
  aislamiento RLS de `imports`, `movements` y `movement_decisions`; quedan anotados dos riesgos
  residuales aceptados (diccionario global de conceptos y un IBAN que llegara dentro de un
  concepto tras confirmar).
- **Revisión de staging — iconos y colores (1.7.0).** Manifest 1.7.0 con la migración
  `008-category-icons.sql`/down y digests; semilla generada desde la tabla §5.1 (columnas Color e
  Icono) y `scripts/icon-palette.mjs`; API con `group.color_slot`, `group.icon` y `leaf.icon`;
  página `Categorías` del panel (`MODULE_PAGES`, `admin_pages`, navegación de sección);
  iconos/colores en selectores e informe de panel, PWA y Android; 6 cadenas nuevas en los nueve
  idiomas del módulo y las nuevas de la pantalla de panel en el catálogo del Core; OpenAPI
  regenerado; pruebas de catálogo, iconos, API, UI, Android y OpenAPI. Staging debe
  actualizar/reinstalar el módulo para aplicar la migración y la semilla (la base de staging no se
  toca desde este PR).
- **Revisión del propietario — 14 colores únicos (1.8.0).** Manifest 1.8.0 con la migración
  `009-category-palette.sql`/down (amplía `category_groups.color_slot` a 14 tokens y asigna un
  color distinto a cada grupo; `envelopes.color_slot` conserva sus ocho tokens) y digests; semilla
  de 1.0.0 y catálogo regenerados desde §5.1; tokens CSS `--module-*`/`.fin-slot-*` de panel y PWA
  con luz/oscuridad y colores distintos por tema; mapa de Android con los 14 slots; OpenAPI con el
  enum de 14 tokens; pruebas de catálogo (14 grupos/14 colores únicos, contraste y duplicados),
  migración 1.7.0→1.8.0 y `down`, API, componente de panel y Android. Staging debe
  actualizar/reinstalar el módulo para aplicar 1.8.0 (la base de staging no se toca desde este PR).
- **Verificación local.** `scripts/verify-local.sh` instala/activa Finanzas si hace falta (y
  restaura el estado al terminar si lo cambió) y recorre el camino feliz: cuenta, cuenta
  bancaria, miembro por email, extracción del fixture CSV, confirmación idempotente, movimientos,
  informe con cifras esperadas, exportación CSV, catálogo/conceptos/sobres. Ejecutado contra el
  stack local (servidor del worktree en el puerto 3104): **todo en verde**; al terminar el módulo
  volvió a su estado previo (no instalado), se borraron la cuenta QA y los usuarios
  `qa-verify*`. Las suites `db-tests` de Finanzas (`finances.test.ts` 8/8,
  `finances-confirm.test.ts` 9/9) y la prueba nueva de demo (1/1) también en verde.

## Paridad Android del selector de IA (0.26.31)

`finances.ai` deja de ser una fila de solo lectura en la app Android: en **Módulos → Finanzas**
se edita con el mismo contrato que `FinancesAiSetting` del panel (`apps/admin/src/lib/finances-ai.ts`).
Se elige conector activo (con aviso y enlace a Administración → IA si no hay ninguno) y modelo
cargado desde `GET /api/v1/settings/ai/connectors/{id}/models`, con catálogo curado de respaldo y
opción «Otro modelo…». Los modelos conocidos rellenan precios y límites; uno desconocido exige
precios manuales y límites válidos (entrada ≥ 1000, salida ≥ 100). Admite respaldos ordenados
(añadir, quitar, subir, bajar) y guarda el objeto JSON validado con el `PATCH` de ajustes del
módulo que la app ya usaba.

## Cierre en producción (2026-12-20, v0.26.52)

- Módulo **Finanzas 1.14.0** activo en producción con la migración aditiva 015 y la categoría
  `otros.transferencias`; sin migraciones globales pendientes.
- Extracción CSV/XLSX por fases con estructura determinista firmada como base cuando la lectura
  de la IA rompe la continuidad, conservando las propuestas de categoría; revisión reanudable en
  dispositivo, barra de porcentaje por verificaciones, spinner de análisis y paso 3 centrado en
  movimientos pendientes con avisos que llevan al primero.
- Filtros comunes con selector de rango de fechas y búsqueda por concepto (insensible a
  mayúsculas y acentos) en movimientos, informe y acción en bloque; campo de últimos 4 dígitos con
  teclado numérico en Android y `inputMode` numérico en PWA/panel.
- Release firmada `v0.26.52` con APK Android `0.26.52`. El trabajo abierto del sprint sigue en las
  notas privadas del propietario (alta y edición de sobres y alta manual de reglas).
