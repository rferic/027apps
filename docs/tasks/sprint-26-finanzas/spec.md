# Spec — Sprint 26: módulo de finanzas (extractos, reglas y sobres)

**Fecha:** 2026-12-14 · **Actualizada:** 2026-12-18 (importar como acción general, no pestaña)
**Estado:** Aprobada por el propietario y actualizada con las decisiones del prototipo clicable.
Sprint cerrado con 15/15 tareas: T1–T14 están mergeadas en `staging` y la tarea 15 (landing, docs
del paquete, demo y auditoría) viaja en su PR de cierre. El manifest vigente es la versión 1.14.0
(migraciones 1.0.0–1.14.0: hooks de demo `seed_demo`/`clear_demo` en 1.6.0, icono/color del
catálogo en 1.7.0, paleta de 14 colores únicos por grupo en 1.8.0, presupuestos mensuales por
grupo en 1.9.0, recurrencias en 1.10.0, avisos de extracto en 1.11.0, widget de inicio por grupo
en 1.12.0, 8 hojas nuevas en `shopping` en 1.13.0 y la hoja `otros.transferencias` en 1.14.0).
**Sprint:** [`sprint-26-finanzas`](README.md) · **Rama:** `sprint/26-finanzas`
**Base:** [sistema de módulos](../../ai/module-system.md) · [spec de diseño](../../superpowers/specs/2026-10-24-027apps-design.md) ·
[paridad de clientes](../../conventions/client-parity.md) · [DoD](../../conventions/definition-of-done.md) ·
ADR [0004](../../adr/0004-bordes-y-capa-de-aplicacion.md), [0007](../../adr/0007-manejo-de-errores.md),
[0008](../../adr/0008-fechas-y-moneda.md), [0011](../../adr/0011-catalogo-mcp-de-administracion.md)
**Módulos hermanos:** OweNo (`packages/owe-no`) para el patrón de módulo de dinero, NotNow (`packages/todo`)
para el patrón de módulo de app.

---

## 1. Problema

La familia no sabe dónde se va el dinero sin sentarse a leer extractos. Los bancos entregan PDF y,
cuando hay suerte, CSV o XLSX; cada mes hay que abrir el fichero, teclear cada movimiento en una hoja
de cálculo y clasificarlo a mano. Ese trabajo se abandona en dos meses, y con él la única pregunta que
importa: **¿cuánto cuesta de verdad el coche al año?**

OweNo responde «quién debe a quién» sobre gastos que alguien apunta. No responde «qué he gastado»,
porque no lee el banco, no tiene cuentas bancarias ni importa extractos. Son dos productos distintos y
no compiten: OweNo reparte, este módulo explica.

El producto tiene ya la infraestructura que este módulo necesita: instalador de módulos con DDL y RLS,
ajustes cifrados, auditoría e idempotencia, y un módulo de dinero ejercitado (OweNo). Lo que no existe
es nada de IA: ni conectores, ni gasto, ni una interfaz que un módulo pueda usar sin conocer
proveedores. Este sprint lo diseña y lo fija como base reutilizable.

## 2. Objetivo y alcance

**Objetivo.** Que un miembro de una cuenta compartida suba el extracto de su banco, vea cada
movimiento extraído con una confianza calculada en una revisión que vive en su cliente, lo confirme
y, a partir de ahí, el módulo clasifique solo. Y que pueda responder, entre dos fechas, cuánto se ha
gastado por sobre y cuánto cuesta cada sobre al año. **Nada del extracto se escribe hasta la
confirmación.**

**Dentro de v1**

- Cuentas compartidas con miembros y roles; cuentas bancarias dentro de cada cuenta.
- Subida de extractos PDF, CSV y XLSX; parser determinista para lo tabular (el CSV de CaixaBank
  descargado de su web es el caso principal), IA u OCR para el PDF escaneado.
- Extracción de movimientos que viajan al cliente como **revisión en memoria**; nada se escribe
  hasta que el usuario confirma.
- Checksum del extracto (saldo inicial/cierre y totales contra la suma extraída), con marca de
  incompleto y acuse explícito para confirmarlo.
- Deduplicación por cuenta, cuenta bancaria, fecha, importe y concepto estable; reimportar un mes no
  crea nada.
- Catálogo cerrado de categorías de dos niveles, atributos cerrados y sobres libres para informes.
- Motor de reglas: la confirmación crea regla, la excepción por movimiento gana, el cambio de
  categoría no reescribe el pasado.
- Conectores de IA como administración de instancia en Administración → Ajustes → IA (Core), con
  rejilla de proveedores, clave cifrada, estado, prueba, tope mensual y respaldos; **Uso de IA** en
  la sección Platform del panel con el libro global de gasto.
- Revisión en cliente, panel de cuentas, importaciones y **Movimientos**, informe por sobre y año
  con exportación, y filtros comunes en todas las listas e informes.
- Tres tools MCP de **solo lectura**: cuentas, movimientos filtrados e informe por categoría/sobre.
- Panel, app Android y PWA; nueve idiomas.

**Fuera de v1**

- Conexión bancaria directa (PSD2/open banking). Se importan ficheros, no se sincroniza.
- Guardar el extracto en cualquier forma: ni el fichero, ni una copia temporal, ni la respuesta
  cruda del modelo (decisión 10).
- Escritura por MCP: un movimiento nace de una importación, no de un asistente (§11.2).
- Presupuestos generales y alertas push de gasto; multi-divisa real (una moneda por cuenta) y
  conversión. Los **presupuestos mensuales por grupo de categoría** con avisos en la app sí se
  incorporan por decisión del propietario del 2026-12-17 (§3.15, §6.8).
- Facturas o recibos: solo extractos.
- Edición masiva implícita del pasado por cambio de regla: cambiar una regla
  sigue sin reescribir movimientos. La **reclasificación en lote explícita** de
  movimientos filtrados (con vista previa y confirmación) se incorpora por
  decisión del propietario del 2026-12-17 (§7.5, §11.1).
- Traducción automática de conceptos; el concepto se normaliza, no se traduce.
- Envío de extractos a proveedores de retención desconocida.

## 3. Decisiones del propietario (cerradas, no se reabren)

Estas catorce decisiones están acordadas con el propietario. El documento las desarrolla; ninguna
tarea puede contradecirlas sin una decisión nueva escrita.

1. **CSV/XLSX primero, PDF como respaldo.** Parser determinista cuando el fichero es tabular; IA
   cuando es PDF. OCR solo para PDF escaneados, detectando la capa de texto. Los extractos reales
   de CaixaBank se descargan como CSV desde su web (`Concepto;Fecha;Importe;Saldo`, separador `;`,
   cuatro líneas de cabecera, fecha `dd/mm/YYYY`, importe negativo = gasto); CSV/XLSX es el camino
   principal y PDF/OCR el respaldo.
2. **La IA extrae, no decide.** Los movimientos extraídos vuelven al cliente como una revisión en
   memoria, con confianza calculada; nada se escribe hasta que el usuario confirma. Clasifica la
   regla; la IA solo cuando no hay regla.
3. **Checksum del extracto.** Saldo inicial/cierre y totales declarados se comparan con la suma de
   lo extraído; una diferencia marca el importe incompleto y se ve.
4. **Deduplicación** por cuenta, cuenta bancaria, fecha, importe y concepto estable (sin el hash de
   un fichero que ya no se guarda): reimportar un mes no crea nada. **Dos filas idénticas del mismo
   lote son dos movimientos distintos** (ordinal); la revisión avisa y el usuario decide si una era
   un error de parseo.
5. **Dos dimensiones más sobres.** Una categoría por movimiento de un catálogo cerrado de dos
   niveles (clave + etiqueta i18n), atributos de dominio cerrado (naturaleza, recurrencia,
   fijo/variable, beneficiario y reembolsable) y sobres libres para informes. Etiquetas libres
   rechazadas a propósito. El catálogo cerrado tiene **69 hojas en 14 grupos** (§5.1).
6. **Confianza calculada, no declarada por el modelo.** Alta (regla + checksum bien y concepto que
   no es de categoría variable, o propuesta de la IA con categoría concreta, estimación alta y
   checksum bien), media (comercio nuevo o estimación media/nula, categoría variable, fila
   consistente o checksum no verificable), baja (parseo ambiguo, descuadre, concepto opaco,
   estimación explícita baja). La estimación del modelo (`model_estimate`) se pide como su confianza
   en la categoría y atributos propuestos, alimenta la confianza calculada de las filas propuestas
   por la IA (§8.4) y se muestra en la revisión como «estimación del modelo»; **no se guarda**.
7. **Conectores de IA como administración de instancia del Core, separados del modelo.** No son
   ajustes de usuario ni un ajuste del módulo. Administración → **Ajustes → IA**
   (`/panel/settings/ai`, `admin`/`super_admin`, sección de `settings-sections.ts` con
   `minRole: admin`) gestiona los **conectores**: proveedor + cuenta/credencial + ciclo de vida
   (rejilla de proveedores con sus logos oficiales OpenAI, Google Gemini, Claude/Anthropic,
   OpenRouter y OpenCode Console), campo de clave visible con mostrar/ocultar que nunca se devuelve
   (solo `last4` se guarda en `char(4)` y se muestra como `····last4`), opciones avanzadas plegables
   limitadas a tope mensual y moneda de facturación, y **Probar / Editar / Archivar**. El conector
   no guarda modelo, precios ni máximos de tokens: **el modelo se elige por módulo** en sus ajustes
   (en Finanzas, `finances.ai`: conector → modelo cargado del proveedor a través del conector, con
   precios y límites rellenados desde la respuesta o la lista curada, respaldos ordenados y opción
   «otro modelo» manual). **Probar** valida la credencial con el modelo de prueba por defecto del
   proveedor desde metadatos de código y presupuestos fijos, sin mostrar ningún modelo. **Uso de
   IA** vive en la sección **Platform** del panel (junto a Modules y Backups) y muestra el libro
   global entre módulos: filtro por módulo, resultados `ok|cap_blocked|quota|rate_limited|error`,
   tokens, coste estimado/reservado y real en €; 13 meses y nunca el contenido.
8. **Borrar un conector lo archiva**: nunca se borra de verdad uno en uso; el módulo avisa y cae al
   siguiente; cada importación registra conector y modelo.
9. **Sin saldo**: detectar 401/402/429 de cuota, marcar el conector «sin saldo» con fecha, caer al
   siguiente, sin bucles de reintento, y comprobar el tope en la app antes de llamar.
10. **Privacidad: no se guarda el extracto.** Ni el fichero (tampoco temporal, ni opcional), ni una
    copia, ni la respuesta cruda del modelo. El fichero se procesa en la petición y se descarta; la
    revisión vive en el cliente hasta que el usuario confirma. Claves con el cifrado de ajustes
    existente; se prefieren proveedores de retención cero.
11. **`banca` es dinero que no es consumo.** Un grupo de gasto `banca` para ahorro e inversión, con
    cuatro hojas: Ahorro, Huchas, Inversión y Pensiones. Sus movimientos salen de la cuenta como
    cualquier otro, pero el informe excluye todo `banca.*` del total de consumo y lo muestra en su
    propio bloque, junto al bloque de trabajo y por encima de `internal` (que sigue sin contar en
    ninguno). Las comisiones (`finance.fees`, «Comisiones bancarias») se quedan en `finance` porque
    una comisión es un coste real.
12. **Los conceptos variables no aprenden una regla.** El diccionario `concept_patterns`
    (`pattern`, `match` exacto o prefijo, `category_variable`, `reason`, quién y cuándo) se siembra
    con los patrones genéricos (`BIZUM`, `TRANSFERENCIA`, `TRANSFER`, `PAGO`, `COMPRA`, `RECIBO`,
    `DOMICILIACION`, `CARGO`, `LIQUIDACION` y sus variantes evidentes) marcados
    `category_variable = true` (27 filas). Un concepto variable no crea una regla de concepto al
    confirmar: una Bizum, una transferencia, una liquidación de tarjeta o un adeudo son el mismo
    concepto normalizado para compras muy distintas. La revisión marca la fila «categoría variable:
    no se recordará», su confianza nunca supera `medium` aunque haya coincidido una regla con ancla
    de importe y la extracción nunca propone `high` para ella. El usuario puede marcar un concepto
    como variable o elegir «este concepto siempre es X, recuérdalo» desde la revisión; el panel
    lista los conceptos variables para quitar la marca y la API expone lectura y alternado. Una
    regla explícita con ancla de importe o de contraparte sí se aplica (§7.6).
13. **Los ajustes del módulo son los estándar y el modelo de IA es uno de ellos.** No hay página
    propia de ajustes ni ajuste `finances.ai_connectors`: la página estándar `/panel/modules/finances`
    incluye un control propio para `finances.ai` (conector → modelo cargado del proveedor a través
    del conector, precios y límites auto-rellenados con override avanzado, respaldos ordenados y
    enlace a Administración → IA para crear conectores). Los demás ajustes son `default_currency`,
    `ocr_enabled`, `max_file_mb` (`min 1`, `max 4`, por defecto `4`) y `max_pages` (por defecto
    `60`). El límite de 4 MB existe porque el cuerpo de petición de Vercel Functions es de 4,5 MB
    por defecto y por encima responde 413; el cliente valida antes de subir con el mensaje «El
    fichero supera los 4 MB. Divídelo por meses o expórtalo en CSV.».
14. **Filtros en todas partes y pantalla de Movimientos.** Todas las listas y el informe se filtran
    por rango de fechas, varias categorías (agrupadas, con seleccionar todo), los atributos
    cerrados (naturaleza, recurrencia, coste fijo/variable, beneficiario, reembolsable) y sobre.
    El filtro es un botón compacto **«Filtros»** que abre un modal (panel) o una hoja inferior
    (app/PWA), con los filtros aplicados como chips discretos y quitables, nunca una tarjeta
    siempre visible. Hay una pantalla **Movimientos** en el panel (`/panel/finances/movements`), la
    app y la PWA con listado filtrado, detalle y corrección donde la API lo permite
    (`PATCH /movements/{id}`).
15. **Presupuestos mensuales por grupo de categoría (decisión del propietario, 2026-12-17).** El
    propietario aprobó presupuestos mensuales por **grupo de categoría** (no por sobre ni por
    categoría hoja), por grupo compartido y en la moneda base de la cuenta. Solo los grupos de
    gasto personal pueden presupuestarse: `home`, `utilities`, `food`, `vehicle`, `health`,
    `family`, `leisure`, `shopping`, `finance` y `otros`; `banca`, `internal`, `income` y
    `trabajo` quedan excluidos porque no son consumo personal. El importe es un entero positivo en
    céntimos (`amount_minor > 0`); sin fila no hay presupuesto. El gasto del mes se calcula con el
    mismo neteo que el gasto personal del informe (salidas negativas suman y una devolución con
    `nature = refund` resta; resto de positivos ignora). Los umbrales son **aviso al 80 %** y
    **superado al 100 %**, comparados en enteros exactos; una barra de progreso muestra gastado,
    restante o excedido. Los avisos son **solo dentro de la app** (no push). El panel, la PWA y
    Android muestran un presupuesto con progreso, permiten a owner/member añadir, editar y quitar
    y dejan al viewer solo lectura. Al confirmar una importación se devuelven `budget_alerts`
    aditivos cuando el importe mete un grupo presupuestado en un estado peor (de `ok` a `warning` o
    `exceeded`, o de `warning` a `exceeded`); un grupo que ya estaba por encima antes de la
    importación no avisa, y una devolución que baja el estado tampoco. La tarjeta de inicio de la
    app/PWA muestra el progreso compacto del mes actual. Vaciar los datos importados de un grupo
    (`POST /accounts/{id}/reset`, 1.9.0) conserva los presupuestos y la configuración.

## 4. Modelo de datos

### 4.1 Esquema, nombres y migraciones

- **Clave del módulo: `finances`; nombre público: Finances; slug público: `finances`.** El paquete es
  `packages/finances`, el esquema `module_finances`, los ajustes `finances.*` y el panel
  `/panel/finances`. La API se sirve en **`/api/v1/finances`** y las tools MCP llevan el prefijo
  `finances_`. La `key` es técnica y **no se renombra sin migración**; el nombre es la marca (D1,
  resuelta por el propietario el 2026-12-14), y el slug no tiene alias porque no hay legado.
  **Corrección del propietario (2026-12-15):** la clave técnica correcta es `finances`, no
  `finanzas`; como el módulo nunca se instaló en producción, las migraciones 1.0.0–1.6.0 se
  editaron en su sitio (manifest 1.6.0) y **staging debe desinstalar `finanzas` con el build
  anterior y reinstalar `finances`**.
- **El Core estrena dos tablas en `public`** porque el conector de IA es infraestructura de
  instancia, no de un módulo: cualquier módulo futuro podrá usarlo. La migración
  **`0051_ai_connectors.sql`** crea las tablas y el primer `check` de proveedor (`openai`, `gemini`,
  `opencode_console`); **no se toca** (es histórica y la complementan las siguientes). La migración
  **`0052_ai_provider_anthropic_openrouter.sql`** amplía ese `check` a los cinco proveedores
  (`anthropic` y `openrouter` incluidos). La migración **`0053_ai_connector_model_selection.sql`**
  (aprobada por el propietario el 2026-12-15) separa conector y modelo: quita `model`,
  `input_price_micros_per_mtok`, `output_price_micros_per_mtok`, `max_input_tokens` y
  `max_output_tokens` de `ai_connectors`, y añade `ai_usage.model`; cada una con su `down` gemelo en
  `supabase/migrations/down/`. `public.ai_connectors` no existe en producción y 0051/0052 solo están
  en staging, así que la migración es segura. Al añadirse el ajuste `finances.ai` sin cambiar la
  versión del manifest (sigue 1.6.0), **staging debe reinstalar Finanzas** (o aplicar el alta del
  ajuste) para sembrarlo; los conectores existentes no necesitan migración de datos porque staging
  no tiene producción detrás.
- **El módulo versiona su DDL en semver** dentro de su manifest y su paquete:
  `1.0.0` (cuentas, miembros, cuentas bancarias, catálogo, sobres), `1.1.0` (reglas), `1.2.0`
  (importaciones confirmadas, movimientos, deduplicación y decisiones), `1.3.0` (diccionario
  `concept_patterns` de categoría variable y su semilla), `1.4.0` (widget de panel), `1.5.0`
  (widget de app), `1.6.0` (hooks de demo), `1.7.0` (icono por grupo y hoja y `color_slot` por
  grupo; `sql/008-category-icons.sql`, con su `down`) y **`1.8.0`** (amplía `color_slot` de
  `category_groups` a 14 tokens y asigna uno distinto a cada uno de los 14 grupos;
  `sql/009-category-palette.sql`, con su `down`) y **`1.9.0`** (tabla
  `module_finances.category_budgets` con `unique(account_id, group_key)`, `amount_minor > 0`,
  FK a `category_groups`, RLS de lectura por membresía y `widget_summary` ampliado con
  `budgets` del mes actual; `sql/010-budgets.sql`, con su `down` que restaura `widget_summary` y
  borra la tabla). El manifest vigente es `1.14.0` (migraciones
  `sql/014-shopping-categories.sql`, que añade las 8 hojas nuevas de `shopping`, y
  `sql/015-other-transfers.sql`, que añade `otros.transferencias`, ambas con su `down`).
  Los ficheros son `packages/finances/sql/001-init.sql` … `015-other-transfers.sql` con su
  `NNN-*.down.sql`, con `digest` y `down_digest`; el generador del catálogo actualiza ambos
  digests al regenerar sin tocar las migraciones congeladas `001`, `008` y `009`.
  **Staging:** las migraciones `1.7.0`, `1.8.0`, `1.9.0`, `1.13.0` y `1.14.0` y la semilla exigen
  actualizar/reinstalar el módulo (no se edita la base de staging a mano); tras desplegar el
  código hay que actualizar el módulo en el panel (`POST /api/v1/modules/finances/upgrade` o
  «Actualizar módulo») para aplicar `015-other-transfers.sql`.
  **No hay migración de estados de un extracto**: no existe tabla de propuestas. Las reglas van
  antes que los movimientos porque la extracción las consulta; `movements.matched_rule_id` nace con
  la tabla en `1.2.0`.
- **Las tablas del módulo no llevan prefijo de módulo**: viven en su propio esquema y se resuelven
  sin cualificar en sus migraciones, como hace OweNo con las suyas. Lo que sí queda prohibido es
  tocar `public` desde el DDL del módulo (el instalador lo rechaza).
- `imports.ai_connector_id` es un **uuid sin FK**: una FK no puede cruzar de `module_finances` a
  `public`, y el instalador prohíbe la referencia. El módulo guarda el id y el modelo como texto;
  el nombre del conector se resuelve al pintar.

### 4.2 Tablas del módulo (`module_finances`)

**Terminología de interfaz.** Los textos de usuario (panel, PWA y Android) llaman **Grupo** (o
«grupo compartido») al contenedor compartido de miembros, reglas, sobres e informes; la API, los
campos JSON (`account_id`, `account`, `accounts`), las tablas y los identificadores internos siguen
usando `account`/`accounts`. La cuenta real del banco se llama siempre **Cuenta bancaria**. Este
glosario no renombra rutas, campos, tablas ni semillas.

**`accounts`** — el grupo compartido («Familia», «Casa»); en la interfaz, «Grupo».

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk, `gen_random_uuid()` |
| `name` | text | not null, `length(btrim(name)) between 1 and 80` |
| `base_currency` | char(3) | not null, `~ '^[A-Z]{3}$'`; el servicio exige que esté habilitada en la instancia (ADR 0008) |
| `created_by` | uuid | `references public.profiles(id) on delete set null` |
| `archived_at` | timestamptz | null; archivar no borra |
| `created_at`, `updated_at` | timestamptz | not null, `now()` |

**`members`** — quién entra en la cuenta y con qué rol.

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk |
| `account_id` | uuid | not null, `references accounts on delete cascade` |
| `user_id` | uuid | `references public.profiles(id) on delete set null` (D16 del Core) |
| `role` | text | not null, `check in ('owner','member','viewer')` |
| `state` | text | not null default `'active'`, `check in ('active','left','removed')`; `user_id` null = cuenta purgada (§4.10) |
| `joined_at`, `left_at` | timestamptz | null |
| `created_at`, `updated_at` | timestamptz | not null |

`unique (account_id, user_id)`. Una cuenta tiene **al menos un `owner` efectivo** (con `user_id`
no nulo); la regla vive en el caso de uso y el borrado de un usuario puede dejarla huérfana (§4.10).

**`member_events`** — auditoría de altas, roles y bajas de la cuenta.

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk |
| `account_id` | uuid | not null, `references accounts on delete cascade` |
| `member_id` | uuid | null, `references members on delete set null` |
| `action` | text | not null, `check in ('added','role_changed','removed','left','owner_assigned')` |
| `actor_id` | uuid | `references public.profiles(id) on delete set null` |
| `detail` | jsonb | null; `{role_before, role_after}` acotado |
| `created_at` | timestamptz | not null default `now()` |

**`bank_accounts`** — la cuenta del banco dentro del grupo compartido; en la interfaz, «Cuenta bancaria».

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk |
| `account_id` | uuid | not null, `references accounts on delete cascade` |
| `name` | text | not null, 1..80 («Cuenta nómina», «Visa») |
| `institution` | text | null, 1..80 |
| `kind` | text | not null, `check in ('checking','savings','card','cash')` |
| `currency` | char(3) | not null, ISO 4217 |
| `iban_last4` | char(4) | null; **nunca el IBAN completo** |
| `opening_balance_minor` | bigint | null; saldo conocido de partida |
| `import_profile` | jsonb | null; mapeo de columnas por banco (§6.6) |
| `archived_at` | timestamptz | null |
| `created_at`, `updated_at` | timestamptz | not null |

`unique (account_id, name)`.

**`category_groups`** — los 14 grupos del catálogo, sembrados por migración.

| Columna | Tipo | Reglas |
|---|---|---|
| `key` | text | pk, `~ '^[a-z_]+$'` (`vehicle`), sin punto |
| `label` | text | not null; **texto inglés**, clave del i18n del módulo |
| `sort_order` | int | not null, único |
| `color_slot` | text | not null, `check in ('teal','cyan','amber','orange','rose','emerald','violet','fuchsia','blue','sky','slate','red','indigo','lime')`; 14 tokens propios, uno distinto por grupo (`envelopes.color_slot` conserva sus ocho tokens) |
| `icon` | text | not null, `~ '^[a-z][a-z0-9-]*$'`; clave estable de la paleta de iconos |

**`categories`** — las 69 hojas del catálogo, sembradas por migración (no editables).

| Columna | Tipo | Reglas |
|---|---|---|
| `key` | text | pk, `~ '^[a-z_]+\.[a-z_]+$'` (`vehicle.fuel`), siempre con punto |
| `group_key` | text | not null, `references category_groups(key) on delete restrict` |
| `label` | text | not null; **texto inglés**, clave del i18n del módulo |
| `direction` | text | not null, `check in ('expense','income','internal')` |
| `sort_order` | int | not null |
| `icon` | text | not null, `~ '^[a-z][a-z0-9-]*$'`; clave estable de la paleta de iconos; el color lo hereda del grupo |

El grupo y la hoja viven en tablas distintas porque la clave del grupo no lleva punto y la de la
hoja lo exige; una sola tabla con un `check` de punto no puede sembrar ambas. Sin `account_id`:
el catálogo es global y cerrado. No hay política de escritura para `authenticated`; solo el
instalador (service) lo siembra.

**`envelopes`** — agrupación libre para informes («Coche», «Casa», «Cole»).

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk |
| `account_id` | uuid | not null, `references accounts on delete cascade` |
| `name` | text | not null, 1..60 |
| `color_slot` | text | not null default `'teal'`, `check in ('teal','indigo','violet','amber','rose','emerald','sky','slate')` |
| `archived_at` | timestamptz | null |
| `created_by` | uuid | `references public.profiles(id) on delete set null` |
| `created_at`, `updated_at` | timestamptz | not null |

`unique (account_id, name)`. Plano en v1 (D5): el catálogo ya aporta los dos niveles.

**`imports`** — el único registro que se escribe, y solo **después** de confirmar.

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk |
| `account_id` | uuid | not null, `references accounts on delete cascade` |
| `bank_account_id` | uuid | not null, `references bank_accounts on delete cascade` |
| `period_start`, `period_end` | date | not null, `period_end >= period_start` |
| `currency` | char(3) | not null |
| `movements_created` | int | not null, `>= 0` |
| `movements_skipped` | int | not null, `>= 0` (deduplicados) |
| `ai_connector_id` | uuid | null, sin FK (§4.1); null en CSV/XLSX |
| `ai_model` | text | null |
| `ai_prompt_version` | text | null (`finances.extract.v5`) |
| `checksum_ok` | boolean | null = no verificable |
| `checksum_ack_reason` | text | null, `check in ('mismatch','unverifiable')` |
| `created_by` | uuid | `references public.profiles(id) on delete set null` |
| `created_at` | timestamptz | not null default `now()` |

`check (checksum_ack_reason is distinct from 'mismatch' or checksum_ok is false)`.
`check (checksum_ack_reason is distinct from 'unverifiable' or checksum_ok is null)`.
`check (checksum_ack_reason is null or checksum_ok is not true)`.

**No hay** nombre de fichero, hash, tamaño, ruta, texto, `raw_extraction` ni una fila por movimiento
extraído: solo el resumen de lo confirmado. La respuesta cruda del modelo no se guarda en ninguna
tabla; se usa para construir la revisión y se descarta. Los campos añadidos al resumen
(`movements_skipped`, `currency`, `created_by`, `created_at`, `ai_prompt_version`) son **metadatos de
la importación**, no contenido del extracto.

**`movements`** — el movimiento confirmado; se crea ya confirmado desde la revisión.

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk |
| `import_id` | uuid | null, `references imports(id) on delete set null` |
| `account_id` | uuid | not null, `references accounts on delete cascade` (denormalizado para RLS e índices) |
| `bank_account_id` | uuid | not null, `references bank_accounts on delete cascade` |
| `occurred_on` | date | not null |
| `amount_minor` | bigint | not null, `<> 0`; negativo = salida, positivo = entrada |
| `currency` | char(3) | not null |
| `concept` | text | not null, 1..300 (tal cual lo trae el banco) |
| `normalized_concept` | text | not null, 1..160; token del motor de reglas (§7.1) |
| `dedupe_concept` | text | not null, 1..300; normalización **estable** para deduplicar (§6.3) |
| `normalization_version` | int | not null |
| `category_key` | text | not null, `references categories(key)` |
| `nature` | text | not null, `check in ('one_off','subscription','refund','fee','transfer')` |
| `recurring` | text | not null, `check in ('yes','no')` |
| `cost_type` | text | not null, `check in ('fixed','variable')` |
| `beneficiary` | text | not null, `check in ('me','partner','children','household','others')` |
| `reimbursable` | text | not null, `check in ('yes','no','pending')` |
| `envelope_id` | uuid | null, `references envelopes on delete set null` |
| `matched_rule_id` | uuid | null, `references rules on delete set null`; nace con la tabla en `1.2.0` (§4.1) |
| `dedupe_key` | char(64) | not null |
| `occurrence` | int | not null default 1, `>= 1`; ordinal de las filas idénticas de un mismo lote (§6.3.1) |
| `created_by` | uuid | `references public.profiles(id) on delete set null` |
| `created_at`, `updated_at` | timestamptz | not null |

`unique (bank_account_id, dedupe_key, occurrence)`; `check (category_key is distinct from 'internal.transfer' or nature = 'transfer')`;
`check (reimbursable not in ('yes','pending') or category_key like 'trabajo.%')`.

Sin `state`, sin `confidence`, sin `model_estimate`, sin `source_row`, sin `balance_after_minor` y
sin `statement_id`: no hay propuesta que guardar. La confianza y la estimación del modelo viven solo
en la revisión del cliente (§6.2).

**`rules`** — lo aprendido de las confirmaciones; también las excepciones durables.

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk |
| `account_id` | uuid | not null, `references accounts on delete cascade` |
| `bank_account_id` | uuid | null, `references bank_accounts on delete cascade`; null = toda la cuenta |
| `origin` | text | not null, `check in ('confirmation','manual')` |
| `pattern` | text | not null, 1..160 (concepto normalizado) |
| `match` | text | not null default `'exact'`, `check in ('exact','prefix','contains')` |
| `amount_minor` | bigint | null; **excepción anclada a un importe** |
| `category_key` | text | not null, `references categories(key)` |
| `nature`, `recurring`, `cost_type` | text | not null, mismos dominios que `movements` |
| `beneficiary`, `reimbursable` | text | not null, mismos dominios que `movements` |
| `envelope_id` | uuid | null, `references envelopes on delete set null` |
| `active` | bool | not null default true; `false` = comercio silenciado |
| `precedence` | int | not null default 0; desempate manual |
| `normalization_version` | int | not null |
| `hits` | int | not null default 0 |
| `last_hit_at` | timestamptz | null |
| `learned_from` | jsonb | null; rastro de la confirmación que enseñó la regla (movimiento, fecha, concepto, regla previa, cambio de destino) para trazabilidad |
| `created_by` | uuid | `references public.profiles(id) on delete set null` |
| `created_at`, `updated_at` | timestamptz | not null |

`unique nulls not distinct (account_id, bank_account_id, pattern, match, amount_minor)`: confirmar
dos veces el mismo comercio actualiza una regla, no crea dos.

**`concept_patterns`** — el diccionario de patrones de concepto y su marca de categoría variable
(migración `1.3.0`, §5.4 y §7.6). Es global, como el catálogo.

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk |
| `pattern` | text | not null, 1..160, `~ '^[a-z0-9_ ]+$'`; concepto normalizado o prefijo (`bizum`, `transferencia`, `compra`) |
| `match` | text | not null default `'exact'`, `check in ('exact','prefix')` |
| `category_variable` | bool | not null default true; `true` = no se aprende regla de concepto |
| `reason` | text | not null, 1..200; por qué está marcado (semilla o cambio del usuario) |
| `source` | text | not null default `'seed'`, `check in ('seed','review','panel')` |
| `updated_by` | uuid | `references public.profiles(id) on delete set null`; quién lo cambió por última vez (null en la semilla) |
| `created_at`, `updated_at` | timestamptz | not null |

`unique (pattern, match)`. La semilla de `1.3.0` inserta **27 filas** (`source = 'seed'`, todas
`category_variable = true`): los nueve patrones genéricos y sus variantes evidentes. La consulta
efectiva elige la coincidencia más específica (exacta gana a prefijo y patrón más largo gana):
una fila exacta con `category_variable = false` desmarca ese concepto aunque un prefijo más ancho
siga siendo variable.

**`movement_decisions`** — la auditoría de una corrección después de confirmar.

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk |
| `movement_id` | uuid | not null, `references movements on delete cascade` |
| `account_id` | uuid | not null, `references accounts on delete cascade` |
| `actor_id` | uuid | `references public.profiles(id) on delete set null` |
| `action` | text | not null, `check in ('override','rule_applied')` |
| `applied_rule_id` | uuid | null, `references rules on delete set null` |
| `created_rule_id` | uuid | null, `references rules on delete set null` |
| `overrode_rule_id` | uuid | null, `references rules on delete set null` |
| `before` | jsonb | null; `{category_key, nature, recurring, cost_type, beneficiary, reimbursable, envelope_id}` |
| `after` | jsonb | null; misma forma |
| `created_at` | timestamptz | not null default `now()` |

Solo datos de clasificación: ni el concepto ni el importe se copian aquí (ya están en `movements`).
`confirm`, `discard` y `reopen` desaparecen con las propuestas: la confirmación es el `insert` del
movimiento, y la revisión ocurre antes.

### 4.3 Invariantes

1. Todo movimiento se crea ya confirmado y tiene categoría y los cinco atributos; no existe un
   movimiento a medias en la base (la revisión a medias vive en el cliente, §6.2).
2. Un movimiento pertenece a la cuenta y a la cuenta bancaria que se confirman; el caso de uso lo
   comprueba y el modelo lo denormaliza para que RLS no necesite un join. La importación es el
   registro de trazabilidad.
3. `internal.*` nunca suma en gasto ni en ingreso; el informe lo muestra aparte. `trabajo.*`
   tampoco entra en el informe personal: se muestra en su bloque de trabajo. `banca.*` sale de la
   cuenta pero tampoco es consumo: se excluye del total de consumo y se muestra en su bloque de
   banca, junto al de trabajo y por encima de `internal` (§6.7).
4. **Sin categoría no es una categoría**: en la revisión, una fila sin categoría es «sin clasificar»
   y no se puede confirmar; el grupo `otros` (`otros.varios`, `otros.donaciones` y `otros.transferencias`) son categorías
   elegidas a propósito y nunca significan «pendiente».
5. El registro de importación guarda el resultado del checksum; si no es `true`, la confirmación
   exige acuse explícito (`checksum_ack_reason`, §6.4).
6. Una cuenta conserva siempre un `owner` **efectivo** (con `user_id` no nulo) en las operaciones de
   la API; quitar o degradar al último se rechaza. Si el borrado de un usuario la deja sin owner, la
   cuenta queda `orphaned` en solo lectura hasta que un `super_admin` asigne uno (§4.10).
7. La `key` de categoría de un movimiento o regla pertenece al catálogo sembrado; borrar una
   categoría no es una operación (no existe la ruta).
8. Un movimiento confirmado es inmutable salvo corrección, que deja decisión; no se borra un
   movimiento para «deshacer» una importación.
9. Un concepto marcado `category_variable = true` en `concept_patterns` no crea ni actualiza una
   regla de concepto al confirmar; solo una regla explícita con ancla de importe o contraparte
   puede clasificarlo y recordarlo (§7.6).

### 4.4 Índices

| Índice | Para |
|---|---|
| `movements (account_id, occurred_on desc)` | informe y movimientos por fecha |
| `movements (import_id)` | movimientos de una importación |
| `movements (envelope_id, occurred_on)` | coste por sobre |
| `movements (category_key, occurred_on)` | informe por categoría |
| `movements (account_id, beneficiary, occurred_on)` | «¿cuánto fue a los hijos?» |
| `movements (account_id, reimbursable) where reimbursable in ('yes','pending')` | anticipos de trabajo pendientes |
| `imports (account_id, created_at desc)` | listado de importaciones |
| `imports (bank_account_id, created_at desc)` | historial de una cuenta bancaria |
| `rules (account_id, bank_account_id, match)` | resolución de reglas |
| `categories (group_key, sort_order)` | catálogo por grupo |
| `movement_decisions (movement_id, created_at desc)` | historial de una decisión |
| `member_events (account_id, created_at desc)` | historial de miembros |
| `members (user_id) where state = 'active'` | «mis cuentas» |

### 4.5 RLS y privilegios

El módulo sigue el patrón de OweNo: RLS por pertenencia con una **vista del esquema** que ya filtra
por el llamante (una política no puede consultar la tabla que protege sin recursión).

```sql
create view finances_my_membership as
  select m.account_id, m.role
    from module_finances.members m
   where m.user_id = public.core_current_user_id()
     and m.state = 'active';
```

| Tabla | `select` para `authenticated` | Escritura |
|---|---|---|
| `accounts` | `id in (select account_id from finances_my_membership)` | Solo `service_role`; el caso de uso exige `owner` para archivar |
| `members` | misma pertenencia | Solo `service_role`; el caso de uso exige `owner` |
| `bank_accounts`, `envelopes` | misma pertenencia | Solo `service_role`; `owner` o `member` |
| `imports` | misma pertenencia | Solo `service_role`; `owner` o `member` |
| `movements` | misma pertenencia | Solo `service_role`; `owner` o `member` |
| `rules` | misma pertenencia | Solo `service_role`; `owner` o `member` |
| `movement_decisions` | misma pertenencia | Solo `service_role` (lo escribe el caso de uso) |
| `member_events` | misma pertenencia | Solo `service_role` (lo escribe el caso de uso) |
| `category_groups`, `categories`, `concept_patterns` | `using (true)` | Nadie por PostgREST: el instalador siembra y los casos de uso (`service_role`) escriben y auditan quién y cuándo |

**Cada tabla del módulo habilita RLS en su migración**, sin excepción:

```sql
alter table module_finances.accounts enable row level security;
-- … una por tabla, incluidas las globales y las de servidor …
```

El instalador concede DML a `authenticated` en todas las tablas del esquema (regla del Core), así
que la protección **es la RLS**, no la ausencia de `grant`: una tabla con RLS y sin política no
devuelve filas, y una con política filtra por la vista. No hay tabla de servidor con la extracción
cruda: no existe porque no se persiste (§4.8).

- El **camino de los clientes es la API** (ADR 0004): el panel y la PWA llaman casos de uso en
  servidor y la app llama `/api/v1`. El pool de servicio escribe tras comprobar módulo activo,
  concesión, scope y pertenencia. RLS es la segunda cerradura y la suite de aislamiento la prueba.
  Ninguna ruta del módulo usa el token del usuario contra PostgREST: todas pasan por el `service_role`
  después de la puerta.
- Un `viewer` lee todo y no escribe nada; el caso de uso lo rechaza antes que la base.
- El instalador concede `usage` del esquema y DML a `authenticated`, y todo a `service_role`.
- `category_groups` y `categories` son de lectura para cualquier autenticado: no revelan nada de nadie.

### 4.6 Dinero y fechas (ADR 0008)

- Importes en **enteros de céntimos** (`bigint amount_minor`), nunca coma flotante; `currency`
  ISO 4217 por movimiento y por cuenta bancaria. v1 no convierte: una cuenta, una moneda; una cuenta
  bancaria con moneda distinta de la `base_currency` de la cuenta se rechaza al crearla, y un
  extracto en otra moneda se rechaza con `currency_mismatch`. La **divisa base se valida contra las
  divisas habilitadas de la instancia** (el servicio del Core, `currencies.isEnabled`), no solo
  contra el formato ISO.
- Signo: negativo = sale dinero, positivo = entra. Un movimiento con `0` se rechaza al validar.
- Fechas de calendario (`date`) para `occurred_on` y el periodo; instantes (`timestamptz`) para
  creación, confirmación y caducidades. El huso de la instancia solo se usa al pintar.
- El redondeo del reparto no aplica aquí; sí el redondeo de coste de IA, que se guarda en
  **micros** de la moneda del conector.

### 4.7 Tablas del Core (`public`)

**`ai_connectors`** — la lista de Ajustes → IA: proveedor + cuenta/credencial + ciclo de vida. El
modelo, los precios y los presupuestos de tokens ya no viven aquí: se eligen por módulo en su ajuste
de IA (`finances.ai`, §8.5/§8.6), y 0053 quitó las columnas obsoletas.

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk |
| `name` | text | not null, 1..80, unique (por instancia) |
| `provider` | text | not null, `check in ('openai','gemini','opencode_console','anthropic','openrouter')` (0051 fija los tres primeros; 0052 añade `anthropic` y `openrouter`) |
| `api_key_encrypted` | text | not null, formato `v1:<iv>:<tag>:<ciphertext>` de `packages/core/src/crypto.ts` |
| `api_key_last4` | char(4) | not null; lo único que devuelve la API |
| `key_status` | text | not null default `'ok'`, `check in ('ok','unreadable')`; `unreadable` si la clave no descifra (§8.5) |
| `status` | text | not null default `'active'`, `check in ('active','no_balance','error')` |
| `status_changed_at` | timestamptz | null |
| `last_test_at` | timestamptz | null |
| `last_test_ok` | boolean | null |
| `last_test_error` | text | null, 1..120, sin cuerpo de respuesta |
| `monthly_cap_micros` | bigint | null = sin tope; en la moneda del conector |
| `billing_currency` | char(3) | not null default `'EUR'` |
| `zero_retention_confirmed_at` | timestamptz | null |
| `zero_retention_confirmed_by` | uuid | `references public.profiles(id) on delete set null` |
| `sort_order` | int | not null default 0 |
| `archived_at` | timestamptz | null; **archivar es el borrado** |
| `created_by` | uuid | `references public.profiles(id) on delete set null` |
| `created_at`, `updated_at` | timestamptz | not null |

**Sin `base_url` y sin proveedor genérico en v1.** Cada uno de los cinco proveedores tiene su host
fijo en el código (`openai`, `gemini`, `opencode_console`, `anthropic` en `api.anthropic.com` con
la Messages API, y `openrouter` en `openrouter.ai` con API compatible con OpenAI), así que no hay
URL que un administrador pueda apuntar a `169.254.169.254`, a `localhost` o a un host propio para
exfiltrar el extracto y la clave. Un proveedor compatible genérico exige antes una allowlist de
hosts, bloqueo de rangos privados y `https` obligatorio, y sería una decisión aparte (D9).

El archivado es ortogonal al estado: un conector archivado nunca se elige (la lista de selección
filtra `archived_at is null`) y conserva su gasto. El modelo, sus precios y sus máximos de tokens
los elige el administrador en los ajustes del módulo (`finances.ai`, §8.5), con los precios
auto-rellenados desde la lista del proveedor o la tabla curada en código; nunca se asume un precio
desconocido sin pedirlo.

**RLS y privilegios de las dos tablas del Core.** No son ajustes clave-valor ni datos de módulo: son
infraestructura de instancia, como 0047/0049/0050.

```sql
alter table public.ai_connectors enable row level security;
alter table public.ai_usage enable row level security;
revoke all on public.ai_connectors from anon, authenticated;
revoke all on public.ai_usage from anon, authenticated;
grant all on public.ai_connectors to service_role;
grant all on public.ai_usage to service_role;
-- Sin políticas: 0 filas para cualquier cliente; solo el pool de servicio lee y escribe.
```

La API de administración (`/api/v1/settings/ai/connectors`, §11.3) es la única puerta y comprueba
rol `admin`/`super_admin`; nunca devuelve la clave, solo `last4`. Toda escritura pasa por
`admin_actions` con `action` `ai_connector.create|update|test|archive` (§4.9).

**`ai_usage`** — el libro de gasto, por llamada.

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk |
| `connector_id` | uuid | not null, `references ai_connectors(id)` **sin cascade**: un conector no se borra |
| `model` | text | not null default `''`, `char_length <= 120` (0053); modelo elegido por el módulo en esa llamada |
| `module_key` | text | not null (`finances`) |
| `operation` | text | not null (`extract_statement`) |
| `input_tokens`, `output_tokens` | int | not null default 0 |
| `estimated_micros` | bigint | not null default 0; **cota superior** usada para el tope (§8.5) |
| `cost_micros` | bigint | not null default 0 |
| `outcome` | text | not null, `check in ('ok','cap_blocked','quota','rate_limited','error')` |
| `created_at` | timestamptz | not null default `now()` |

Índice `(connector_id, created_at desc)` para el gasto del mes. Retención de 13 meses **por poda
perezosa en cada inserción** (rango sobre `created_at`), como hacen 0047 y 0050 en vez de un cron:
el Core no tiene despachador de trabajos propio y no se le inventa uno. RLS activada **sin
política**; `revoke all` a `anon`/`authenticated`, `grant all` a `service_role`, como
0047/0049/0050. La pantalla **Uso de IA** de la sección Platform del panel lee este libro entre
módulos con filtro por módulo, resultados `ok|cap_blocked|quota|rate_limited|error`, tokens y coste
estimado/reservado y real en €; 13 meses y nunca el contenido. La API de administración nunca
devuelve la clave, solo `last4`.

### 4.8 Persistencia: nada antes de confirmar

**No se escribe nada de una importación antes de que el usuario confirme.** Ni una fila de
propuesta, ni el fichero, ni una copia temporal, ni un bucket, ni una caché, ni la respuesta cruda
del modelo. El detalle:

1. **El fichero se transmite en la petición de extracción** (multipart), se pasa al parser o al
   proveedor y se descarta al terminar la respuesta. No toca disco, Storage ni `/tmp`; no hay
   `stored_path`, ni hash de fichero, ni bucket `finances-statements`.
2. **La respuesta del modelo** se valida con zod, se usa para construir la revisión que viaja al
   cliente y se descarta. No hay tabla `statement_extractions` ni `raw_extraction`.
3. **La revisión vive en la memoria del cliente** (React/Compose) hasta que el usuario confirma; el
   servidor solo firma un token pequeño con los metadatos (§6.2).
4. **Al confirmar**, una transacción escribe el registro `imports` (cuenta, cuenta bancaria, periodo,
   creados, omitidos, conector, modelo, checksum) y los `movements` revisados. Nada más.
5. **Única escritura antes de confirmar**: `ai_usage`, la contabilidad de la llamada (conector,
   tokens, coste), sin contenido del extracto. Es lo que hace posible el tope mensual; sin ella, un
   usuario podría extraer PDF sin confirmar y gastar sin límite. Se documenta aquí para que no se
   confunda con persistir el extracto.

No hay trabajadores de retención, ni bucket, ni job `purge_raw`, ni ajustes de almacenamiento: no hay
nada que retener. Un cierre de la app o del navegador antes de confirmar pierde la revisión; el
coste de volver a extraer es de unos céntimos (decisión del propietario, §9).

### 4.9 Auditoría de las escrituras de administración

Los conectores y la configuración del módulo son administración de instancia, así que **cada
escritura deja fila en `public.admin_actions`** (0050) con el puerto de `api/admin-actions.ts`:
`ai_connector.create`, `ai_connector.update`, `ai_connector.test`, `ai_connector.archive`, y
`module_settings.update` cuando cambia `finances.*`. `actor_kind`/`actor_id` son la sesión, `via`
`panel` o `api`, `target_kind` `ai_connector` y `payload_hash` el sha256 del cuerpo canónico; el
payload no se guarda. Un fallo de la llamada de prueba se audita con `outcome = 'failed'` y
`error_code` del dominio, nunca con el cuerpo del proveedor.

### 4.10 Miembros, roles y altas de una cuenta

Un grupo compartido (en la API y la base de datos, `accounts`) no sirve sin poder meter y sacar personas. v1 lo resuelve con dos caminos y
sin inventar correo propio:

1. **La persona ya tiene cuenta en la instancia.** El `owner` la añade por email desde el panel; el
   servicio resuelve el perfil con el directorio del Core y crea la membresía `active` con el rol
   elegido. La respuesta es genérica («si esa persona tiene cuenta, ya forma parte») para no revelar
   qué emails existen.
2. **La persona no tiene cuenta.** No la crea el módulo: un `admin`/`super_admin` usa la invitación
   del Core que ya existe (`/panel/invitations`) con el módulo `finances`, y el correo es la plantilla
   de invitación actual. Cuando la persona entra, el `owner` la añade por el camino 1. El módulo
   **no envía correo** y no duplica tokens.

Reglas:

- Solo un `owner` añade, cambia rol o quita; un `member` puede **salir**; un `owner` que sea el
  último debe transferir antes de salir; un `viewer` solo lee.
- **Siempre queda un `owner` efectivo**: miembro con `role = 'owner'`, `state = 'active'` y
  `user_id` no nulo. El caso de uso rechaza degradar o quitar al último (`conflict`,
  `details.reason = 'last_owner'`).
- **Borrado de un usuario (D16 del Core).** El FK deja `user_id` nulo; esa fila ya **no cuenta** como
  owner. Si la cuenta se queda sin owner efectivo, la representación la marca `orphaned: true`, los
  miembros la ven en solo lectura y un `super_admin` asigna un owner nuevo con
  `POST /api/v1/finances/accounts/{id}/owner` (auditado). No hay hook ni proceso oculto: el estado se
  deriva de la propia tabla y el panel lo muestra.
- **Alta de cuenta a nombre de otra persona (panel).** La app y la PWA crean la cuenta con quien
  llama como `owner`. En el panel, un `admin`/`super_admin` puede indicar `owner_email` al crear:
  el caso de uso resuelve el email con el mismo directorio activo que el alta de miembros y crea la
  cuenta (`created_by` = actor) con una membresía `(user_id = objetivo, role = 'owner',
  state = 'active')` y su evento `added` (`actor_id` = admin). El admin no entra como miembro ni
  se auto-selecciona la cuenta; un email inexistente responde `not_found` con
  `details.reason = 'owner_not_found'` y un llamante no admin con otro email recibe `forbidden` sin
  crear filas. El email normalizado forma parte del payload idempotente. El campo «Propietario
  (email)» solo aparece en el modal de Nueva cuenta para administradores; el resto ve el aviso de
  que será el propietario.
- Cada alta, cambio de rol, baja y asignación de owner deja fila en `member_events`
  (`account_id`, `member_id`, `action`, `actor_id`, `created_at`) para poder responder «quién me
  quitó de la cuenta».
- Superficies: el **panel** (admin) lista y gestiona cualquier cuenta y permite crear una cuenta
  para otra persona como propietaria; la **app y la PWA** crean la cuenta con quien llama como
  `owner` (sin campo de propietario) y gestionan miembros cuando el llamante es `owner` (añadir por
  email, rol, baja, salir), porque un `owner` de familia no tiene por qué ser administrador de la
  instancia. Todos los clientes listan miembros; la diferencia está escrita, no olvidada.

## 5. Catálogo de categorías y atributos

### 5.1 Catálogo cerrado de dos niveles (69 hojas)

La migración `1.0.0` siembra los grupos (`category_groups`: `key`, `label`, `sort_order`,
`color_slot`, `icon`) y las hojas (`categories`: `key`, `group_key`, `direction`, `sort_order`,
`label`, `icon`) con el **texto inglés** como clave del i18n del módulo. La migración `1.7.0`
(`008-category-icons.sql`) añade `color_slot` e `icon` a los grupos y `icon` a las hojas sobre una
instalación existente y reafirma la semilla; el `down` revierte las columnas. La migración `1.8.0`
(`009-category-palette.sql`) amplía el `check` de `category_groups.color_slot` a los 14 tokens y
asigna un color distinto a cada grupo sobre una instalación existente; su `down` restaura los ocho
tokens y los colores de 1.7.0. Las etiquetas de los nueve idiomas viven en
`packages/finances/locales/<locale>.json` con el texto inglés como clave, tal como exige el sistema
de módulos. Las tablas siguientes son el contenido exacto de esos ficheros y del generador:
**14 grupos y 69 hojas**, cada grupo con su `color_slot` (uno de los 14 tokens propios, único por
grupo) y su icono, y cada hoja con su icono (el color de la hoja es el del grupo al que pertenece).
`envelopes.color_slot` mantiene sus ocho tokens independientes. Las columnas `Color` e `Icono` son
la fuente curada de la que
`scripts/generate-catalogue.mjs` produce la semilla SQL, `catalogue.generated.ts` y
`icons.generated.ts`; los trazos SVG viven en `scripts/icon-palette.mjs` (24 px, un solo tono con
`currentColor`, trazo redondeado) y los clientes los consumen desde `@027apps/finances/icons.js`.
La API `/api/v1/finances/categories` devuelve `group.color_slot`, `group.icon` y `leaf.icon`
además de las etiquetas localizadas (el color de la hoja se deriva de su grupo).

**Grupos (14).**

| Clave | en | es | ca | it | fr | de | pt | gl | eu | Color | Icono |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `home` | Home | Hogar | Llar | Casa | Logement | Wohnen | Casa | Fogar | Etxea | teal | `house` |
| `utilities` | Utilities | Suministros | Subministraments | Utenze | Charges | Energieversorgung | Utilidades | Subministracións | Argindarrak | cyan | `plug` |
| `food` | Food | Alimentación | Alimentació | Alimentari | Alimentation | Lebensmittel | Alimentação | Alimentación | Elikadura | amber | `utensils` |
| `vehicle` | Vehicle | Vehículo | Vehicle | Veicolo | Véhicule | Fahrzeug | Veículo | Vehículo | Ibilgailua | orange | `car` |
| `health` | Health | Salud | Salut | Salute | Santé | Gesundheit | Saúde | Saúde | Osasuna | rose | `medical-cross` |
| `family` | Family and education | Familia y educación | Família i educació | Famiglia e istruzione | Famille et éducation | Familie und Bildung | Família e educação | Familia e educación | Familia eta hezkuntza | emerald | `users` |
| `leisure` | Leisure | Ocio | Oci | Tempo libero | Loisirs | Freizeit | Lazer | Lecer | Ostia | violet | `sparkles` |
| `shopping` | Shopping | Compras | Compres | Acquisti | Achats | Einkaufen | Compras | Compras | Erosketak | fuchsia | `shopping-bag` |
| `finance` | Finance | Finanzas | Finances | Finanze | Finances | Finanzen | Finanças | Finanzas | Finantzak | blue | `landmark` |
| `banca` | Savings and investment | Ahorro e inversión | Estalvi i inversió | Risparmio e investimento | Épargne et investissement | Sparen und Investieren | Poupança e investimento | Aforro e investimento | Aurrezki eta inbertsioa | sky | `piggy-bank` |
| `internal` | Internal | Internos | Interns | Interni | Internes | Intern | Internos | Internos | Barnekoak | slate | `repeat` |
| `income` | Income | Ingresos | Ingressos | Entrate | Revenus | Einnahmen | Receitas | Ingresos | Sarrerak | lime | `trending-up` |
| `otros` | Other | Otros | Altres | Altro | Autres | Sonstiges | Outros | Outros | Besteak | red | `shapes` |
| `trabajo` | Work | Trabajo | Feina | Lavoro | Travail | Arbeit | Trabalho | Traballo | Lana | indigo | `briefcase` |

**Hojas (69).**

| Clave | en | es | ca | it | fr | de | pt | gl | eu | Icono |
|---|---|---|---|---|---|---|---|---|---|---|
| `home.rent` | Rent | Alquiler | Lloguer | Affitto | Loyer | Miete | Arrendamento | Aluguer | Alokairua | `key` |
| `home.mortgage` | Mortgage | Hipoteca | Hipoteca | Mutuo | Prêt immobilier | Hypothek | Hipoteca | Hipoteca | Hipoteka | `house-percent` |
| `home.community` | Community fees | Comunidad de vecinos | Comunitat de veïns | Spese condominiali | Charges de copropriété | Hausgeld | Condomínio | Comunidade de veciños | Auzokide komunitatea | `buildings` |
| `home.insurance` | Home insurance | Seguro del hogar | Assegurança de la llar | Assicurazione casa | Assurance habitation | Hausratversicherung | Seguro de habitação | Seguro do fogar | Etxeko asegurua | `shield-house` |
| `home.repairs` | Repairs and maintenance | Reparaciones y mantenimiento | Reparacions i manteniment | Riparazioni e manutenzione | Réparations et entretien | Reparaturen und Wartung | Reparações e manutenção | Reparacións e mantemento | Konponketak eta mantentze-lanak | `hammer` |
| `home.goods` | Furniture and household goods | Muebles y menaje | Mobles i estris de la llar | Mobili e casalinghi | Meubles et articles ménagers | Möbel und Haushaltswaren | Móveis e artigos domésticos | Mobles e útiles do fogar | Altzariak eta etxeko tresneria | `sofa` |
| `utilities.electricity` | Electricity | Luz | Llum | Elettricità | Électricité | Strom | Eletricidade | Luz | Argindarra | `bolt` |
| `utilities.gas` | Gas | Gas | Gas | Gas | Gaz | Gas | Gás | Gas | Gasa | `flame` |
| `utilities.water` | Water | Agua | Aigua | Acqua | Eau | Wasser | Água | Auga | Ura | `droplet` |
| `utilities.internet` | Internet | Internet | Internet | Internet | Internet | Internet | Internet | Internet | Internet | `wifi` |
| `utilities.mobile` | Mobile | Móvil | Mòbil | Telefono cellulare | Téléphone mobile | Mobilfunk | Telemóvel | Móbil | Telefono mugikorra | `smartphone` |
| `food.groceries` | Groceries | Supermercado | Supermercat | Spesa alimentare | Courses | Lebensmittel | Supermercado | Supermercado | Supermerkatua | `shopping-cart` |
| `food.restaurants` | Restaurants and bars | Restaurantes y bares | Restaurants i bars | Ristoranti e bar | Restaurants et bars | Restaurants und Bars | Restaurantes e bares | Restaurantes e bares | Jatetxeak eta tabernak | `plate` |
| `food.cafes` | Cafés | Cafeterías | Cafeteries | Bar e caffè | Cafés | Cafés | Cafeterias | Cafeterías | Kafetegiak | `coffee` |
| `vehicle.fuel` | Fuel | Combustible | Combustible | Carburante | Carburant | Kraftstoff | Combustível | Combustible | Erregai | `fuel-pump` |
| `vehicle.maintenance` | Maintenance and repairs | Taller y mantenimiento | Taller i manteniment | Officina e manutenzione | Garage et entretien | Werkstatt und Wartung | Oficina e manutenção | Taller e mantemento | Tailerra eta mantentze-lanak | `wrench` |
| `vehicle.insurance` | Vehicle insurance | Seguro del vehículo | Assegurança del vehicle | Assicurazione auto | Assurance auto | Kfz-Versicherung | Seguro do veículo | Seguro do vehículo | Ibilgailuaren asegurua | `shield-check` |
| `vehicle.taxes` | Vehicle tax and inspection | Impuestos e ITV | Impostos i ITV | Bollo e revisione | Taxes et contrôle technique | Kfz-Steuer und TÜV | Impostos e inspeção | Impostos e ITV | Zergak eta ITV | `file-check` |
| `vehicle.parking` | Parking and tolls | Aparcamiento y peajes | Aparcament i peatges | Parcheggi e pedaggi | Parking et péages | Parken und Maut | Estacionamento e portagens | Aparcadoiro e peaxes | Aparkalekua eta bidesariak | `parking` |
| `vehicle.public` | Public transport | Transporte público | Transport públic | Trasporto pubblico | Transports publics | Öffentliche Verkehrsmittel | Transporte público | Transporte público | Garraio publikoa | `bus` |
| `health.pharmacy` | Pharmacy | Farmacia | Farmàcia | Farmacia | Pharmacie | Apotheke | Farmácia | Farmacia | Farmazia | `pill` |
| `health.doctor` | Doctor and specialists | Médicos y especialistas | Metges i especialistes | Medici e specialisti | Médecins et spécialistes | Ärzte und Fachärzte | Médicos e especialistas | Médicos e especialistas | Medikuak eta espezialistak | `stethoscope` |
| `health.dental` | Dental | Dental | Dental | Odontoiatria | Dentaire | Zahnarzt | Dentária | Dental | Odontologia | `tooth` |
| `health.insurance` | Health insurance | Seguro de salud | Assegurança de salut | Assicurazione sanitaria | Assurance santé | Krankenversicherung | Seguro de saúde | Seguro de saúde | Osasun asegurua | `shield-plus` |
| `health.physiotherapy` | Physiotherapy | Fisioterapia | Fisioteràpia | Fisioterapia | Kinésithérapie | Physiotherapie | Fisioterapia | Fisioterapia | Fisioterapia | `activity` |
| `family.education` | Education | Educación | Educació | Istruzione | Éducation | Bildung | Educação | Educación | Hezkuntza | `graduation-cap` |
| `family.childcare` | Childcare | Cuidados infantiles | Cura de infants | Cura dei bambini | Garde d'enfants | Kinderbetreuung | Cuidados infantis | Coidados infantís | Haurren zaintza | `baby` |
| `family.extracurriculars` | Extracurriculars | Actividades extraescolares | Activitats extraescolars | Attività extrascolastiche | Activités périscolaires | Außerschulische Aktivitäten | Atividades extracurriculares | Actividades extraescolares | Eskolaz kanpoko jarduerak | `palette` |
| `family.pets` | Pets | Mascotas | Mascotes | Animali domestici | Animaux | Haustiere | Animais de estimação | Mascotas | Maskotak | `paw` |
| `family.care` | Care | Cuidados a dependientes | Cures a dependents | Assistenza a persone non autosufficienti | Aide à la dépendance | Pflege | Cuidados a dependentes | Coidados a dependentes | Mendekotasunaren zaintza | `hand-heart` |
| `leisure.subscriptions` | Streaming and subscriptions | Streaming y suscripciones | Streaming i subscripcions | Streaming e abbonamenti | Streaming et abonnements | Streaming und Abos | Streaming e subscrições | Streaming e subscricións | Streaming eta harpidetzak | `tv` |
| `leisure.travel` | Travel and holidays | Viajes y vacaciones | Viatges i vacances | Viaggi e vacanze | Voyages et vacances | Reisen und Urlaub | Viagens e férias | Viaxes e vacacións | Bidaiak eta oporrak | `plane` |
| `leisure.events` | Cinema and events | Cine y eventos | Cinema i esdeveniments | Cinema ed eventi | Cinéma et événements | Kino und Veranstaltungen | Cinema e eventos | Cine e eventos | Zinema eta ekitaldiak | `film` |
| `leisure.sport` | Sport and gym | Deporte y gimnasio | Esport i gimnàs | Sport e palestra | Sport et salle de sport | Sport und Fitnessstudio | Desporto e ginásio | Deporte e ximnasio | Kirola eta gimnasioa | `dumbbell` |
| `shopping.clothing` | Clothing and footwear | Ropa y calzado | Roba i calçat | Abbigliamento e calzature | Vêtements et chaussures | Kleidung und Schuhe | Roupa e calçado | Roupa e calzado | Arropa eta oinetakoak | `shirt` |
| `shopping.electronics` | Electronics | Electrónica | Electrònica | Elettronica | Électronique | Elektronik | Eletrónica | Electrónica | Elektronika | `laptop` |
| `shopping.personal_care` | Personal care | Cuidado personal | Cura personal | Cura personale | Soins personnels | Körperpflege | Cuidados pessoais | Coidados persoais | Norberaren zaintza | `spray` |
| `shopping.home` | Home and furniture | Hogar y muebles | Llar i mobles | Casa e arredamento | Maison et mobilier | Haus und Möbel | Casa e mobília | Lar e mobles | Etxea eta altzariak | `armchair` |
| `shopping.sports` | Sports and outdoor | Deporte y aire libre | Esport i aire lliure | Sport e aria aperta | Sport et plein air | Sport und Outdoor | Desporto e ar livre | Deporte e aire libre | Kirola eta aire zabala | `dumbbell` |
| `shopping.toys` | Toys and games | Juguetes y juegos | Joguines i jocs | Giocattoli e giochi | Jouets et jeux | Spielzeug und Spiele | Brinquedos e jogos | Xoguetes e xogos | Jostailuak eta jolasak | `shapes` |
| `shopping.books` | Books and stationery | Libros y papelería | Llibres i papereria | Libri e cartoleria | Livres et papeterie | Bücher und Schreibwaren | Livros e papelaria | Libros e papelería | Liburuak eta papergintza | `book-open` |
| `shopping.gifts` | Gifts and flowers | Regalos y flores | Regals i flors | Regali e fiori | Cadeaux et fleurs | Geschenke und Blumen | Presentes e flores | Regalos e flores | Opariak eta loreak | `heart` |
| `shopping.jewelry` | Jewellery and accessories | Joyería y complementos | Joieria i complements | Gioielleria e accessori | Bijoux et accessoires | Schmuck und Accessoires | Joalharia e acessórios | Xoiería e complementos | Bitxiak eta osagarriak | `sparkles` |
| `shopping.pets` | Pet supplies | Artículos para mascotas | Articles per a mascotes | Prodotti per animali | Fournitures pour animaux | Tierbedarf | Artigos para animais | Artigos para mascotas | Maskoten osagarriak | `paw` |
| `shopping.general` | General shopping | Compras generales | Compres generals | Acquisti generali | Achats divers | Allgemeine Einkäufe | Compras gerais | Compras xerais | Erosketa orokorrak | `shopping-bag` |
| `finance.fees` | Bank fees and commissions | Comisiones bancarias | Comissions bancàries | Commissioni bancarie | Frais bancaires | Bankgebühren | Comissões bancárias | Comisións bancarias | Banku komisioak | `percent` |
| `finance.interest` | Interest | Intereses | Interessos | Interessi | Intérêts | Zinsen | Juros | Xuros | Interesak | `coins` |
| `finance.taxes` | Taxes | Impuestos | Impostos | Tasse | Impôts | Steuern | Impostos | Impostos | Zergak | `receipt` |
| `banca.savings` | Savings | Ahorro | Estalvi | Risparmio | Épargne | Ersparnisse | Poupança | Aforro | Aurrezkiak | `wallet` |
| `banca.pots` | Savings pots | Huchas | Guardioles | Salvadanai | Tirelires | Spartöpfe | Mealheiros | Potes de aforro | Itsulapikoak | `jar` |
| `banca.investment` | Investments | Inversión | Inversió | Investimenti | Investissement | Investitionen | Investimento | Investimento | Inbertsioak | `chart-line` |
| `banca.pensions` | Pensions | Pensiones | Pensions | Pensioni | Retraite | Altersvorsorge | Pensões | Pensións | Pentsioak | `umbrella` |
| `internal.transfer` | Transfer between accounts | Traspaso entre cuentas propias | Transferència entre comptes | Trasferimento tra conti | Virement entre comptes | Übertrag zwischen Konten | Transferência entre contas | Transferencia entre contas | Kontuen arteko transferentzia | `arrows-left-right` |
| `internal.cash` | Cash withdrawal | Retirada de efectivo | Retirada d'efectiu | Prelievo di contante | Retrait d'espèces | Bargeldabhebung | Levantamento de numerário | Retirada de efectivo | Diru ateratzea | `banknote` |
| `internal.adjustment` | Balance adjustment | Ajuste de saldo | Ajust de saldo | Rettifica del saldo | Ajustement de solde | Saldoanpassung | Ajuste de saldo | Axuste de saldo | Saldoaren doikuntza | `scale` |
| `income.salary` | Salary | Nómina | Nòmina | Stipendio | Salaire | Gehalt | Salário | Nómina | Soldata | `money-bag` |
| `income.pension` | Pension | Pensión | Pensió | Pensione | Pension | Rente | Pensão | Pensión | Pentsioa | `armchair` |
| `income.benefits` | Benefits | Prestaciones | Prestacions | Sussidi | Prestations | Leistungen | Prestações | Prestacións | Laguntzak | `life-buoy` |
| `income.refund` | Refunds and reimbursements | Devoluciones y reembolsos | Devolucions i reemborsaments | Rimborsi | Remboursements | Erstattungen | Devoluções e reembolsos | Devolucións e reembolsos | Diru-itzultzeak | `rotate-ccw` |
| `otros.donaciones` | Donations | Donaciones | Donacions | Donazioni | Dons | Spenden | Doações | Doazóns | Dohaintzak | `heart` |
| `otros.varios` | Various | Varios | Varis | Vari | Divers | Verschiedenes | Vários | Varios | Askotarikoak | `more-horizontal` |
| `otros.transferencias` | Transfers | Transferencias | Transferències | Trasferimenti | Virements | Überweisungen | Transferências | Transferencias | Transferentziak | `arrows-left-right` |
| `trabajo.travel` | Travel | Desplazamientos | Desplaçaments | Trasferte | Déplacements | Fahrten | Deslocações | Desprazamentos | Joan-etorriak | `route` |
| `trabajo.trips` | Business trips | Viajes de trabajo | Viatges de feina | Viaggi di lavoro | Voyages d'affaires | Geschäftsreisen | Viagens de trabalho | Viaxes de traballo | Lan-bidaiak | `suitcase` |
| `trabajo.meals` | Meals | Comidas | Àpats | Pasti | Repas | Mahlzeiten | Refeições | Comidas | Otorduak | `bowl` |
| `trabajo.equipment` | Equipment | Equipamiento | Equipament | Attrezzatura | Équipement | Ausstattung | Equipamento | Equipamento | Ekipamendua | `toolbox` |
| `trabajo.training` | Training | Formación | Formació | Formazione | Formation | Weiterbildung | Formação | Formación | Prestakuntza | `book-open` |
| `trabajo.software` | Software | Software | Programari | Software | Logiciel | Software | Software | Software | Softwarea | `code` |
| `trabajo.other` | Other work | Otros gastos de trabajo | Altres despeses de feina | Altre spese di lavoro | Autres frais professionnels | Sonstige Arbeitskosten | Outros gastos de trabalho | Outros gastos de traballo | Laneko beste gastu batzuk | `clipboard` |

**El sobre del ejemplo del propietario** no es una categoría: «Coche» es un sobre que agrupa
`vehicle.fuel`, `vehicle.maintenance`, `vehicle.insurance` y `vehicle.taxes`. El informe por sobre
responde el coste anual sin tocar el catálogo.

**Cuatro aclaraciones del catálogo:**

- **Deporte y fisioterapia.** El deporte (gimnasio, material, entradas) es `leisure.sport`; la
  fisioterapia es `health.physiotherapy`. La salud no recoge el deporte y el ocio no recoge la
  rehabilitación.
- **`otros` no es «sin clasificar».** En la revisión, una fila sin categoría se pinta «sin
  clasificar» y no se puede confirmar; no hay categoría para eso. El grupo `otros` tiene **tres hojas
  que alguien elige a propósito**: `otros.varios` (un gasto real que no encaja en ninguna otra),
  `otros.donaciones` (donaciones) y `otros.transferencias` (envíos de dinero a terceros). Ninguna de
  las tres significa «pendiente» y todas cuentan en el informe personal como cualquier otra categoría.
- **`trabajo.*` es gasto de trabajo, no personal.** Su razón de existir es quedar fuera del informe
  personal y estar listo para un asesor: se informa en su propio bloque, junto con lo reembolsable
  (§6.7). Un gasto de trabajo adelantado se marca `reembolsable = yes` y su devolución llega como
  `income.refund`.
- **`banca.*` es ahorro e inversión, no consumo.** Sus cuatro hojas (`banca.savings`,
  `banca.pots`, `banca.investment` y `banca.pensions`, con `direction = 'expense'` porque el dinero
  sale de la cuenta) salen del total de consumo del informe y se muestran en su propio bloque
  (§6.7). Las comisiones (`finance.fees`, «Comisiones bancarias») se quedan en `finance` porque una
  comisión es un coste real, no ahorro: no se mueven a `banca`.

**Semillas y tests que cuentan.** La migración `1.0.0` siembra **14 filas en `category_groups` y
60 en `categories`** (histórico congelado), la `1.7.0` reafirma iconos y colores, la `1.8.0` amplía
la paleta de grupos a 14 tokens únicos y la `1.13.0` (`014-shopping-categories.sql`) añade las 8
hojas nuevas del grupo `shopping` (`shopping.home`, `shopping.sports`, `shopping.toys`,
`shopping.books`, `shopping.gifts`, `shopping.jewelry`, `shopping.pets` y `shopping.general`) con
`insert ... where not exists`, sin renumerar las filas existentes; su `down` borra solo
esas 8 claves cuando ninguna regla ni movimiento las usa. La `1.14.0` (`015-other-transfers.sql`)
añade `otros.transferencias` («Transferencias») en el grupo `otros`, separada de
`internal.transfer` («Traspaso entre cuentas propias»), con el mismo patrón aditivo y su `down`. El test del catálogo (en el paquete y en
la suite de base de datos) cuenta 14 grupos y 69 hojas y falla si una clave falta, sobra o no tiene
etiqueta en los nueve locales. `locales/<locale>.json` tiene 69 claves de hoja y 14 de grupo. El
test de la paleta recorre el catálogo y comprueba que cada grupo tiene un `color_slot` válido y
**distinto** (14 grupos, 14 tokens), que los 14 tokens tienen su variable y clase CSS en panel/PWA
con hex distintos por tema y contraste legible, que Android mapea los 14 con colores distintos por
tema, y que los 74 iconos (14 de grupo y 69 hojas que reutilizan los trazos existentes) existen en
`icons.generated.ts` y en el mapa espejo de Android (`FinancesIcons.kt`); las migraciones
congeladas `1.0.0`, `1.7.0` y `1.8.0`, la `1.13.0`, la `1.14.0` y los catálogos generados se comparan entre
sí.

### 5.2 Dominios de atributos (cerrados)

Cinco dimensiones, cada una cerrada y sin texto libre. En la revisión una fila puede tenerlas a
medias; el movimiento que se escribe al confirmar las tiene las cinco.

| Atributo | Columna | Valores | Defecto al confirmar |
|---|---|---|---|
| Naturaleza | `nature` | `one_off`, `subscription`, `refund`, `fee`, `transfer` | `one_off` |
| Recurrencia | `recurring` | `yes`, `no` | `no` (una suscripción obliga `yes`) |
| Coste | `cost_type` | `fixed`, `variable` | `variable` (una suscripción o un seguro obligan `fixed`) |
| Beneficiario | `beneficiary` | `me`, `partner`, `children`, `household`, `others` | `household` |
| Reembolsable | `reimbursable` | `yes`, `no`, `pending` | `no` |

`beneficiary` responde «¿cuánto se gastó en los hijos este año?» sin inventar una categoría por
persona: no crea categorías nuevas, se filtra en el informe y en la revisión. `reimbursable`
distingue el gasto de trabajo que se adelanta (`yes`), el que está pendiente de cobro (`pending`) y
el gasto real (`no`), y se apoya en `income.refund` para la devolución.

Reglas de coherencia que valida el caso de uso (no la base, para poder mostrar el motivo):
`nature = 'subscription'` ⇒ `recurring = 'yes'` y `cost_type = 'fixed'`;
`internal.transfer` ⇒ `nature = 'transfer'`; `income.*` ⇒ `nature` distinta de `transfer`;
`reimbursable in ('yes','pending')` ⇒ la categoría es `trabajo.*`.

**Presentación y coherencia en los clientes (decisión del propietario, 2026-12-18).** Los valores
de dominio almacenados no cambian (`one_off` sigue siendo `one_off`), pero su etiqueta visible deja
de ser «Puntual» y pasa a **«Gasto ordinario»** / **«Regular expense»** en los nueve idiomas: un
gasto ordinario puede ser recurrente (`recurring = 'yes'`), así que la etiqueta anterior parecía
contradecirlo. La invariante de suscripción (`nature = 'subscription'` ⇒ `recurring = 'yes'` y
`cost_type = 'fixed'`) vive en un helper puro compartido
(`normalizeClassificationCoherence` en `packages/finances/src/coherence.ts`, espejo
`financesNormalizeCoherence` en `FinancesState.kt`) y se aplica al construir las filas de la
revisión (normaliza propuestas de IA y reglas heredadas antes de pintarlas), en cada edición de
fila o de concepto, al copiar una clasificación, en el payload de confirmación y en las
correcciones/reclasificaciones; extracción, confirmación y corrección de movimientos también
normalizan en servidor para consistencia, sin migración ni rechazo de filas heredadas. En el editor
elegir Naturaleza = Suscripción fija Recurrente = Sí y Coste = Fijo, muestra esos valores como
implícitos («Sí (suscripción)» / «Fijo (suscripción)»), deshabilita y bloquea las opciones
contradictorias y explica el motivo («Una suscripción es siempre recurrente y de coste fijo.»);
salir de Suscripción vuelve a desbloquearlas conservando el último valor válido. En panel, PWA y
Android las tarjetas de revisión (pasos 1, 2 y 3 individual) y las cabeceras/editor de los modales
muestran la categoría como chip destacado con el icono de la hoja y el color de su grupo (o un aviso
visible «Sin categoría» si no tiene) y cada atributo cerrado como chip propio con icono, etiqueta y
valor (Naturaleza, Recurrencia, Tipo de coste, Beneficiario, Reembolsable y Sobre), con salto de
línea sin scroll horizontal. El selector de categoría del editor es buscable en los tres clientes:
filtra hojas y etiquetas de grupo sin distinguir mayúsculas ni tildes, oculta grupos sin
coincidencias, mantiene alcanzable «Sin categoría»/sin cambios, muestra «Sin resultados» cuando
toca y conserva iconos y colores; en panel/PWA es un combobox con diálogo y listbox accesible
(flechas, Enter, Escape y gestión de foco) y en Android una hoja con buscador y botón de limpiar.

### 5.3 Por qué no hay etiquetas libres

Una etiqueta libre multiplica los sinónimos («súper», «Super», «supermercado»), hace imposible el
informe y envenena las reglas: la regla aprendería una etiqueta que solo un miembro usa. El catálogo
cerrado y los atributos cerrados hacen que dos personas clasifiquen igual sin hablar. Lo libre es el
**sobre**, que solo agrupa para informar y no condiciona la clasificación.

### 5.4 Diccionario de conceptos variables (27 patrones sembrados)

El catálogo de categorías dice **qué** se puede elegir; el diccionario `concept_patterns` dice
**qué conceptos no deben recordar una categoría**. Es una tabla pequeña y gestionable, no una lista
mágica escondida en el código: cada fila tiene `pattern` (concepto normalizado o prefijo),
`match` (`exact`/`prefix`), `category_variable`, `reason`, `updated_by` y `updated_at` (§4.2).

La migración `1.3.0` siembra **27 filas** marcadas `category_variable = true`, con
`source = 'seed'` y `updated_by = null`:

- **Prefijo**: `bizum`, `bizums`, `transferencia`, `transferencias`, `transfer`, `transfers`,
  `transf`, `trf`.
- **Exacto**: `pago`, `pagos`, `compra`, `compras`, `recibo`, `recibos`, `domiciliacion`,
  `domiciliaciones`, `domiciliado`, `domiciliada`, `domiciliados`, `domiciliadas`, `adeudo`,
  `adeudos`, `adeudo domiciliacion`, `cargo`, `cargos`, `liquidacion`, `liquidaciones`.

Las variantes de Bizum y transferencia se marcan por prefijo porque el banco añade la contraparte
(`BIZUM A MARÍA GARCÍA`, `TRANSFERENCIA A JUAN`) y el patrón sigue siendo el mismo para compras muy
distintas. Las compras, recibos y domiciliaciones con comercio (`COMPRA TARJETA MERCADONA`,
`DOMICILIACION IBERDROLA`, `RECIBO COMUNIDAD`) no coinciden con la fila exacta y conservan su
comercio: aprenden regla como cualquier otro concepto. El panel lista los conceptos variables y
permite quitar la marca; la revisión permite marcarla o elegir «este concepto siempre es X,
recuérdalo» (§7.6). Cada cambio guarda `reason`, `updated_by` y `updated_at` para que la siguiente
importación se comporte como se espera.

## 6. Importación como flujo de petición

No hay estados en base de datos porque no hay propuestas guardadas. El flujo tiene tres pasos:
**extraer → revisar en el cliente → confirmar**. Nada se escribe en los dos primeros; el tercero es
una transacción.

### 6.1 Los tres pasos

| Paso | Dónde ocurre | Qué produce | Qué escribe |
|---|---|---|---|
| 1. Extraer | `POST /api/v1/finances/extract` (servidor) | Filas revisables + checksum + un token de revisión firmado | Solo `ai_usage` (coste de la llamada, sin contenido) |
| 2. Revisar | Cliente (panel, app, PWA), en memoria | La lista editada por el usuario | Nada en el servidor |
| 3. Confirmar | `POST /api/v1/finances/imports` (servidor) | `imports` + `movements` + reglas + cambios de `concept_patterns`, en una transacción | Solo lo confirmado |

- **El fichero no se guarda en ningún paso**: se transmite en el paso 1, se procesa y se descarta.
- **La revisión no tiene id de servidor**: solo el token firmado con los metadatos (§6.2), que no
  contiene las filas ni el fichero.
- **Un fallo en el paso 1** devuelve un error y no deja fila; **un fallo en el paso 3** hace rollback
  y no deja ni importación ni movimientos parciales.
- No hay reintento de servidor, ni estado `failed`, ni descarte: si la extracción falla, el usuario
  vuelve a subir el fichero; si la revisión se pierde, vuelve a extraer (§6.5).

**«Sin clasificar» es un estado de la revisión, no una categoría.** Una fila del paso 2 sin
categoría se pinta con el aviso «Sin categoría» y no se puede confirmar; el grupo `otros`
(`otros.varios`, `otros.donaciones` y `otros.transferencias`) son categorías elegidas a propósito y nunca significan
«pendiente» (§5.1).

### 6.2 Extraer y revisar en el cliente

**Paso 1 — extracción (una petición, sin escritura de importación).**

`POST /api/v1/finances/extract` (multipart, ≤ `finances.max_file_mb`, por defecto 4 MB y máximo 4
MB; `account_id` y `bank_account_id` en el formulario). El límite de 4 MB existe porque el cuerpo de
petición de Vercel Functions es de 4,5 MB por defecto y por encima responde 413; el cliente valida el
tamaño antes de subir y muestra «El fichero supera los 4 MB. Divídelo por meses o expórtalo en CSV.».
El servidor:

1. Comprueba acceso y rol (`owner` o `member`; un `viewer` no extrae).
2. Detecta el formato por firma y MIME (PDF, CSV, XLSX; un PDF con contraseña es `pdf_encrypted`).
3. Interpreta: si `finances.ocr_enabled` está activo y `finances.ai` tiene conector/modelo, la IA
   interpreta primero cualquier extracto (CSV/XLSX y PDF, con o sin capa de texto) con el prompt y
   esquema de §8; el PDF se adjunta y CSV/XLSX se envían como texto en el mensaje de usuario (CSV
   decodificado o filas XLSX visibles en TSV, nunca el fichero, con tamaño acotado). En CSV/XLSX,
   si el extracto no cabe en una sola respuesta del modelo, se divide en partes de filas acotadas
   por el presupuesto de salida del modelo seleccionado (`maxOutputTokens`, entre 20 y 80 filas
   por parte): cada parte repite el preámbulo y la cabecera de la tabla y se llama al gateway una
   vez por parte. El prompt de cada parte exige devolver los movimientos en el orden exacto en que
   aparecen en esa parte (incluidas las filas con la misma fecha), sin reordenarlos ni invertirlos,
   y rellenar `opening_balance_minor`, `closing_balance_minor`, `total_in_minor` y `total_out_minor`
   solo cuando el texto de la parte los etiqueta literalmente como valores del extracto (por
   ejemplo «Saldo inicial», «Saldo final», «Total ingresos» o «Total gastos»), nunca derivados de
   los saldos de las filas, de la columna `Saldo` corriente ni de una cabecera de saldo disponible
   como «Saldo disponible»; si no, devuelve `null`. Las partes se interpretan en paralelo con un
   pool acotado (como máximo cinco
   partes en vuelo), de modo que un extracto de 380 filas tarda aproximadamente lo que una sola
   llamada al modelo; las respuestas se validan con el mismo esquema y se fusionan en el orden
   original de las partes, sin importar el orden de finalización, en un solo extracto (filas y
   `source_row` en orden, periodo, saldos de apertura/cierre, totales, avisos deduplicados y
   metadatos de IA). La fusión de metadatos solo conserva apertura y cierre si todos los valores no
   nulos de las partes coinciden (un único valor) y totales solo si todas las partes declaran el
   mismo valor no nulo; los valores derivados por parte, dispares o parciales se descartan a `null`
   (nunca se suman) para que el checksum obtenga apertura, cierre y continuidad de los saldos de
   las filas en lugar de fabricar un descuadre. Cada parte reintenta una vez y, si la respuesta es inválida o está truncada,
   se reintenta dividida en dos (izquierda antes que derecha); si una parte sigue fallando tras
   sus intentos se lanza el error de IA (tras dejar que las partes en vuelo terminen) y el
   servicio cae al parser determinista con `deterministic_fallback`. El tope total de movimientos
   sigue siendo `MAX_AI_MOVEMENTS` (500) y un fichero mayor cae al parser determinista sin
   truncar. El cliente móvil espera hasta cinco minutos la respuesta del servidor (o su 504) sin
   declarar la instancia inaccesible. La revisión conserva el `format` original y solo un PDF escaneado sin capa de texto (leído con OCR/visión)
   recibe la confianza `low` con motivo `ocr`; CSV/XLSX y PDF con capa de texto interpretados por
   la IA calculan la confianza de cada fila propuesta con `model_estimate` según §8.4 (alta con
   estimación ≥ 0.8 y checksum `true`, media con estimación 0.5..< 0.8 o `null`, baja con
   estimación explícita < 0.5), las reglas ganan a la propuesta de categoría del modelo y una
   categoría variable nunca supera `medium`. Si la llamada de IA falla, CSV/XLSX y
   PDF con capa de texto caen al parser determinista (§6.6) si lo consigue, con el aviso no
   bloqueante `deterministic_fallback` (que el panel, la PWA y la app muestran como aviso compacto
   al inicio de la revisión en los pasos 1, 2 y 3, explicando que pueden faltar categorías); si no,
   se devuelve el error de IA. Sin conector/modelo se
   mantiene el camino determinista actual (CSV/XLSX y PDF con capa de texto) y un PDF escaneado
   falla con `pdf_requires_vision`. Los ficheros vacíos, corruptos, de formato no soportado,
   demasiado grandes o PDF con contraseña se rechazan antes de llamar al proveedor. La llamada al
   proveedor ocurre aquí y **sus bytes no se guardan**.
4. Valida las filas, aplica el **motor de reglas** para proponer categoría y atributos (§7), calcula
   el **checksum** contra los saldos/totales declarados (§6.4) y la **confianza** de cada fila (alta,
   media, baja) con sus motivos.
5. Devuelve la **revisión**: periodo, moneda, filas con `row_id` (UUID generado por el servidor),
   fecha, importe, concepto, categoría y atributos propuestos, sobre sugerido, confianza, motivos,
   estimación del modelo, `identical_in_batch` (verdadero si otra fila del mismo lote comparte su
   clave de deduplicación), `category_variable` (verdadero si `concept_patterns` marca el concepto
   como variable, §7.6), checksum y avisos; más un **token de revisión** firmado.
6. Se descarta el fichero y la respuesta cruda. La única fila escrita es `ai_usage` (coste, sin
   contenido), necesaria para el tope (§4.8).

**Extracción en fases sin estado (mejora posterior, petición 171).** Tras los fallos de
tiempo de staging, CSV/XLSX dejan de resolverse en una sola invocación y pasan a tres rutas
cortas que no guardan nada en el servidor (ni extracto, ni trozos, ni filas de extracción; no hay
nada que limpiar ni trabajo de limpieza):

- `POST /api/v1/finances/extractions` (multipart con `account_id`, `bank_account_id` y `file`):
  valida acceso, tamaño y formato; un PDF responde `{ mode: "single" }` para mantener `/extract`,
  igual que un extracto sin IA configurada o cuyos trozos serían demasiado grandes para devolverlos.
  Para CSV/XLSX construye el mismo plan de trozos (`aiRowsPerChunk` con `maxOutputTokens`,
  `splitStatementForAi`, tope `MAX_AI_MOVEMENTS`) y devuelve `{ mode: "chunked", extraction_id,
  plan_token, expires_at, chunk_count, chunks: [{ index, text }] }`. El `plan_token` es un HMAC de
  24 horas con clave derivada por HKDF de `SETTINGS_ENCRYPTION_KEY` y contexto propio
  `finances.extraction.plan` (nunca el de revisión; falla cerrado si falta o no es válida), que ata
  propósito, `extraction_id`, cuenta, cuenta bancaria, usuario, formato, moneda, idioma, número de
  trozos y el SHA-256 de cada texto.
- `POST /api/v1/finances/extractions/part` (JSON `plan_token`, `index`, `text`; cuerpo acotado a
  1 MB, 60 peticiones/hora por usuario, hasta 300 s): verifica firma, caducidad, propósito y que el
  llamante es el mismo usuario de la cuenta (`extraction_token_invalid`, `extraction_expired`,
  `forbidden`), que `index` está en rango y que `sha256(text)` coincide con el hash firmado en
  tiempo constante (`chunk_mismatch`). Ejecuta un solo trozo con el prompt, esquema, parser y los
  reintentos/división en dos existentes y devuelve `{ index, outcome, part_token, expires_at }`,
  donde `outcome` son las respuestas parseadas del trozo y `part_token` es un HMAC de 24 horas
  con contexto `finances.extraction.part` que ata `extraction_id`, índice, hash del trozo y el
  SHA-256 del JSON canónico del resultado. Los errores de IA conservan sus códigos.
- `POST /api/v1/finances/extractions/complete` (JSON `plan_token` y `parts: [{ index, outcome,
  part_token }]`; 20 peticiones/hora por usuario): verifica el plan y cada `part_token`, rechaza
  partes que falten, sobren, se repitan o estén fuera de rango, revalida cada resultado con zod,
  ordena por índice (sin importar el orden de llegada), fusiona con `mergeParts` y ejecuta la misma
  finalización que `/extract` (reglas, confianza, checksum, ya importados, token de revisión) para
  devolver la misma `StatementReview`. No se persiste nada; solo escribe `ai_usage` la fase de
  trozo cuando llama a la IA.
- `/extract` mantiene su contrato para PDF y clientes antiguos; admite `?deterministic=1` (mismo
  auth y scope, solo cliente) para saltar la IA y devolver el parse determinista con el aviso
  `deterministic_fallback`, usado por los clientes nuevos cuando un trozo no se recupera.
- Panel, PWA y Android orquestan plan → trozos con concurrencia acotada (3 en vuelo) y un
  reintento por trozo → completa; si el plan dice `single` o el fichero es PDF usan `/extract`, y si
  un trozo falla tras el reintento llaman a `/extract?deterministic=1`. El modal de progreso muestra
  «Interpretando lote X de Y» en los nueve idiomas. Sin almacenamiento del fichero ni de los trozos
  en el cliente (solo memoria).

**Movimientos ya importados antes de la revisión (mejora posterior).** Antes de devolver la
revisión, la extracción compara las filas parseadas con los movimientos confirmados de esa cuenta
bancaria usando la misma clave de deduplicación y el mismo ordinal de ocurrencia que la
confirmación (§6.3.1): las filas que ya existen se excluyen de `rows` y se cuentan en
`already_imported_count`. Si todas existían, `already_imported_all` es `true`, la respuesta sigue
siendo HTTP 200 con `rows: []`, `row_count: 0` y un token firmado con `row_count: 0` que no puede
confirmar nada. Cada fila incluida lleva `occurrence` (su ordinal entre las filas con la misma clave
en el extracto completo) y los campos de lote como `identical_in_batch` se recalculan sobre las
filas nuevas restantes; el checksum, las reglas, la confianza y los metadatos de IA siguen
describiendo el extracto completo. El cliente muestra un aviso con las filas omitidas en la revisión
parcial, y cuando todo el extracto ya existía no abre la revisión sino un aviso claro en la pantalla
de importación y limpia el fichero elegido. La confirmación mantiene la deduplicación por si una fila
se importa entre extraer y confirmar, rechaza filas vacías o más filas que el `row_count` del token y
acepta el `occurrence` opcional de cada fila.

**La revisión vive en la memoria del cliente.** El panel la guarda en estado de React, la app en su
ViewModel y la PWA en memoria; no se manda a ningún sitio hasta confirmar y no hay copia de
servidor. La revisión se guarda como borrador local en el dispositivo (almacenamiento del navegador en
la PWA y preferencias privadas de la app en Android) mientras el token siga vigente, para poder
continuar más tarde una importación larga. Confirmar, descartar o caducar el token lo borra; si el
usuario borra los datos de la app también se pierde y volver a empezar cuesta otra extracción (§6.5).

**Token de revisión.** Cadena opaca firmada con HMAC-SHA256 (clave derivada de
`SETTINGS_ENCRYPTION_KEY` con contexto `finances.review`; rotarla invalida revisiones en curso; si la
clave maestra falta, no hay token y la extracción falla cerrada) que contiene **solo metadatos**:
`account_id`, `bank_account_id`, `user_id`, `connector_id`, `model`, `prompt_version`,
`period_start`, `period_end`, `currency`, `checksum_ok`, `checksum_ack_required`, `row_count` y `exp`
(24 h). No contiene filas, importes ni el fichero. El cliente lo devuelve al confirmar; el servidor
comprueba firma, caducidad, usuario, cuenta y banco. No es una frontera de seguridad de los datos (el
usuario es el dueño); impide que un confirm cambie periodo, cuenta o conector a espaldas del servidor
y da una caducidad explícita.

**Paso 2 — revisión.** El cliente agrupa las filas por **concepto normalizado + dirección**
(debe y haber separados para que un abono no herede la categoría de un cargo) y las revisa con
tarjetas por concepto: texto real del concepto, número de movimientos, total seleccionado,
resumen de confianza y si se aprenderá o actualizará una regla; «Ver movimientos» abre un **modal
encima de la revisión** (diálogo en panel/PWA, diálogo a pantalla completa o de ancho acotado en
Android que conserva el concepto abierto con `rememberSaveable`) con la cabecera del concepto
(nombre, dirección, número de movimientos y total) y la misma lista de solo lectura con selección
por fila, aviso de idénticas y quitar. Escape/Atrás, Cerrar y el fondo cierran el modal sin tocar
la revisión ni su posición de scroll; ya no hay despliegue en línea bajo las tarjetas. La revisión tiene pasos
adaptativos. El **paso 1 — bloqueantes** muestra solo los conceptos bloqueantes (sin categoría o
sin atributos, o con propuestas mixtas) y el acuse de checksum; una tarjeta resuelve todas las
apariciones de su concepto, y un concepto mixto bloquea hasta aplicar una clasificación a todas
sus filas o enviarlo a resolución individual. El **paso 2 — confirmaciones** muestra el resumen
(destino, periodo, moneda, conceptos, movimientos, total, filas omitidas o descartadas, reglas a
aprender o actualizar, conceptos que coinciden con una regla existente, movimientos individuales,
filas idénticas, confianza y checksum) y una tarjeta por concepto no bloqueante con un único
interruptor de aprender regla (por defecto sí en conceptos nuevos no variables; no en conceptos
con regla existente, que muestran «regla existente» y no necesitan re-aprender; no en conceptos
variables), los interruptores de categoría variable y el editor de clasificación del concepto, que
aplica a todas sus filas; si una edición crea un bloqueante, Confirmar se desactiva con un motivo
en línea y Volver regresa al paso 1 conservando todo. El **paso 3 — movimientos sueltos** aparece
solo cuando hay conceptos marcados «No recordar», de categoría variable o enviados a resolución
individual: sus movimientos seleccionados se editan uno a uno con el editor completo y nunca
aprenden regla (`learn_rule = false`); si no hay ninguno, el paso 3 se omite y se confirma desde
el paso 2 (el indicador muestra 2/2, 2/3 o 3/3 según corresponda). Volver a concepto conserva
las ediciones previas cuando tiene sentido. Las filas con `identical_in_batch: true` se marcan
con «Dos movimientos idénticos en este extracto, ¿son correctos?» y se puede quitar una si fue un
error de parseo; si se dejan, se crean ambas (§6.3.1). Las filas con `category_variable: true`
muestran «categoría variable: no se recordará» y su `learn_rule` queda desactivado por defecto:
no crean regla de concepto (§7.6). El interruptor **«marcar este concepto como de categoría
variable»** y su opuesto **«este concepto siempre es X, recuérdalo»** envían
`category_variable: true`/`false` en la confirmación y guardan/actualizan la marca en
`concept_patterns` con actor y fecha. Cada fila pinta una pastilla con el grupo de su categoría;
las de `banca.*` llevan una pastilla propia («no es gasto») y las de `trabajo.*` otra de
trabajo. Las tarjetas muestran además el chip de categoría con icono y color de grupo (o el aviso
«Sin categoría») y chips etiquetados por atributo con icono y valor, y el editor abre el selector
de categoría buscable descrito en §5.2; las filas de suscripción nunca muestran una combinación
contradictoria. En Android las listas de conceptos de los pasos 1, 2 y 3 se componen de forma
perezosa con `LazyColumn` (solo las tarjetas visibles) y los tres clientes memorizan el estado
derivado de la revisión (estados, grupos de concepto, bloqueantes, resumen y total de pasos) una
vez por instantánea inmutable, de modo que Volver y el cambio de paso responden al instante incluso
con extractos de 375 filas. Al confirmar se activa primero el estado de envío bloqueante (sin
permitir dobles envíos) antes de construir el payload: Android lo construye fuera del hilo principal
y panel/PWA muestran el overlay de progreso antes de preparar la petición. La lista no se escribe
en el servidor en ningún momento.

### 6.3 Confirmar: una transacción, deduplicación explícita

**Paso 3 — `POST /api/v1/finances/imports`** con `Idempotency-Key`, el token de revisión y las filas
revisadas (`row_id`, fecha, importe, concepto, categoría, atributos, sobre, `learn_rule`,
`category_variable` opcional para marcar/desmarcar el concepto), más `acknowledge_checksum` +
`reason` si aplica. El servidor, en este orden:

1. Verifica el token (firma, `exp`, usuario, cuenta, banco) y el acceso actual. Token caducado →
   `conflict` con `details.reason = 'review_expired'`.
2. Valida cada fila con zod: fecha ISO, importe entero ≠ 0, moneda la de la cuenta, categoría del
   catálogo, atributos del dominio. Una fila inválida → `validation_failed` y **nada** se escribe.
   Una fila sin categoría → `conflict` con `details.reason = 'uncategorised_movements'` y la lista
   de `row_id`.
3. **Deduplica solo contra lo que ya existe**: agrupa las filas por clave (cuenta + cuenta bancaria
   + fecha + importe + `dedupe_concept` versionless, §6.3.1). Para cada clave, cuenta cuántos
   movimientos hay ya en la base (`existing`); las **primeras `existing` filas** del lote con esa
   clave se consideran ya importadas y se omiten (con su `row_id`); el resto son nuevas y reciben
   `occurrence = existing + 1, existing + 2, …` en el orden del lote (o el `occurrence` explícito
   que envía la revisión, calculado sobre el extracto completo). **Dentro del lote, dos filas
   idénticas son dos movimientos distintos**: no se descarta ninguna por parecerse a otra del mismo
   lote.
4. En **una transacción**: inserta el registro `imports` (cuenta, banco, periodo, creados,
   omitidos, conector, modelo, checksum) y los movimientos nuevos con su `occurrence`; recalcula en
   servidor `normalized_concept` y `matched_rule_id` (no se confía en el cliente para la
   clasificación); consulta `concept_patterns` y crea o actualiza las reglas de las filas con
   `learn_rule` salvo que el concepto sea `category_variable = true`; si la fila trae
   `category_variable` explícito, hace upsert de esa marca en `concept_patterns` con `reason`,
   `updated_by` (quien confirma) y `updated_at`, y `category_variable: false` permite crear la
   regla en la misma confirmación; si algo falla, rollback completo.
5. Devuelve `{ import_id, created, skipped: [{ row_id, reason: 'already_imported' }] }`. Repetir la
   misma petición con la misma `Idempotency-Key` devuelve la misma respuesta; sin clave, las filas
   ya creadas se omiten y se crearía otro registro de importación (por eso la cabecera es
   obligatoria). El `skipped` **solo** nombra filas que ya estaban en la base, nunca filas nuevas
   que se parecían a otra del lote.

**La confirmación es el `insert`**: no hay un estado "confirmado" que transitar. O se escribe el
lote entero, o no se escribe nada.

#### 6.3.1 Clave de deduplicación y ordinal del lote

`dedupe_key = sha256("<account_id>|<bank_account_id>|<occurred_on>|<amount_minor>|<dedupe_concept>")`,
sin versión y sin hash de fichero (no hay fichero guardado). `dedupe_concept` es una normalización
**estable**: recorta, minúsculas y colapsa espacios sobre el concepto original; **no** es el token
del motor de reglas (`normalized_concept` + `normalization_version`), para que subir el normalizador
no duplique solapados. `unique (bank_account_id, dedupe_key, occurrence)`.

- **Dos cafés idénticos el mismo día son dos gastos reales.** Si la base no tiene ninguno, el lote
  crea `occurrence` 1 y 2; si ya tenía uno, la primera fila del lote se omite y la segunda se crea
  como `occurrence` 2. Nunca se pierde una fila nueva por parecerse a otra del mismo lote.
- **Reimportar el mismo mes**: la base tiene `existing = N` para cada clave y el lote trae N filas
  idénticas; las N se omiten y se responde «0 creados, N omitidos» con sus `row_id`.
- **Aviso en la revisión**: el paso 1 marca con `identical_in_batch: true` las filas que comparten
  clave con otra del mismo lote; el cliente muestra «Dos movimientos idénticos en este extracto,
  ¿son correctos?» y deja quitar una si fue un error de parseo. Si el usuario la quita, no llega al
  confirm y no se crea.
- **Límite asumido**: una fila nueva idéntica a una ya existente (misma cuenta, banco, fecha,
  importe y concepto) se considera ya importada; sin un ordinal de origen del banco no hay forma de
  distinguirlas. Es el precio de deduplicar sin fichero guardado.

### 6.4 Checksum (decisión 3)

Se calculan en el paso 1, con tolerancia **0** en céntimos, hasta cuatro igualdades:

| Comprobación | Declarado | Calculado |
|---|---|---|
| Cuadre de saldo | `closing_balance_minor - opening_balance_minor` | `sum(amount_minor)` |
| Entradas | `total_in_minor` | `sum(amount_minor) where amount_minor > 0` |
| Salidas | `total_out_minor` | `sum(amount_minor) where amount_minor < 0` |
| Continuidad (si el banco da saldo por fila) | `balance_after_minor` de cada fila | saldo anterior + importe |

La revisión devuelve el detalle (saldos, totales, diferencias) para que el usuario lo vea; **no se
persiste**. Los totales que el banco declara en positivo se normalizan al signo del movimiento.

- **Tres estados y su confirmación.**
  - `checksum_ok = true`: todo cuadra; se confirma sin acuse.
  - `checksum_ok = false`: algo no cuadra; la revisión lo pinta como incompleto y confirmar exige
    `acknowledge_checksum: true` + `reason = 'mismatch'` (casilla «he revisado la diferencia»).
  - `checksum_ok = null`: el banco no da saldos ni totales; se puede revisar y confirmar exige el
    mismo acuse con `reason = 'unverifiable'` («el banco no permite verificar»).
- El registro `imports` guarda **solo el resultado** (`checksum_ok` + `checksum_ack_reason` y quién
  confirmó), no el detalle ni los movimientos que fallaron.
- El checksum **nunca** descarta movimientos: señala. Es la diferencia entre «no lo he leído», «no
  puedo comprobarlo» y «el banco y yo no coincidimos».

### 6.5 Caducidad, revisión perdida y errores

**La revisión no sobrevive al cierre.** El token dura **2 horas** y las filas solo viven en memoria.
Si el usuario cierra la app, recarga la PWA, el sistema mata el proceso o el token expira antes de
confirmar:

- el servidor no tiene nada que recuperar (no hay propuestas ni fichero) y responde
  `conflict` con `details.reason = 'review_expired'` si llega un confirm con el token caducado;
- el cliente descarta la revisión y ofrece **volver a extraer**; el fichero se vuelve a subir y la
  llamada de IA se cobra otra vez (unos céntimos);
- las ediciones hechas en la revisión se pierden con ella.

**Por qué se acepta.** Es el precio directo de no guardar el extracto (decisión del propietario):
sin documento persistido no hay nada que reanudar. Guardar un borrador server-side reintroduciría
justo lo que la decisión 10 prohíbe. El coste de repetir es pequeño y el usuario está presente
mientras revisa; el panel avisa de que no cierre la pestaña.

**Errores y qué no se escribe.**

| Momento | Error | Efecto |
|---|---|---|
| Extracción | `pdf_encrypted`, `pdf_requires_vision`, `ocr_failed`, `parser_error`, `unsupported_format`, `file_corrupt`, `currency_mismatch`, `no_movements` | `validation_failed` (o `conflict` si es de estado) con `details.reason`; **ninguna fila**; se vuelve a subir o se corrige |
| Extracción | `ai_unavailable`, `ai_key_unavailable`, `ai_cap_exceeded`, `ai_invalid_output`, `statement_too_large_for_connector` | `conflict`/`validation_failed` con `details.reason`; **ninguna fila**; se corrige el conector/tope o se reintenta a mano |
| Confirmación | token caducado o de otro usuario/cuenta | `conflict`, `details.reason = 'review_expired'` / `forbidden`; nada |
| Confirmación | fila inválida, sin categoría, o checksum sin acuse | `validation_failed` / `conflict` con `details.reason` y los `row_id`; rollback, nada |
| Confirmación | lote entero duplicado | Éxito con `created = 0` y `skipped`; se escribe el registro de importación |

No hay `failure_code` persistido, ni `attempt`, ni reintento automático: un fallo de proveedor se
reintenta a mano y no deja rastro en la base. La API solo devuelve los `code` cerrados de ADR 0007
(`validation_failed`, `conflict`, `not_found`, `insufficient_scope`, `rate_limited`, …) y el motivo
en `details.reason`; no se inventan códigos en el envelope. Un duplicado no es un error: se omite y
se informa.

### 6.6 Parsers deterministas (CSV/XLSX)

- CSV: detección de BOM, delimitador (`,` `;` tabulación) y codificación (UTF-8, UTF-8 con BOM,
  Windows-1252); cabecera obligatoria. Sin cabecera → `parser_error` con la pista de mapear a mano.
  El formato real de CaixaBank viene de su web como CSV `Concepto;Fecha;Importe;Saldo`, separador
  `;`, cuatro líneas de cabecera, fecha `dd/mm/YYYY` e importe negativo = gasto; es el camino
  principal y se parsea de forma determinista.
- XLSX: primera hoja con cabecera; se ignoran hojas ocultas y filas vacías.
- **Perfil por cuenta bancaria** (`bank_accounts.import_profile`):
  ```json
  {
    "date_column": "Fecha", "date_format": "dd/MM/yyyy",
    "concept_column": "Concepto",
    "amount_sign": "signed",
    "amount_column": "Importe", "amount_decimal": ",",
    "debit_column": null, "credit_column": null,
    "balance_column": "Saldo", "currency_column": null,
    "skip_rows": 4
  }
  ```
  Ese perfil es el de un extracto de CaixaBank: `Concepto;Fecha;Importe;Saldo`, `;`, cuatro líneas
  de cabecera, `dd/MM/yyyy` y negativo = gasto; CSV/XLSX es el camino principal y PDF/OCR el
  respaldo.
  `amount_sign`: `signed` (una columna con signo) o `debit_credit` (dos columnas: `debit_column` y
  `credit_column`; el importe sale negativo de la de débito y positivo de la de crédito). Con
  `debit_credit`, `amount_column` es null y el perfil se rechaza si faltan las dos. El perfil se
  detecta al vuelo y se propone; el usuario lo confirma una vez y se guarda. Cambiarlo no
  reinterpreta importaciones pasadas.
- **Dependencias del parseo (tareas 05 y 06).** CSV con parser propio (nada de dependencias para
  separar comas y comillas); XLSX con una librería de hoja de cálculo; PDF con un extractor de capa
  de texto; OCR **solo** a través del proveedor de IA. Cada dependencia se elige en la tarea con su
  licencia y su peso en el bundle comprobados (política de dependencias del repo), y se justifica en
  el PR; ninguna toca la red por su cuenta más allá del proveedor elegido.
- El parser **no clasifica**: emite filas con fecha, importe, concepto y saldo; el motor de reglas
  (§7) asigna categoría. Un CSV es determinista: una fila que no encaja en el perfil es un error de
  fila, no una propuesta de baja confianza — si hay más de 5 filas ilegibles, la extracción entera
  falla con `parser_error` y no se escribe nada.

### 6.7 Informe por sobre y año

- Cuentan todos los movimientos (todos se crean confirmados) cuya categoría no sea `internal.*`,
  `trabajo.*` ni `banca.*`. Ese es el **total de consumo**. Los traspasos se muestran en una línea
  aparte y **no** suman al gasto personal; el gasto de trabajo se muestra en su **bloque de
  trabajo**, separado, y el ahorro e inversión en su **bloque de banca**, también separado, para que
  el informe personal sea el de la casa. El orden de bloques es: consumo, trabajo, banca e
  `internal`; banca va junto al bloque de trabajo y por encima de `internal`, que sigue sin contar
  ni en consumo ni en trabajo ni en banca.
- **Bloque de banca**: total por categoría `banca.*` (Ahorro, Huchas, Inversión, Pensiones), con la
  misma agrupación que el consumo pero fuera de su total: son salidas de la cuenta que no son
  gasto. Las comisiones (`finance.fees`) siguen en `finance` y cuentan como coste real.
- **Bloque de trabajo**: total por categoría `trabajo.*` y por `reimbursable` (`yes` es un
  adelanto, `pending` está por cobrar y `no` es coste real del trabajo), más su enlace con
  `income.refund`. Es la vista que un día se lleva al asesor.
- **Por beneficiario**: cualquier informe acepta `group_by=beneficiary`; responde «cuánto fue a los
  hijos este año» sumando los movimientos con `beneficiary = 'children'`, sin categorías nuevas.
- Gasto de un sobre en un rango: `sum(-amount_minor)` de los negativos **menos** `sum(amount_minor)`
  de los positivos con `nature = 'refund'` del mismo sobre, contando solo las categorías de consumo
  (fuera `internal.*`, `trabajo.*` y `banca.*`); un reembolso devuelve dinero al sobre, no crea
  ingreso. Los ingresos se informan en su propio bloque, nunca mezclados.
- «Coste anual por sobre» = doce cubos mensuales del año natural y su total, con el huso de la
  instancia solo para decidir a qué mes cae un `occurred_on`. El rango libre (`from`/`to`) usa la
  misma suma sobre los días pedidos.
- Un movimiento sin sobre cae en «Sin sobre»; el informe no lo esconde, para que el total cuadre.
  No hay movimientos sin categoría: la revisión no deja confirmar una fila sin ella.
- Los importes son enteros de céntimos; el porcentaje por sobre es una vista, no se guarda. La
  exportación CSV lleva las mismas columnas y las mismas cifras que la pantalla.
- **Ejes y valores en las gráficas (revisión del propietario, 2026-12-18, item 177):** la
  evolución mensual apilada de Android, PWA y panel muestra un eje vertical con 3–4 marcas
  redondeadas en formato compacto (p. ej. `0 €`, `50 €`, `100 €`, `1,5 mil €`; en Android
  respeta el ocultado de importes) y líneas de referencia sutiles alineadas detrás de las
  barras, también con más de doce meses. Cada mes es un botón (semántica de botón con estado
  seleccionado en Android; `aria-pressed`/`aria-controls`, foco de teclado, Enter/Espacio y
  Escape en web): al pasar el foco o el ratón se previsualiza y al tocar o hacer clic se fija
  (volver a pulsarlo lo limpia, y hay acción de quitar selección) una tarjeta de detalle con
  el nombre largo del mes, el total y el desglose por grupo de categoría con icono, color e
  importe. En los mini gráficos anuales por sobre de PWA y Android cada sobre tiene su escala
  0..máximo con marcas compactas y sus doce barras mensuales son botones que muestran
  `mes · importe` bajo la fila (enmascarado en Android) al pulsarlas, con pista por defecto y
  limpieza al repetir; el bloque anual del panel sigue siendo una tabla con todos los meses y
  el total.
- **Orden y barras (revisión del propietario, 2026-12-17):** las categorías y sus hojas se
  ordenan de mayor a menor porcentaje mostrado usando la magnitud absoluta (un reembolso que
  deja un importe neto negativo no invierte el orden; empate por etiqueta y después por clave).
  Cada fila de categoría y subcategoría muestra una barra de progreso con su porcentaje real
  (cuota del total personal en el grupo; cuota del grupo en el detalle), acotada a 0–100 % y
  con el texto del porcentaje existente como alternativa accesible. El panel usa tablas y
  muestra la misma barra bajo el porcentaje.
- **Estadísticas de los atributos restantes:** el informe añade desgloses del gasto personal
  por `cost_type`, `nature`, `recurring` y `reimbursable` con la misma semántica de gasto y
  neteo que el gasto personal y los mismos filtros activos. Cada desglose son filas
  `{ key, amount_minor, count }` ordenadas por importe absoluto descendente; `key` es el valor
  cerrado o `none` cuando no hay valor (etiqueta «Sin definir»), y las etiquetas se localizan
  en el cliente con los textos de dominio existentes. La API lo añade de forma aditiva
  (`by_cost_type`, `by_nature`, `by_recurring`, `by_reimbursable`) sin romper campos previos.
- **Sobres explicados:** el informe y las interfaces de asignación de sobre muestran una pista
  breve localizada que explica qué es un sobre (hucha opcional para un objetivo, asignado en
  revisión o por regla) sin renombrar el concepto ni añadir creación de sobres.

### 6.8 Presupuestos mensuales por grupo

- **Datos.** `module_finances.category_budgets` guarda un presupuesto opcional por
  `(account_id, group_key)` con `amount_minor bigint > 0` (moneda base de la cuenta),
  `created_by`/`updated_by` y timestamps. `group_key` referencia `category_groups` y un check
  limita los grupos a los diez de gasto personal (`home`, `utilities`, `food`, `vehicle`,
  `health`, `family`, `leisure`, `shopping`, `finance`, `otros`); `banca`, `internal`, `income`
  y `trabajo` quedan fuera. RLS de solo lectura por membresía activa; las escrituras van por los
  casos de uso con service_role, igual que el resto del módulo.
- **Progreso.** Para un mes calendario (`YYYY-MM`, por defecto el mes actual en el huso de la
  instancia) y una cuenta: `spent_minor` suma las contribuciones de gasto personal de ese mes con
  el mismo neteo que el informe (salidas y devoluciones de los grupos personales), `remaining_minor
  = amount_minor - spent_minor`, `percent = round(spent_minor * 100 / amount_minor)` y `status`
  `ok | warning | exceeded` según `spent_minor * 5 >= amount_minor * 4` (80 %) y
  `spent_minor >= amount_minor` (100 %). Cualquier miembro activo (incluido `viewer`) lee.
- **API.** `GET /api/v1/finances/budgets?account_id&month?` (`finances:read`) devuelve
  `{ account_id, currency, month, budgets: [{ group_key, month, amount_minor, spent_minor,
  remaining_minor, percent, status }] }`. `PUT /api/v1/finances/budgets/{groupKey}?account_id`
  (`finances:read_write`, body `{ amount_minor }`, >0 entero) hace upsert (`on conflict`) y
  devuelve `{ budget }`; `DELETE /api/v1/finances/budgets/{groupKey}?account_id` lo elimina y es
  idempotente (204). `viewer` es `forbidden`, no miembro `not_found`, grupo no personal o
  desconocido `validation_failed` con `reason = invalid_group`, importe inválido con
  `reason = invalid_amount`, grupo archivado `conflict`/`account_archived`. Serializar y eliminar
  no exigen `Idempotency-Key` (el upsert es naturalmente idempotente).
- **Alertas al confirmar.** `POST /imports` evalúa dentro de la misma transacción los
  presupuestos de los meses tocados por los movimientos nuevos: calcula `before` (gasto del mes
  menos la contribución de las filas nuevas) y `after`; emite una alerta por grupo y mes cuando el
  estado empeora estrictamente (`ok → warning/exceeded`, `warning → exceeded`), con
  `{ group_key, month, amount_minor, spent_minor, percent, status: "warning"|"exceeded" }` en el
  campo aditivo `budget_alerts`. Si la transacción falla no hay alertas ni escrituras; una
  importación sin filas nuevas o sin presupuestos devuelve `[]`.
- **Superficies.** Panel: sección «Presupuestos mensuales» en el informe (selector de grupo y mes,
  barras y avisos 80/100 %, alta/edición/borrado para owner/member, solo lectura para viewer) y
  aviso de alertas en el resultado de la importación con enlace al informe. PWA: la misma tarjeta
  en `/app/finances/report`, progreso compacto en la tarjeta de inicio y en el resumen del grupo, y
  el mismo aviso en el resultado de importación. Android: sección en la pestaña Informe, aviso en
  el resultado de importación con acceso a presupuestos, y filas compactas en la tarjeta
  `finances.summary` del inicio (`widget_summary.budgets` del mes actual). Las cadenas nuevas
  existen en los nueve idiomas.
- **Reset de datos importados.** `POST /accounts/{id}/reset` sigue borrando solo movimientos,
  importaciones y decisiones; los presupuestos forman parte de la configuración y se conservan.

## 7. Motor de reglas

### 7.1 Normalización del concepto

`normalize(concept, version)` produce un token estable, en minúsculas y sin ruido bancario:

1. Unicode NFKD, se eliminan las marcas diacríticas; minúsculas.
2. Se quitan fechas y horas (`dd/mm`, `dd-mm-yyyy`, `hh:mm`), números de tarjeta (4+ dígitos) y
   secuencias numéricas al final.
3. Se quitan los tokens de ruido del banco: `compra`, `pago`, `recibo`, `tarjeta`, `visa`,
   `mastercard`, `tpv`, `bizum`, `transferencia`, `adeudo`, `domiciliacion`, `s l`, `s a`,
   `sl`, `sa`, `de`, `en`, `the`.
4. Se colapsan espacios y se recorta a 160 caracteres. Si tras quitar el ruido no queda ningún
   token, se conserva la clave de patrón del concepto (§7.6) como `normalized_concept` (por ejemplo
   `BIZUM` → `bizum`) para que el movimiento tenga un token no vacío; eso no lo convierte en una
   regla de concepto.

Ejemplo: `COMPRA TARJETA MERCADONA 03/11/2026` → `mercadona`.
`ADEUDO SEGURO MAPFRE POLIZA 88213` → `seguro mapfre poliza` (se quitan `adeudo` y el número;
`seguro` y `poliza` se quedan porque describen el recibo).

La versión (`NORMALIZATION_VERSION`) viaja en el movimiento y en la regla. Cambiar el normalizador
**no** reclasifica el pasado: una regla se compara renormalizando el concepto con la versión de la
regla, y solo las importaciones nuevas usan la versión nueva. Un cambio de versión es una tarea con
su propio test de regresión sobre todos los patrones sembrados.

### 7.2 Prioridad de coincidencia

Para una fila de la revisión, en este orden:

1. **Override previo del comercio** (una regla aprendida con el mismo patrón): manda sobre la IA.
2. **Regla activa más específica**, comparando en cascada:
   1. `bank_account_id` = la cuenta bancaria de la fila gana a `null` (regla de toda la cuenta).
   2. `amount_minor` fijado gana a no fijado (la **excepción durable**).
   3. `exact` > `prefix` > `contains`.
   4. Patrón más largo.
   5. `precedence` más alto (ajuste manual).
   6. `updated_at` más reciente.
3. **Sin regla** → propuesta: la IA si el extracto es PDF; sin categoría en CSV/XLSX. Es el estado
   «sin clasificar» de la revisión, no una categoría; el usuario la elige antes de confirmar.

Una regla `active = false` no clasifica pero **silencia** el comercio: no se vuelve a proponer una
regla nueva para ese patrón; la fila llega **sin categoría** a la revisión y el usuario decide. Es la
respuesta a «no quiero que este comercio aprenda nada».

Se escribe un test de tabla con el orden completo: dos reglas que encajan, cuál gana y por qué.

### 7.3 Confirmar crea regla

- Al confirmar, cada fila con `learn_rule` (por defecto sí cuando no había regla) crea o actualiza
  una regla `origin = 'confirmation'`, `match = 'exact'`, `pattern = normalized_concept`, ámbito
  cuenta (no cuenta bancaria) y los cinco atributos aceptados (los defectos son
  `beneficiary = household` y `reimbursable = no` salvo que el usuario los cambie). El ámbito cuenta
  es deliberado: el mismo comercio en dos tarjetas del mismo banco debe clasificar igual.
- Si ya existía una regla con esa firma, se actualiza (no se duplica) y `hits` sube.
- Varias filas del mismo concepto confirmadas con `learn_rule` producen una sola regla (no una
  por movimiento). Si esas filas traen destinos distintos para el mismo concepto, la confirmación
  no aprende ese concepto para no dejar una regla contradictoria; las filas con `learn_rule = false`
  (incluidos los movimientos sueltos del paso 3) no crean ni actualizan regla.
- Cada regla guarda `learned_from` con el movimiento que la enseñó para trazabilidad; la
  confirmación crea o actualiza reglas, nunca reescribe movimientos ya confirmados.
- El usuario puede desmarcar **`learn_rule`** en una fila: no hay regla para ese comercio y la
  siguiente extracción lo propondrá otra vez. Útil para un movimiento raro de un comercio habitual.
- **Un concepto con `category_variable = true` en `concept_patterns` no crea regla de concepto**
  (§7.6), aunque `learn_rule` venga marcado. La confirmación aplica la categoría al movimiento pero
  no la recuerda; si la fila trae `category_variable: false` («este concepto siempre es X,
  recuérdalo»), quita la marca y crea la regla. Una regla explícita con ancla de importe o de
  contraparte sí puede existir y aplicarse.

### 7.4 Excepciones

Hay dos formas, y ambas **ganan** a la regla general:

1. **Excepción durable**: una regla con `bank_account_id` y `amount_minor` fijados. Ejemplo:
   `mapfre` es `home.insurance` normalmente, pero el recibo anual del coche de 480 € es
   `vehicle.insurance`. Se crea con cuenta e importe fijados y gana por especificidad a la regla
   general de `mapfre`. Se gestiona en la lista de reglas y se distingue con la etiqueta
   «excepción». **Límite explícito**: el importe es parte de la clave; dos recibos del mismo
   comercio, en la misma cuenta y con el mismo importe son indistinguibles, y para eso está el
   override del movimiento (punto 2), que no crea regla.
2. **Override del movimiento**: cambiar la categoría de un movimiento concreto y elegir «solo
   este». Se guarda en `movement_decisions` (`action = 'override'`, `overrode_rule_id`) y en los
   valores finales del movimiento; **no toca la regla** y no afecta a ningún otro movimiento.

Qué NO es una excepción: una segunda regla con el mismo patrón y distinto importe sin fijarlo (eso
es ambigüedad y pierde por `updated_at`). El motor evita la ambigüedad porque la firma única impide
dos reglas idénticas.

### 7.5 Cambiar una categoría

- **Regla:** cambia solo el futuro. Los movimientos ya creados conservan su categoría; el pasado
  no se reescribe nunca de forma implícita. La lista de reglas avisa cuántos movimientos históricos
  tenía la regla y que no se tocan.
- **Movimiento ya creado:** editarlo crea una decisión (`override`) con `before`/`after` y actualiza
  el movimiento; si el usuario marca «aplicar a los siguientes», ofrece crear la excepción durable.
  La edición no reabre la importación ni cambia el checksum ya aceptado.
- **Reclasificar un rango entero** (por ejemplo, cambiar 300 movimientos de `food.groceries` a
  `home.goods`) se incorpora como **reclasificación en lote explícita** (decisión del propietario,
  2026-12-17): `POST /movements/bulk` recibe `account_id`, los mismos filtros que la lista de
  Movimientos (`from`/`to`, `categories[]`, atributos cerrados y sobre/no sobre) y un cambio parcial
  de clasificación con la misma validación que la corrección individual. `dry_run` devuelve el
  recuento afectado, una muestra acotada (20) y si la regla es posible sin escribir nada; la
  confirmación aplica en una sola transacción, actualiza solo lo que cambia, inserta una decisión
  `override` auditada por movimiento cambiado y es idempotente en cuanto a que reaplicar lo mismo
  no crea decisiones nuevas aunque siga informando del recuento. Tope de 5000 movimientos por
  llamada (`too_many_movements`). Si se pide `learn_rule`, todos los movimientos afectados deben
  compartir un único `normalized_concept` (si hay varios: `multiple_concepts` con su recuento y
  sin cambios) y se hace upsert de la regla exacta de cuenta activa con los nuevos valores y la
  convención de la confirmación; con 0 afectados no se crea regla. El panel, la PWA y Android
  ofrecen la acción en la cabecera/área de filtros de Movimientos solo a owner/member, con flujo de
  dos pasos (cambios → vista previa/confirmación) y la casilla de actualizar la regla habilitada
  solo cuando el concepto es único. Un cambio de regla sigue sin reescribir el pasado de forma
  implícita.
- **Reabrir un movimiento descartado**: ya no existe. Una fila se descarta **antes** de confirmar, en
  la revisión del cliente; una vez creada, solo se corrige con decisión.

### 7.6 Conceptos variables: el diccionario decide si se aprende una regla

La decisión no es una lista cerrada escondida en el código, sino una **bandera en el concepto** en
la tabla `concept_patterns` (§4.2, §5.4): cada fila tiene `pattern` (concepto normalizado o
prefijo), `match` (`exact` o `prefix`), `category_variable`, `reason`, `updated_by` y `updated_at`.
La semilla `1.3.0` trae **27 filas** marcadas variables: `bizum`, `transferencia`, `transfer`,
`pago`, `compra`, `recibo`, `domiciliacion`, `cargo`, `liquidacion`, `adeudo`, `trf` y sus
variantes evidentes por prefijo o exactas (§5.4).

El motor y la extracción consultan la tabla con la **clave de patrón** del concepto: minúsculas, sin
acentos, sin fechas, importes, máscaras de tarjeta, moneda ni palabras de enlace/estado (`A`, `DE`,
`ENVIADO`, `RECIBIDO`, `FAVOR`, `TARJETA`, ...), pero conservando las palabras del patrón. Así
`BIZUM A MARÍA GARCÍA 50,00 EUR` tiene clave `bizum maria garcia` y coincide con el prefijo
`bizum`; `COMPRA TARJETA MERCADONA 03/11/2026` tiene clave `compra mercadona` y no coincide con la
fila exacta `compra`, así que conserva su comercio y aprende regla. La coincidencia más específica
gana: exacta sobre prefijo y patrón más largo primero; una fila exacta con `category_variable =
false` desmarca ese concepto aunque un prefijo más ancho siga marcado.

Reglas:

1. **Una categoría variable no crea regla de concepto.** Para un concepto con
   `category_variable = true`, confirmar no crea ni actualiza una regla automática
   (`learnRuleFromConfirmation` devuelve `action = 'none'`), aunque `learn_rule` esté marcado: la
   categoría se aplica al movimiento, pero no se recuerda. La confirmación sí puede crear o mantener
   una regla **explícita** si el usuario la pidió con un **ancla de importe** (`amount_minor`) o de
   **contraparte** (un patrón con la contraparte); esas reglas explícitas siguen clasificando y
   ganan.
2. **La revisión lo marca.** La fila lleva `category_variable: true` y el texto «categoría
   variable: no se recordará»; `confidence_reasons` incluye `category_variable`.
3. **La confianza nunca supera `medium`.** Aunque haya coincidido una regla con ancla de importe y
   el checksum sea `ok`, la fila variable se queda en `medium` (o en `low` si hay otro motivo de
   baja); la extracción nunca propone `high` para una categoría variable.
4. **El usuario decide en la revisión y en el panel.** Desde la revisión puede pulsar «marcar este
   concepto como de categoría variable» (`category_variable: true` en la fila del confirm: guarda o
   actualiza la marca) o el opuesto «este concepto siempre es X, recuérdalo» (`category_variable:
   false`: quita la marca, crea la regla de concepto y aplica la categoría). Cada cambio guarda
   `reason`, `updated_by` y `updated_at` en `concept_patterns`. El panel (tarea 09) lista los
   conceptos variables y permite quitar la marca; la API expone `GET /concepts` y `PATCH
   /concepts/{id}` (§11.1).
5. **Pruebas.** La tabla de casos incluye un concepto variable confirmado dos veces con categorías
   distintas: ninguna crea regla y el segundo no hereda el primero; al desmarcarlo, la siguiente
   confirmación crea la regla; una regla explícita con ancla de importe sigue ganando y aplicándose
   al concepto variable.

## 8. Contrato de IA

La IA **extrae**; el motor de reglas decide; el usuario confirma. Esa separación es la decisión 2 y
la frontera del código.

### 8.1 Una interfaz interna, dos dueños

- **Core** (`packages/core/src/ai`) posee los conectores, el gasto, el tope, la detección de
  sin-saldo, el orden de respaldo y el transporte. Ningún módulo ve una clave.
- **Módulo** (`packages/finances/src/extraction`) posee el prompt, el esquema de salida, la
  validación, el checksum y la confianza. No conoce proveedores.
- El caso de uso del módulo recibe un puerto inyectado; en producción lo implementa el Core, en
  tests un doble:

```ts
// packages/finances/src/ports.ts
export interface StatementExtractionPort {
  extractStatement(input: {
    accountId: string;
    bankAccountId: string;
    file: { bytes: Uint8Array; mime: 'application/pdf'; name: string };
    locale: SupportedLocale;
    catalogue: ReadonlyArray<{ key: string; label: string; direction: 'expense' | 'income' | 'internal' }>;
    attributes: { nature: string[]; recurring: string[]; costType: string[] };
    connectors: { primary: string; fallbacks: string[] };
    promptVersion: 'finances.extract.v5';
    jsonSchema: unknown;
    system: string;
    user: string;
  }): Promise<{
    json: unknown;                 // sin validar: el módulo lo valida con zod
    connectorId: string;
    model: string;
    promptVersion: string;
    usage: { inputTokens: number; outputTokens: number; costMicros: number };
  }>;
}

// packages/core/src/ai/gateway.ts
export interface AiGateway {
  complete(input: {
    moduleKey: string;
    operation: string;
    connectors: { primary: string; fallbacks: string[] };
    system: string;
    user: string;
    jsonSchema: unknown;
    maxOutputTokens: number;
  }): Promise<ExtractionCompletion>;
}
```

Si el primario y todos los respaldos fallan, el puerto lanza `ai_unavailable` con el último código;
la extracción falla y **no** inventa movimientos ni escribe nada. El `connectorId`/`model`/
`promptVersion` viajan en el token de revisión y se guardan en `imports` al confirmar.

### 8.2 Prompt

- El prompt de sistema fija el papel («extractor de movimientos bancarios, no clasificador»), el
  signo (negativo salida, positivo entrada), el formato de fecha ISO y la prohibición de inventar.
  Aclara que el extracto puede ser de cualquier banco y cualquier idioma: cabeceras en cualquier
  idioma, coma o punto decimal, separadores de miles, símbolos o sufijos de moneda, fechas
  `dd/MM/yyyy` u otros formatos, líneas de preámbulo y pie, y movimientos en orden más reciente o
  más antiguo; debe leer todos los movimientos y el periodo, moneda, saldos y totales declarados.
  También exige, para cada movimiento, `model_estimate` como la confianza propia del modelo (0..1)
  en la `category_key` y los atributos propuestos, según cómo de identificable sea el comercio o
  concepto: 0.9–1.0 para marcas o comercios muy conocidos e inequívocos (por ejemplo McDonald's,
  Netflix, Mercadona) o conceptos claros de transferencia o ingreso; 0.6–0.85 para conceptos
  plausibles pero ambiguos; 0.2–0.5 para conceptos raros, opacos o ambiguos; y `null` cuando no
  propone categoría o no puede juzgarlo. Le pide usar su conocimiento de comercios y marcas, razonar
  qué es cada comercio y ser honesto con la incertidumbre, sin reutilizar una estimación fija para
  todas las filas.
- El prompt de usuario incluye: idioma, el **catálogo cerrado** (clave + etiqueta), los dominios de
  atributos, las reglas ya aprendidas del comercio si se conocen (como pista, no como verdad) y el
  PDF o el texto del extracto en las rutas de IA (§6.2). **Nunca** incluye identidad, correo ni el
  IBAN completo; el número de cuenta se omite o se trunca a 4.
- La petición pide `response_format: json_schema` cuando el proveedor lo soporta; si no, se valida
  igual. `temperature = 0`.
- Versión `finances.extract.v5` (v2 añadió las reglas multi-banco, multi-idioma y multi-formato;
  v3 añade la calibración de `model_estimate` como confianza declarada del modelo para calcular la
  confianza de la revisión; v4 añade la extracción por partes de CSV/XLSX grandes, indicando
  «parte X de Y» y repitiendo preámbulo y cabecera en cada parte; v5 añade a cada parte la
  instrucción de conservar el orden exacto de los movimientos de esa parte y de rellenar saldos y
  totales solo si el texto los etiqueta literalmente como valores del extracto, prohibiendo
  derivarlos de los saldos de las filas, de la columna `Saldo` corriente o de una cabecera de saldo
  disponible). Un cambio de prompt sube la
  versión; viaja en el token de revisión y se guarda en `imports` al confirmar, para poder explicar
  dos importaciones distintas del mismo banco.

### 8.3 Esquema de salida

```json
{
  "statement": {
    "period_start": "2026-11-01",
    "period_end": "2026-11-30",
    "currency": "EUR",
    "opening_balance_minor": 123456,
    "closing_balance_minor": 100000,
    "total_in_minor": 200000,
    "total_out_minor": -223456,
    "bank_name": "string|null",
    "account_last4": "1234|null"
  },
  "movements": [
    {
      "occurred_on": "2026-11-03",
      "amount_minor": -1250,
      "balance_after_minor": 122206,
      "concept": "COMPRA TARJETA MERCADONA 03/11",
      "category_key": "food.groceries|null",
      "nature": "one_off|null",
      "recurring": "no|null",
      "cost_type": "variable|null",
      "model_estimate": 0.93
    }
  ],
  "warnings": ["string"]
}
```

**Validación zod (rechazo, no corrección silenciosa):**

- `amount_minor` entero, no cero; `currency` ISO 4217 y **la de la cuenta bancaria** (si no,
  `currency_mismatch`).
- `occurred_on` ISO `YYYY-MM-DD`; fuera de `[period_start, period_end]` se acepta con `warning` y
  confianza `low` (algunos cargos se abonan después del cierre).
- `category_key` debe existir en el catálogo; un valor desconocido **no se adivina**: se devuelve
  `null` (sin clasificar) en la revisión, con confianza `low`.
- Atributos: la IA solo propone `nature`, `recurring` y `cost_type`; valor del dominio o `null`.
  **No propone `beneficiary` ni `reimbursable`**: no puede saber quién se beneficia ni si lo pagará
  la empresa; esos dos los fija la regla o el usuario, con sus defectos (`household`, `no`).
  `model_estimate` numérico 0..1 o `null`: la confianza propia del modelo en la `category_key` y
  atributos que propone (0.9–1.0 marcas/comercios inequívocos o conceptos claros; 0.6–0.85
  plausible pero ambiguo; 0.2–0.5 raro/opaco/ambiguo; `null` sin categoría o si no puede juzgar).
  Se usa para calcular la confianza de la revisión en filas propuestas por la IA (§8.4) y se
  muestra como «estimación del modelo»; nunca se guarda.
- **Sin sobres**: el modelo no propone sobre; los sobres son del usuario y no se adivinan.
- `movements` no vacío; una respuesta vacía es `ai_invalid_output`.
- `concept` no vacío; si viene vacío se usa `"Sin concepto"` y baja a `low`.
- El **modelo puede proponer** `category_key`; si no viene, el motor de reglas decide. La propuesta
  del modelo nunca se marca como confirmada.

**Lo que se descarta de la respuesta**: cualquier campo fuera del esquema; el JSON crudo **no se
guarda** en ninguna tabla. Se usa para construir la revisión y se descarta con la petición.

### 8.4 Confianza calculada

| Nivel | Condición (todas) |
|---|---|
| `high` | Una regla (no silenciada, no ambigua) clasificó **y** checksum `true` **y** fila consistente (fecha en periodo, importe parseado sin ambigüedad, continuidad de saldo si existe) **y** concepto no marcado como variable (`category_variable = false`); **o** una propuesta de la IA con categoría concreta sin regla activa, `model_estimate >= 0.8` **y** checksum `true` **y** fila consistente **y** concepto no variable |
| `medium` | Sin regla con propuesta de la IA y `model_estimate` en `0.5..< 0.8`, `null`/ausente o sin categoría; **o** checksum `null` (aunque la estimación sea ≥ 0.8); **o** categoría variable (§7.6), con fila consistente |
| `low` | Parseo ambiguo (fecha/importe deducidos), checksum `false`, PDF escaneado sin capa de texto leído por OCR/visión de la IA, concepto opaco (<3 letras o solo dígitos), fila fuera de periodo, categoría desconocida, concepto vacío, dos reglas empatadas hasta `updated_at`, **o** propuesta de la IA con categoría concreta y `model_estimate` explícito < 0.5 |

`confidence_reasons` lleva los códigos (`rule_matched`, `no_rule`, `checksum_ok`, `checksum_null`,
`checksum_failed`, `ocr`, `date_outside_period`, `opaque_concept`, `rule_ambiguous`,
`parse_ambiguous`, `unknown_category`, `missing_concept`, `category_variable`, `ai_estimate_high`,
`ai_estimate_medium`, `ai_estimate_low`). `ai_estimate_high` se añade cuando hay propuesta de la
IA con categoría concreta y `model_estimate >= 0.8`; `ai_estimate_medium` para `0.5..< 0.8`;
`ai_estimate_low` para un valor explícito < 0.5 (y baja la fila a `low`). Una estimación `null` o
ausente con categoría propuesta no añade motivo de estimación y conserva el valor seguro anterior,
`medium`. La estimación solo se aplica a filas con propuesta de la IA y categoría concreta sin
regla que las clasifique: no eleva una fila sin categoría ni una fila clasificada por regla, y no
supera nunca el techo de checksum (`unverifiable` deja como máximo `medium`) ni el de categoría
variable. Checksum `false`, OCR, categoría desconocida, concepto vacío, parseo ambiguo o fecha fuera
de periodo siguen siendo `low` aunque la estimación sea alta. El motivo `ocr` solo se aplica a un
PDF escaneado sin capa de texto, no a la interpretación de la IA de CSV, XLSX o PDF con texto. Una
categoría variable lleva `category_variable` y tiene techo `medium`: nunca se propone `high` para
ella, ni siquiera con una regla con ancla de importe o una estimación alta (§7.6). La estimación del
modelo se pinta como «estimación del modelo» en la revisión y la confianza calculada como nivel
`high`/`medium`/`low`, nunca como porcentaje. **Ni la confianza ni la estimación se guardan**: son
propiedades de la revisión en el cliente; el movimiento creado al confirmar no las conserva (§4.2).
Una importación de CSV determinista no puede ser `low` por parseo (sería un fallo de fila), pero sí
por checksum o concepto opaco.

### 8.5 Conectores, respaldos y sin saldo

- Ajustes → IA lista los conectores con `provider`, `name`, `api_key_last4`, `key_status`,
  `status`, `status_changed_at`, `last_test_at` y el gasto del mes frente al tope; **sin modelo**.
  La página presenta una rejilla de proveedores con logos oficiales (OpenAI, Google Gemini,
  Claude/Anthropic, OpenRouter y OpenCode Console), campo de clave visible con mostrar/ocultar que
  nunca se devuelve (solo `last4` se guarda en `char(4)` y se muestra como `····last4`) y
  opciones avanzadas plegables limitadas a tope mensual y moneda de facturación. Crear, editar,
  **Probar** y **Archivar** por `/api/v1/settings/ai/connectors` (§11.3). Probar hace una llamada
  mínima (`{"ok":true}`, presupuesto fijo de salida de 512 tokens para dejar margen a modelos con
  razonamiento) usando el **modelo de prueba por defecto del proveedor desde metadatos de código**
  (`glm-5.3-flash` en OpenCode Console, `gpt-5-nano` en OpenAI, `gemini-2.5-flash-lite` en Gemini,
  `claude-haiku-4-5` en Anthropic, `openai/gpt-4.1-mini` en OpenRouter), sin mostrar ningún modelo
  y guardando `last_test_ok`/`last_test_error` sin cuerpo de respuesta. Solo se acepta el texto del
  asistente (`content`), nunca `reasoning_content`; un objeto JSON envuelto en texto o markdown se
  parsea, y el resto falla con `ai_invalid_output`.
  **Uso de IA** está en la sección Platform del panel (junto a Modules y Backups) con el libro
  global entre módulos: filtro por módulo, resultados `ok|cap_blocked|quota|rate_limited|error`,
  tokens, modelo y coste estimado/reservado y real en €; 13 meses y nunca el contenido (§4.7).
- **Modelos por conector.** `GET /api/v1/settings/ai/connectors/{id}/models` (solo admin) descifra
  la clave y consulta el endpoint de modelos del **host fijo** del proveedor
  (`opencode.ai/inference/v1/models`, `api.openai.com/v1/models`, `api.anthropic.com/v1/models`,
  `generativelanguage.googleapis.com/v1beta/models`, `openrouter.ai/api/v1/models`), pasando la
  clave solo en cabecera (`Authorization: Bearer`, `x-api-key` + `anthropic-version`, o
  `x-goog-api-key`), nunca en URL ni logs. Normaliza a
  `{ model, label?, input_price_micros_per_mtok?, output_price_micros_per_mtok?, max_input_tokens?, max_output_tokens? }`
  (OpenRouter convierte su precio por token a micros por Mtok; OpenCode Console usa su metadata
  donde exista). Si el proveedor falla o devuelve vacío, responde la **lista curada en código por
  proveedor** (recomendados baratos primero con precios en micros por Mtok); modelos sin precio
  conocido se devuelven sin precio y el panel pide rellenarlo manualmente antes de guardar.
- Los cinco proveedores de v1 tienen **host fijo en el código** (`openai`, `gemini`,
  `opencode_console`, `anthropic` en `api.anthropic.com` con la Messages API y `openrouter` en
  `openrouter.ai` compatible con OpenAI); no hay `base_url` que apuntar a otro sitio (§4.7).
  **Finanzas elige conector y modelo en su ajuste `finances.ai`** (decisión 13): un control en la
  página estándar de ajustes del módulo que carga los modelos del proveedor a través del conector,
  rellena precios y límites desde la respuesta/tabla curada (con override avanzado y «otro
  modelo» manual), permite añadir y reordenar respaldos y enlaza a Administración → IA para crear
  conectores. La extracción lee ese ajuste y pasa al gateway el conector, modelo, precios y
  presupuestos por llamada; el gateway toma la credencial de `ai_connectors` y usa los valores de
  la selección para el cuerpo de la petición, la reserva del tope y el coste real. `ai_usage`
  registra conector + modelo + tokens + coste. El conector y el modelo viajan en el token de
  revisión y se guardan en `imports` al confirmar.
- **Clave que no descifra.** `crypto.decrypt` devuelve `null` con la clave maestra ausente, rotada o
  corrupta; el conector pasa a `key_status = 'unreadable'` y la llamada falla cerrada con
  `ai_key_unavailable` (se salta al respaldo; si no hay, la extracción falla). Nunca se envía una
  petición con la clave vacía ni se cae a otro texto. La rotación de `SETTINGS_ENCRYPTION_KEY` está
  en `docs/infrastructure.md`: ventana de mantenimiento, re-cifrado de `settings.value_encrypted` y
  `ai_connectors.api_key_encrypted` con la clave nueva, y despliegue de la clave nueva sola cuando
  ya no queda ningún valor con la vieja. Rotar la clave invalida las revisiones en curso (el token
  se firma con una derivada); es aceptable, se vuelven a extraer.
- **Antes de llamar** se comprueba el tope con el **máximo que la llamada puede costar**, no con una
  media: `sum(cost_micros) del mes + coste_max <= monthly_cap_micros`, con
  `coste_max = max_input_tokens × input_price + max_output_tokens × output_price` de la selección
  del módulo (`finances.ai`) para esa llamada. La extracción se rechaza antes de llamar si su texto
  estimado supera `max_input_tokens` (`details.reason = 'statement_too_large_for_connector'`). Si no
  cabe en el tope, no hay llamada,
  `ai_usage.outcome = 'cap_blocked'` con `estimated_micros = coste_max` y la extracción falla con
  `ai_cap_exceeded`. La reserva es una cota real, así que una llamada no puede rebasar el mes.
- **Después de llamar** se interpreta el error: `401`/`403` → `status = 'error'`; `402` o mensaje
  de cuota agotada → `status = 'no_balance'`, `status_changed_at = now()`; `429` → `no_balance` si
  el proveedor lo dice así, `error` si es límite temporal, **sin reintento automático**. Un conector
  `no_balance`/`error`/`unreadable` no se elige en la siguiente llamada: se salta.
- Un conector `no_balance` vuelve a `active` solo cuando el administrador pulsa Probar y responde
  bien (o lo edita). No hay sondeo. Cada alta, edición, prueba y archivo deja fila en
  `admin_actions` (§4.9).

### 8.6 Coste por extracto

Los precios viven en la selección de modelo por módulo (`finances.ai`: conector + modelo +
`input_price_micros_per_mtok` + `output_price_micros_per_mtok` + máximos de tokens), no en el
conector ni congelados en el código: cambian y cada proveedor factura distinto. La lista curada en
código solo pre-rellena el formulario; el valor guardado es el que se usa y si no se conoce el
precio hay que introducirlo antes de guardar. La estimación que se enseña antes de importar:

```text
coste_mostrado (estimación) = ceil((500 × páginas + 200) × input_price_micros_per_mtok  / 1_000_000)
                            + ceil((90 × movimientos + 400) × output_price_micros_per_mtok / 1_000_000)
coste_reservado (tope)      = max_input_tokens  × input_price_micros_per_mtok  / 1_000_000
                            + max_output_tokens × output_price_micros_per_mtok / 1_000_000
```

La estimación que se enseña antes de importar sale de páginas y movimientos. La comprobación del
tope usa `coste_reservado`, que es una **cota real** (los máximos configurados en la selección del
módulo), así que una llamada no puede rebasar el mes. El coste real se guarda después y sustituye a
la estimación en el gasto del mes siguiente.

Ejemplo **ilustrativo** con precios de gama alta (3 €/Mtok de entrada, 15 €/Mtok de salida),
20 páginas y 80 movimientos: estimación ≈ 30.600 + 114.000 = 144.600 micros ≈ 0,14 €; reserva con
`max_input_tokens = 32.000` y `max_output_tokens = 8.000` = 96.000 + 120.000 = **216.000 micros ≈
0,22 €**. Doce extractos al año reservan 2,6 € y cuestan ~1,7 €. El coste real de cada llamada se
guarda en `ai_usage`; el panel enseña estimado, reservado y real. Los precios concretos se confirman
al crear el conector contra la página del proveedor: no se congelan aquí.

## 9. Privacidad y seguridad

El extracto es el dato más sensible del producto: dice dónde vive la familia, qué come, qué paga y
a quién. El diseño lo trata así.

1. **Claves.** Cifradas con el `SETTINGS_ENCRYPTION_KEY` existente (AES-256-GCM, formato `v1:`,
   `packages/core/src/crypto.ts`), nunca en claro en base, logs ni respuestas. La API devuelve
   `api_key_last4`, proveedor, modelo y estado. **Una clave que no descifra es un fallo cerrado**:
   `decrypt` devuelve `null`, el conector queda `key_status = 'unreadable'` y la llamada falla con
   `ai_key_unavailable`; nunca se usa una clave vacía. **Rotación** (se añade a
   `docs/infrastructure.md` en la tarea 01): ventana de mantenimiento; leer y re-cifrar
   `settings.value_encrypted` y `ai_connectors.api_key_encrypted` con la clave nueva; desplegar la
   clave nueva; verificar que cada conector descifra (Probar) y solo entonces retirar la vieja. No
   hay descifrado con dos claves a la vez ni caída silenciosa a texto plano.
2. **El fichero no se guarda nunca**, ni temporalmente, ni en Storage, ni en disco, ni en caché, y
   no hay ajuste que lo active. Se transmite en la petición de extracción, se procesa y se descarta
   al responder; no hay bucket `finances-statements` ni `stored_path`.
3. **IBAN truncado**: el IBAN completo no se persiste; el prompt pide omitirlo en la respuesta y la
   revisión no lo muestra. Un IBAN completo no sobrevive a la petición.
4. **No se guarda la respuesta cruda del modelo** ni una fila por movimiento extraído: se valida,
   se usa para construir la revisión y se descarta. No hay `statement_extractions` ni job de purga;
   al confirmar solo quedan `imports` (resumen) y `movements` (lo revisado).
5. **La revisión vive en el cliente.** Filas y ediciones están en la memoria del panel/app/PWA; el
   servidor solo tiene un token firmado con metadatos, sin filas ni importes, que caduca en 24 h. La
   PWA y Android guardan además un borrador local de la revisión en curso para reanudar importaciones
   largas más tarde (decisión del propietario, 2026-12-19); se borra al confirmar, descartar o
   caducar. Si se pierde, hay que volver a extraer: cuesta unos céntimos y es la consecuencia
   aceptada de no guardar el documento en el servidor (§6.5). El panel mantiene la revisión solo en
   memoria de la pestaña.
6. **Retención de uso de IA**: `ai_usage` guarda conector, tokens e importe, **nunca** el contenido;
   se conserva 13 meses y solo lo lee el servidor. **No es un extracto guardado**: no tiene filas, ni
   periodo, ni cuenta, ni concepto, ni nombre de fichero; es la contabilidad de la llamada y la única
   escritura antes de confirmar. Sin ella el tope mensual no se puede sostener (decisión aceptada por
   el propietario); se dice aquí para que nadie la confunda con persistir el documento.
7. **Proveedores.** Se prefieren de retención cero (la familia OpenCode Console es la recomendada) y
   el conector exige una casilla de confirmación con fecha y actor
   (`zero_retention_confirmed_at/by`). La afirmación «no entrena con los datos» se verifica contra
   la política del proveedor al crearlo, no se asume: la spec deja el enlace y la fecha. El PDF sí
   viaja al proveedor para extraerlo; por eso la retención del proveedor importa.
8. **Sin contenido en logs ni errores.** El envelope de error (ADR 0007) no expone rutas internas y
   los errores no copian conceptos ni importes; los conceptos del banco son datos personales.
9. **Autorización.** Módulo activo + concesión + scope + pertenencia a la cuenta; un `viewer` no
   escribe ni extrae; archivar una cuenta exige `owner` y un conector, `admin`/`super_admin`. La
   suite RLS prueba el cruce entre dos cuentas de dos familias.
10. **Abuso.** Extracción máxima de 10 por **usuario** y hora (el rate limit del Core es por
    identidad, no por cuenta), tamaño máximo (4 MB, configurable entre 1 y 4; el cuerpo de petición
    de Vercel Functions admite 4,5 MB por defecto y responde 413 por encima), páginas máximas (60) y
    tope de gasto por conector. Una extracción rechazada no consume llamada de IA.
11. **Borrado.** Desinstalar el módulo borra su esquema; no hay ficheros ni objetos de Storage que
    borrar. El borrado de un usuario deja `created_by` a `null` en importaciones y movimientos, como
    exige D16 del Core.
12. **MCP de solo lectura.** Las tres tools leen por el caso de uso con `finances:read`, filtran por
    pertenencia y no devuelven IBAN, clave de conector ni datos de la extracción. El cliente OAuth ve
    solo lo que el usuario concede, y desconectar la concesión corta el acceso en la siguiente
    petición.

## 10. Superficies

Regla de [`client-parity.md`](../../conventions/client-parity.md): cada tarea declara las tres.

Todas las listas y el informe comparten los mismos filtros: rango de fechas, varias categorías
(agrupadas, con seleccionar todo), los atributos cerrados (`nature`, `recurring`, `cost_type`,
`beneficiary`, `reimbursable`) y sobre. El filtro es un botón compacto **«Filtros»** que abre un
modal en el panel o una hoja inferior en la app/PWA, con los filtros aplicados como chips discretos
y quitables, nunca como una tarjeta siempre visible. El prototipo clicable que cerró estas
decisiones es local y vive fuera del repositorio; sus capturas PNG no se versionan.

### 10.1 Panel (`apps/admin`, `/panel`)

| Pantalla | Qué ofrece |
|---|---|
| **Ajustes → IA** (`/panel/settings/ai`) | Administración de instancia del Core: rejilla de proveedores con logos oficiales (OpenAI, Google Gemini, Claude/Anthropic, OpenRouter y OpenCode Console), campo de clave visible con mostrar/ocultar que nunca se devuelve (solo `last4` se guarda en `char(4)` y se muestra como `····last4`), opciones avanzadas plegables limitadas a tope mensual y moneda de facturación, y Probar / Editar / Archivar; estado con fecha y gasto del mes frente al tope; las tarjetas no muestran modelo. Probar usa el modelo de prueba por defecto del proveedor desde metadatos de código y presupuestos fijos. Nueva sección de ajustes del Core (`settings-sections.ts`, `minRole: admin`) con una página propia, no el editor clave-valor. La sección `security` sigue en `super_admin` |
| **Uso de IA** (sección Platform, junto a Modules y Backups) | Libro global de `ai_usage` entre módulos: filtro por módulo, resultados `ok|cap_blocked|quota|rate_limited|error`, tokens y coste estimado/reservado y real en €; 13 meses y nunca el contenido del extracto |
| **Ajustes del módulo** (`/panel/modules/finances`, página estándar) | Ajustes estándar del módulo (`default_currency`, `ocr_enabled`, `max_file_mb` mínimo 1 máximo 4 por defecto 4, `max_pages` por defecto 60) y el control propio de `finances.ai`: conector → select de modelo cargado del proveedor a través del conector, precios y límites auto-rellenados con override avanzado y «otro modelo» manual, respaldos ordenados (añadir/quitar/subir/bajar) y enlace a Administración → IA. Sin página propia de ajustes ni `finances.ai_connectors`. No hay ajuste de almacenamiento: nada se guarda (§4.8) |
| **Miembros** (`/panel/finances/members?account=<id>`) | Lista de miembros y rol, alta por email, cambio de rol, baja, salir, enlace a `/panel/invitations` para quien no tiene cuenta, y asignación de owner en una cuenta huérfana (super_admin) |
| **Resumen** (`/panel/finances`) | Cuentas, cuentas bancarias, últimas importaciones (periodo, creados, omitidos, checksum) y accesos a importar; el modal de Nueva cuenta pide «Propietario (email)» opcional a `admin`/`super_admin` (vacío = el propio admin; otro email = cuenta a nombre de esa persona) y muestra el aviso de que quien llama será propietario al resto |
| **Importaciones** (`/panel/finances/imports`) | Listado de registros confirmados: periodo, cuenta, creados/omitidos, conector/modelo y checksum; sin fichero ni detalle de extracción; filtros comunes con botón «Filtros» y chips quitables |
| **Importar** (`/panel/finances/import`) | Ruta accesible por URL y por la acción general **Importar extracto** de la fila de pestañas del módulo (oculta en la propia página de importar y en el chooser; la ruta sigue en `admin_pages` pero no se pinta como pestaña en la navegación). Subida, extracción y **revisión en memoria por concepto** (agrupada por concepto normalizado + dirección): paso 1 de conceptos bloqueantes (categoría/atributos/sobre, `beneficiario` y `reembolsable`, mixtas con aplicar a todos o resolver individualmente), paso 2 de tarjetas por concepto con un interruptor de aprender regla por concepto, resumen (conceptos, movimientos, total, reglas, coincidencias) y paso 3 opcional de movimientos sueltos (no recordar, variables o mixtas individuales) sin aprender regla; «Ver movimientos», pastillas de grupo (y «no es gasto» en `banca.*`), aviso de categoría variable y de checksum, interruptor «marcar este concepto como de categoría variable» / «este concepto siempre es X, recuérdalo», y Confirmar. Valida el tamaño antes de subir con «El fichero supera los 4 MB. Divídelo por meses o expórtalo en CSV.» y avisa de que no se cierre la pestaña. Sin grupos ofrece **Crear grupo** en línea y sin cuentas bancarias ofrece **Añadir cuenta bancaria** en línea (también como opción «+ Nueva cuenta bancaria» del selector); al crear refresca las opciones y preselecciona el grupo o cuenta bancaria nueva, y el `viewer` no ve esas acciones. Usa las mismas acciones de creación de cuentas del panel |
| **Movimientos** (`/panel/finances/movements`) | Listado de movimientos confirmados con los filtros comunes (botón «Filtros», modal y chips quitables), detalle del movimiento y corrección de clasificación donde lo permite la API (`PATCH /movements/{id}`), con la decisión auditada; acción **Acción en lote** visible para owner/member (oculta a viewer) con diálogo de dos pasos: cambios parciales (dejar sin cambios), vista previa con recuento y muestra, casilla de actualizar la regla solo con un concepto compartido y aviso de 0 coincidencias, confirmación con aviso y recarga de la lista |
| **Reglas** (`/panel/finances/rules`) | Listado con filtros comunes, edición de patrón/categoría, activar/silenciar, borrar (solo manuales), aviso de histórico no reescrito; **sección «Conceptos variables»** con el diccionario `concept_patterns` (patrón, prefijo/exacto, motivo, quién y cuándo lo cambió) y opción de quitar la marca (`PATCH /concepts/{id}`, `finances:read_write`) para que la próxima confirmación vuelva a aprender |
| **Informe** (`/panel/finances/report`) | Filtros comunes (rango de fechas, varias categorías agrupadas con seleccionar todo, atributos cerrados y sobre) con botón «Filtros» y chips quitables; gasto por sobre, categoría y beneficiario, coste anual por sobre, bloque de trabajo (por categoría y reembolsable), bloque de banca (por categoría), `internal` aparte, exportación CSV; las filas de categoría muestran su icono y color; sección **Presupuestos mensuales** por grupo con selector de grupo/mes, barras con umbrales 80/100 %, alta/edición/borrado y aviso de alertas de presupuesto en el resultado de la importación |
| **Categorías** (`/panel/finances/categories`) | Lista de solo lectura del catálogo cerrado: los 14 grupos con su icono y color y sus 69 hojas anidadas con icono; cada fila muestra clave, etiqueta localizada y acento de color; buscable por etiqueta o clave, accesible y responsive sin scroll horizontal a 390 px; registrada en `admin_pages` y `MODULE_PAGES` |
| **Dashboard** | Widget de panel (`finances.metric`): importaciones del mes y gasto del mes |

### 10.2 App Android (`apps/android`)

| Pantalla | Qué ofrece |
|---|---|
| Módulo (`FinancesScreen`) | Cuentas y cuentas bancarias, últimas importaciones, miembros y rol |
| Miembros | El `owner` añade por email, cambia rol, quita y sale; el resto solo lista |
| Importar (destino, no pestaña) | Se abre desde la acción general **Importar extracto** dentro de un grupo (o enlace directo/notificación); sin fila de pestañas, la cabecera del módulo con Atrás vuelve a la pestaña anterior con confirmación de descartar si hay revisión activa, y el resultado cambia a Movimientos/Presupuestos cerrando el destino. Selector de documentos (Storage Access Framework) para PDF/CSV/XLSX; extracción y **revisión en memoria** (sin `uploaded → review`: no hay estado de servidor) |
| Revisión | La lista revisable en el ViewModel agrupada por concepto + dirección con los mismos pasos adaptativos que panel y PWA: paso 1 de conceptos bloqueantes, paso 2 de tarjetas por concepto con un interruptor de aprender regla por concepto y resumen, y paso 3 opcional de movimientos sueltos (no recordar, variables o mixtas individuales) con editor completo sin aprender regla; «Ver movimientos», categoría/atributos/sobre en chips con icono y color de grupo y aviso «Sin categoría», `beneficiario`/`reembolsable`, selector de categoría buscable con filtro sin tildes, bloqueo de recurrencia/coste fijos al elegir Suscripción, quitar filas, pastillas de grupo, aviso de categoría variable con su interruptor, aviso de checksum y Confirmar; aviso de no cerrar la app |
| Movimientos | Listado de movimientos confirmados con filtros comunes (botón «Filtros» con hoja inferior y chips quitables), detalle y corrección de clasificación donde lo permite la API (`PATCH /movements/{id}`); acción **Acción en lote** para owner/member con hoja de dos pasos (cambios parciales, vista previa, regla solo si el concepto es único, confirmación y recarga) |
| Informe | Rango de fechas, coste por sobre, bloque de trabajo y bloque de banca (junto al de trabajo y encima de internos), filtros comunes de categorías, atributos y sobre y agrupación por beneficiario, solo lectura; sección **Presupuestos mensuales** con progreso y edición para owner/member y solo lectura para viewer; el resultado de importación muestra `budget_alerts` con acceso a presupuestos |
| Widget de portada | `finances.summary`: gasto del mes, importaciones recientes y hasta tres presupuestos del mes actual con barra y estado (`widget_summary.budgets`) |

Las etiquetas de categoría y grupo llegan **ya resueltas** del `GET /api/v1/finances/categories` en el
idioma de la petición; la app no bundlea las 60 etiquetas ni las resuelve por su cuenta. Los
iconos y colores del catálogo sí se pintan en los selectores de categoría, la hoja de filtros,
los movimientos y el informe (mapa de trazos `FinancesIcons.kt` espejo del de la PWA); la lista
completa de Categorías vive en el panel y la app/PWA muestran icono y color en sus selectores e
informe. No hay aviso push de extracción: la extracción es síncrona y el usuario está mirando.

No lleva en v1: administración de conectores, edición de reglas, gestión de miembros ni ajustes de
almacenamiento (no hay). Es la misma regla que dejó la administración en el panel (sprint 22). El
cambio llega al APK: sube `versionName`/`versionCode` y su entrada en `Changelog.kt` (español e
inglés).

### 10.3 PWA (`/app`)

| Pantalla | Qué ofrece |
|---|---|
| `/app/finances` | Cuentas, importaciones recientes y miembros; el `owner` gestiona altas, roles y bajas |
| `/app/finances/import` | Sin pestañas ni píldora Importar seleccionada; enlace claro de vuelta a Movimientos (la acción general **Importar extracto** vive en la barra de grupo del resto de páginas, incluyendo `account` y el filtro de banco activo). Subida desde el selector de ficheros, extracción y **revisión en memoria** con el interruptor de categoría variable / «siempre es X, recuérdalo»; aviso de no cerrar la pestaña; cuenta y cuenta bancaria explícitas en la revisión y el resultado. Sin grupos ofrece **Crear grupo** con la hoja existente del inicio (el usuario queda como `owner`) y sin cuentas bancarias ofrece **Añadir cuenta bancaria** en línea (también como opción «+ Nueva cuenta bancaria» del selector); al crear refresca las opciones y preselecciona el grupo o cuenta bancaria nueva. El `viewer` no ve las acciones de añadir cuenta bancaria y conserva el aviso existente |
| `/app/finances/movements` | Listado de movimientos confirmados con filtros comunes (botón «Filtros», hoja inferior y chips quitables), detalle y corrección donde lo permite la API (`PATCH /movements/{id}`), más la hoja de reclasificación en lote de dos pasos visible para owner/member y oculta a viewer |
| `/app/finances/report` | Informe de solo lectura con los filtros comunes (botón «Filtros», hoja inferior y chips quitables) y tarjeta **Presupuestos mensuales** con progreso y alta/edición/borrado para owner/member (solo lectura para viewer); el resultado de importación muestra `budget_alerts` con enlace a presupuestos y `/app/finances` resume el progreso del grupo |

Sin widgets ni FCM (limitación de la PWA, sprint 22). Las categorías se leen de
`GET /api/v1/finances/categories` con las etiquetas ya en el idioma de la petición y los iconos y
colores del catálogo se muestran en los selectores de categoría, filtros, movimientos e informe
(la lista completa de Categorías es del panel por decisión de paridad). La administración
de instancia (conectores, reglas globales, ajustes) enlaza al panel; los miembros los gestiona el
`owner` desde la propia PWA. La revisión no se guarda: recargar la pestaña la pierde.

## 11. API v1 y MCP

### 11.1 API

Ruta canónica `/api/v1/finances` (slug público del módulo), `moduleKey: "finances"`. **Dos scopes**,
los que una clave de máquina o una concesión OAuth puede llevar (el guard solo otorga
`<módulo>:read` y `<módulo>:read_write`): `finances:read` para todas las lecturas (API y las tres
tools MCP) y `finances:read_write` para toda escritura. No hay scopes por recurso: una clave con
`finances:read` no escribe, y las reglas de quién puede tocar qué viven en el caso de uso
(`owner`/`member`/`viewer`), no en el scope. Envelope de error del ADR 0007; ids en la URL;
paginación por cursor donde hay listas.

| Método | Ruta | Scope | Qué hace |
|---|---|---|---|
| GET | `/accounts` | `finances:read` | Cuentas del llamante y rol |
| POST | `/accounts` | `finances:read_write` | Crea cuenta; el llamante es `owner`, o un `admin`/`super_admin` indica `owner_email` de otro usuario activo (que pasa a ser `owner`; el admin no es miembro) |
| GET | `/accounts/{id}/bank-accounts` | `finances:read` | Cuentas bancarias |
| POST | `/accounts/{id}/bank-accounts` | `finances:read_write` | Alta de cuenta bancaria |
| GET | `/accounts/{id}/members` | `finances:read` | Miembros y roles |
| POST | `/accounts/{id}/members` | `finances:read_write` | Añade por email (owner); respuesta genérica |
| PATCH | `/accounts/{id}/members/{memberId}` | `finances:read_write` | Cambia rol (owner) |
| DELETE | `/accounts/{id}/members/{memberId}` | `finances:read_write` | Quita (owner; no al último owner) |
| POST | `/accounts/{id}/leave` | `finances:read_write` | Salir; el último owner debe transferir |
| POST | `/accounts/{id}/owner` | `finances:read_write` | Un `super_admin` asigna owner a una cuenta huérfana; cualquier otro rol recibe `forbidden` |
| POST | `/extract` | `finances:read_write` | Multipart: fichero + `account_id` + `bank_account_id`; devuelve la revisión y el token, **no escribe** (salvo `ai_usage`) |
| POST | `/imports` | `finances:read_write` | Confirma la revisión: token + filas (`category_variable` opcional para marcar/desmarcar el concepto) + acuse; `Idempotency-Key` obligatoria; una transacción |
| GET | `/imports` | `finances:read` | Registros confirmados (periodo, creados, omitidos, conector/modelo, checksum) |
| GET | `/imports/{id}` | `finances:read` | Un registro y su recuento; sin fichero ni detalle de extracción |
| GET | `/imports/{id}/movements` | `finances:read` | Movimientos creados por esa importación |
| PATCH | `/movements/{id}` | `finances:read_write` | Corrección con decisión auditada |
| POST | `/movements/bulk` | `finances:read_write` | Vista previa (`dry_run`) o aplicación en lote sobre los movimientos filtrados del grupo: cambio parcial validado, una decisión `override` por movimiento cambiado, tope 5000 y upsert opcional de la regla exacta de cuenta si todos comparten un concepto |
| GET | `/categories` | `finances:read` | Catálogo (14 grupos y 69 hojas) con etiquetas en el idioma de la petición, `group.color_slot`, `group.icon` y `leaf.icon` |
| GET | `/concepts` | `finances:read` | Diccionario de conceptos (`pattern`, `match`, `category_variable`, `reason`, `source`, `updated_by`, `created_at`, `updated_at`); filtro opcional `category_variable=true\|false` |
| PATCH | `/concepts/{id}` | `finances:read_write` | Alterna `category_variable` (y `reason` opcional), guarda quién y cuándo; devuelve `{ concept }` |
| GET | `/rules` | `finances:read` | Reglas de la cuenta |
| POST | `/rules` | `finances:read_write` | Alta manual |
| PATCH/DELETE | `/rules/{id}` | `finances:read_write` | Edición y borrado (solo manuales) |
| GET | `/budgets` | `finances:read` | `?account_id&month?` (`YYYY-MM`; por defecto el mes actual en el huso de la instancia): presupuestos del grupo con `spent_minor`, `remaining_minor`, `percent` y `status` (`ok`/`warning` ≥80 %/`exceeded` ≥100 %); cualquier miembro activo incluido `viewer` |
| PUT/DELETE | `/budgets/{groupKey}` | `finances:read_write` | `?account_id`; `PUT { amount_minor }` (>0) hace upsert del presupuesto del grupo personal y devuelve `{ budget }`; `DELETE` lo quita (204, idempotente); `viewer` → `forbidden`, no personal/desconocido → `validation_failed`/`invalid_group` |
| GET | `/report` | `finances:read` | `?from&to&group_by=envelope\|category\|beneficiary` y filtros comunes (varias categorías, atributos cerrados y sobre); excluye `internal.*`, `trabajo.*` y `banca.*` del total de consumo y devuelve los bloques de trabajo y banca (banca junto a trabajo, por encima de `internal`) |
| GET | `/envelopes` | `finances:read` | Sobres de la cuenta |
| POST/PATCH | `/envelopes` | `finances:read_write` | Alta y edición de sobres |

- **Idempotencia solo donde hay escritura.** `POST /imports` exige `Idempotency-Key` con
  `withIdempotency` (`packages/core/src/api/idempotency.ts`, tabla `public.api_idempotency`,
  migración 0047): la misma clave devuelve la misma respuesta y no crea otra importación. Las demás
  escrituras (`PATCH /movements`, reglas, miembros, sobres) también la exigen con
  `endpoint = "finances/<ruta>"`. La extracción **no** se idempotenta: no escribe y cada llamada
  cuesta, así que va limitada por rate limit y no por clave.
- **Rate limits por identidad, no por cuenta.** El Core limita por usuario o clave con los ajustes
  de instancia (`rate_limit.mobile_per_min`, `rate_limit.api_key_per_min`,
  `rate_limit.write_per_min`); la extracción añade un bucket propio de 10/hora **por usuario**. No
  hay límite por cuenta porque el contador no conoce la cuenta.
- **Tamaño de subida.** `POST /extract` acepta ficheros de hasta `finances.max_file_mb` (mínimo 1,
  máximo 4, por defecto 4 MB). El cuerpo de petición de Vercel Functions es de 4,5 MB por defecto y
  por encima responde 413 antes del handler; el cliente valida antes de subir con el mensaje «El
  fichero supera los 4 MB. Divídelo por meses o expórtalo en CSV.».
- **Presupuestos y alertas.** `GET/PUT/DELETE /budgets` documentados arriba; `POST /imports`
  añade de forma aditiva `budget_alerts` cuando la importación empeora el estado de un presupuesto
  del mes tocado. El gasto usado coincide con el gasto personal del informe y los umbrales se
  comparan en enteros exactos (80 % aviso, 100 % superado).
- **Confirmar** es un solo lote: si una fila no tiene categoría o es inválida, la llamada se rechaza
  con `conflict`/`validation_failed` y los `row_id`, y no se escribe nada (todo o nada). Los
  duplicados no son error: se omiten y se devuelven.
- **Diccionario de conceptos variables.** `GET /concepts` alimenta la sección del panel y la
  revisión; `PATCH /concepts/{id}` quita o pone la marca con `category_variable` y `reason`, y
  registra `updated_by` (llamante) y `updated_at`. El confirm también puede cambiar la marca por
  fila (§6.2, §7.6); la siguiente extracción y confirmación leen la fila actualizada.
- **Reclasificación en lote.** `POST /movements/bulk` exige `account_id` y miembros activos
  `owner`/`member` (`viewer` → `forbidden`, no miembro → `not_found`). Los filtros son los mismos de
  `GET /movements` y el WHERE se comparte en `movements.ts` para que lista y lote no diverjan; el
  filtro siempre queda encapsulado en la cuenta. `dry_run` no escribe ni audita; la aplicación
  valida todas las filas fusionadas y escribe movimientos, decisiones y regla opcional en una
  transacción. Reaplicar los mismos cambios no inserta decisiones nuevas. `multiple_concepts` y
  `too_many_movements` devuelven `validation_failed` con detalles y dejan todo intacto.
- `pnpm check:openapi` es la puerta: toda ruta publicada en `docs/api/openapi.json` y en el DTO de
  la app.

### 11.2 MCP

Decidido por el propietario el 2026-12-14 (D2, §16): **solo lectura en v1**. Tres tools, todas
`kind: read`, `audience: user`, `exposure: default` y scope `finances:read`; el techo de instancia es
`mcp_exposed = read`. En el manifest no existe un valor `read` para `exposure` (enum
`default|optional`): el «solo lectura» se declara con `kind: read`, con que ninguna tool exija un
scope de escritura y con la política de instancia.

| Tool | Entrada | Qué responde |
|---|---|---|
| `finances_list_accounts` | — | Los grupos compartidos y sus cuentas bancarias que el llamante puede ver |
| `finances_list_movements` | `account_id?`, `from`, `to`, `category_key?`, `nature?`, `recurring?`, `cost_type?`, `beneficiary?`, `reimbursable?`, `envelope_id?`, `cursor?` | Movimientos confirmados por cuenta, rango de fechas, categoría, atributo y sobre; paginado por cursor |
| `finances_report` | `from`, `to`, `group_by: category\|envelope\|beneficiary` | Totales por categoría, por sobre o por beneficiario del periodo; el total de consumo **excluye `internal.*`, `trabajo.*` y `banca.*`** y trabajo y banca van en sus bloques. Es el informe que el propietario quiere preguntarle a un asistente |

- **Los nombres llevan el slug público `finances_`, no la `key` `finances`**: `mcp-tools.test.ts`
  exige que toda tool empiece por el prefijo del slug (`notnow_`, `oweno_`, y aquí `finances_`). Es
  la misma regla que hace `/api/v1/finances`.
- **Sin tools de escritura en v1**: un movimiento nace de una importación confirmada, no de un
  asistente, y el banco es el último sitio donde abrir una ruta de escritura. La revisión ni
  siquiera existe en el servidor hasta confirmar. Volverá, si se pide, con la revisión y las reglas
  ya en producción y con su propia decisión escrita.
- Las tres leen por el caso de uso (no por SQL), filtran por pertenencia a la cuenta y no devuelven
  IBAN, clave de conector ni extracción cruda.
- `mcp.description`: «Shared groups, confirmed bank movements and spending reports.»
  `mcp.questions`: «How much did we spend on fuel this year?», «What does the car cost us per
  year?», «Which category grew the most between two dates?», «How much did we spend per envelope
  last year?», «How much went to the children this year?».
- `docs/mcp.md` documenta las tres y `pnpm mcp:catalogue:check` congela el catálogo.

### 11.3 API de administración de conectores

El panel de Ajustes → IA no inventa un canal: usa rutas del Core, solo `admin`/`super_admin`, con
los scopes de Core `settings:read`/`settings:write` y auditoría en `admin_actions` (§4.9).

| Método | Ruta | Qué hace |
|---|---|---|
| GET | `/api/v1/settings/ai/connectors` | Lista con proveedor, nombre, `last4`, estado, última prueba y gasto del mes (sin modelo) |
| POST | `/api/v1/settings/ai/connectors` | Alta; la clave se cifra y nunca se devuelve |
| PATCH | `/api/v1/settings/ai/connectors/{id}` | Edita nombre, tope, moneda y clave (si viene) |
| GET | `/api/v1/settings/ai/connectors/{id}/models` | Catálogo de modelos del proveedor a través del conector (host fijo, clave descifrada, sin loguearla); fallback curado ante error o vacío; solo admin |
| POST | `/api/v1/settings/ai/connectors/{id}/test` | Probar: llamada mínima con el modelo de prueba por defecto del proveedor, guarda `last_test_ok/error` |
| DELETE | `/api/v1/settings/ai/connectors/{id}` | Archiva (nunca borra); deja de elegirse y conserva su gasto |

No hay ajuste `finances.ai_connectors` (decisión 13): el conector y el modelo se eligen en el
ajuste estándar `finances.ai` de la página del módulo, que es lo que lee la extracción; no existe
un pool global ordenado del que caer al archivar. La pantalla **Uso de IA** de Platform lee
`ai_usage` con filtro de módulo, resultados `ok|cap_blocked|quota|rate_limited|error`, tokens,
modelo y coste estimado/reservado y real en €; 13 meses y nunca el contenido (§4.7).

## 12. Manifest (borrador)

```jsonc
{
  "key": "finances",
  "name": "Finances",
  "branding": {
    "description": "Shared groups, bank accounts, statement imports, learned rules and yearly cost per envelope.",
    "icon": "assets/icon.svg",
    "color": "graphite"
  },
  "version": "1.3.0",
  "contract": 1,
  "is_public": false,
  "migrations": [
    { "version": "1.0.0", "up": "./sql/001-init.sql", "down": "./sql/001-init.down.sql", "digest": "sha256:1b64f1154935e4a209d40ec352122b8b3eff647cd317ad5e6e4d41052c9d332a", "down_digest": "sha256:5661a1ec12671ae49c376d307228827625884cc8ab77bf5f71275dedca1aa8d4" },
    { "version": "1.1.0", "up": "./sql/002-rules.sql", "down": "./sql/002-rules.down.sql", "digest": "sha256:f3dbc93282ca56c244d7015abc0bdbf1c643b1029e610ac8c047bcf8d0623e1d", "down_digest": "sha256:e211eb16d682c004aeaad7bd173bb4d9617fcb89998856d3eaa5d4caf5cdaf9c" },
    { "version": "1.2.0", "up": "./sql/003-imports.sql", "down": "./sql/003-imports.down.sql", "digest": "sha256:f99daa9b38ed661b5685aac9be4f9490f3bc1b48a5daada0a22504609587acd7", "down_digest": "sha256:a84a86643dbcbf53533acba9978cb4a2b9c6a1961c9817f1ffd5179b7aa5fcc6" },
    { "version": "1.3.0", "up": "./sql/004-concepts.sql", "down": "./sql/004-concepts.down.sql", "digest": "sha256:065279aa9c6acccbeeaf65019517b2f70c784785ffb056430b400904e7861b54", "down_digest": "sha256:b0175d88e77482d6f8adcdd98d8e456c3dff224b008c4f50b144c2e1f792717e" }
  ],
  "settings": [
    {
      "category": "finances",
      "label": "Finances",
      "icon": "wallet",
      "sort_order": 100,
      "settings": [
        { "key": "default_currency", "type": "currency", "default": "EUR", "label": "Default currency", "is_public": false, "is_secret": false, "mcp_access": "read", "sort_order": 10 },
        { "key": "ocr_enabled", "type": "bool", "default": true, "label": "OCR for scanned PDFs", "is_public": false, "is_secret": false, "mcp_access": "none", "sort_order": 40 },
        { "key": "max_file_mb", "type": "int", "min": 1, "max": 4, "default": 4, "label": "Maximum file size (MB)", "is_public": false, "is_secret": false, "mcp_access": "none", "sort_order": 50 },
        { "key": "max_pages", "type": "int", "min": 1, "max": 200, "default": 60, "label": "Maximum pages per statement", "is_public": false, "is_secret": false, "mcp_access": "none", "sort_order": 60 },
        { "key": "ai", "type": "json", "default": null, "label": "AI connector and model", "help": "Connector and model used for scanned statements, with ordered fallbacks. Choose them here; create connectors in Settings → AI.", "is_public": false, "is_secret": false, "mcp_access": "none", "sort_order": 70 }
      ]
    }
  ],
  "i18n": ["en", "es", "ca", "it", "fr", "de", "pt", "gl", "eu"],
  "scopes": ["finances:read", "finances:read_write"],
  "mcp": {
    "description": "Shared groups, confirmed bank movements and spending reports.",
    "questions": [
      "How much did we spend on fuel this year?",
      "What does the car cost us per year?",
      "Which category grew the most between two dates?",
      "How much did we spend per envelope last year?",
      "How much went to the children this year?"
    ]
  },
  "mcp_tools": [
    {
      "name": "finances_list_accounts",
      "kind": "read",
      "description": "List the shared groups and bank accounts the caller can see.",
      "scopes": ["finances:read"],
      "audience": "user",
      "exposure": "default",
      "examples": ["Which shared groups can I see?", "What bank accounts do we have?"]
    },
    {
      "name": "finances_list_movements",
      "kind": "read",
      "description": "List confirmed movements for a group, filtered by date range, category, attributes and envelope, paginated by cursor.",
      "scopes": ["finances:read"],
      "audience": "user",
      "exposure": "default",
      "examples": ["How much did we spend on fuel this year?", "Show the supermarket movements from last month."]
    },
    {
      "name": "finances_report",
      "kind": "read",
      "description": "Totals by category, envelope or beneficiary for a period; the consumption total excludes internal transfers, work spending and banking savings/investment, which are reported in their own blocks.",
      "scopes": ["finances:read"],
      "audience": "user",
      "exposure": "default",
      "examples": ["What does the car cost us per year?", "How much did we spend per envelope last year?", "How much went to the children this year?"]
    }
  ],
  "admin_pages": [
    { "route": "overview", "label": "Finances overview", "icon": "wallet", "group": "module", "role": "admin" },
    { "route": "members", "label": "Members", "icon": "users", "group": "module", "role": "admin" },
    { "route": "imports", "label": "Imports", "icon": "box", "group": "module", "role": "admin" },
    { "route": "import", "label": "Import statement", "icon": "add", "group": "module", "role": "admin" },
    { "route": "movements", "label": "Movements", "icon": "list", "group": "module", "role": "admin" },
    { "route": "rules", "label": "Rules", "icon": "tag", "group": "module", "role": "admin" },
    { "route": "report", "label": "Report", "icon": "chart", "group": "module", "role": "admin" },
    { "route": "categories", "label": "Categories", "icon": "tag", "group": "module", "role": "admin" }
  ],
  "dashboard_widgets": [
    { "key": "finances.summary", "type": "summary", "surface": "app", "title": "Spending", "icon": "wallet", "order": 10, "data_fn": "widget_summary" },
    { "key": "finances.metric", "type": "metric", "surface": "panel", "title": "Imports this month", "icon": "box", "order": 10, "data_fn": "widget_imports" }
  ],
  "docs": {
    "readme": "README.md",
    "api": "docs/api.md",
    "mcp": "docs/mcp.md",
    "settings": "docs/settings.md"
  }
}
```

### 12.1 Nombre, marca e idioma

- **Identidad técnica:** `key: "finances"`, paquete `packages/finances`, esquema `module_finances`,
  ajustes `finances.*`, panel `/panel/finances`.
- **Marca y superficie pública:** nombre canónico **Finances**, slug **`finances`**
  (`/api/v1/finances`), tools `finances_*`. El `name` del manifest es el nombre de fábrica en
  inglés; el nombre visible por idioma vive en `module_registry.public_names`, el mismo mapa que usan
  OweNo y NotNow. La instalación **debe sembrarlo** con los nueve valores de la tabla (tarea 03) y
  el panel permite cambiarlo; el `name` es el fallback y el placeholder.
- **Nombres visibles (nueve locales):** los de la tabla siguiente.

| en | es | ca | it | fr | de | pt | gl | eu |
|---|---|---|---|---|---|---|---|---|
| Finances | Finanzas | Finances | Finanze | Finances | Finanzen | Finanças | Finanzas | Finantzak |

- **Color:** `branding.color: "graphite"` (slot del DS), con los valores de token **#334155 en claro**
  y **#94A3B8 en oscuro**; nunca hex libre en el manifest. **`graphite` es el noveno slot**, ya
  añadido al DS (`MODULE_COLORS`, enum de `docs/ai/manifest.schema.json`, lista de slots de
  `module-system.md`, token `--module-graphite` en `globals.css` y la spec del design system).
- **Icono:** la **G** (monograma F con dos barras redondeadas y un punto), elegida por el propietario.
  El SVG de origen es `docs/mockups/finances-branding-3/proposal-g-monogram-f-amber.svg` (rama
  `design/finances-branding-3`, ya mergeada); el manifest apunta a la ruta propia del módulo,
  `assets/icon.svg`, que es el SVG copiado **sin cambios** (una sola tinta, `fill="currentColor"`).
  Las tres rondas de propuestas (`finances-branding-1` a `-3`) y la hoja de comparación de color
  (`docs/mockups/finances-colours`, PR #391) quedaron cerradas con la G y el color **graphite**; no se
  reabren. El prototipo clicable de pantallas que cerró el resto de decisiones es local y vive fuera
  del repositorio; sus PNG no están versionados.

Las tres `mcp_tools` son `read`, llevan el prefijo del slug público (`finances_`) y comparten
`finances:read` (D2, §16): ninguna exige un scope de escritura ni toca datos. El manifest declara
**dos scopes** (`finances:read`, `finances:read_write`) y **ningún `admin_screens`**: la
administración vive en el panel (sprint 22) y la app solo usa la pantalla del módulo. `version` es
**1.3.0**, la última migración, para que el manifest no quede por debajo de su propio DDL.
`contract: 1` y los `digest`/`down_digest` son los reales del manifest implementado (el test del
manifest los verifica). `finances.default_currency` es el valor inicial de una cuenta nueva, no una
conversión. Los ajustes del módulo son los genéricos (`default_currency`, `ocr_enabled`, `max_file_mb`
1–4 con 4 por defecto, `max_pages` 60 por defecto y `ai` con la selección conector/modelo/precios/límites y respaldos); no hay `finances.ai_connectors`. Además de los cuatro ajustes genéricos, `finances.ai` es el control propio en la página estándar de ajustes; en staging un Finanzas ya instalado debe reinstalarse para sembrarlo. Cada
`admin_pages` necesita su componente presentacional en `packages/finances/admin/<route>/page.tsx` y un **envoltorio** en `apps/admin` que
inyecta las acciones y se registra en `apps/admin/src/lib/module-pages.ts`
(`MODULE_PAGES["finances/<route>"]`), o la ruta no se sirve. `demo` (`seed_fn`/`clear_fn`) se añade en
la tarea de cierre si el módulo entra en la demo.

## 13. i18n

- **Nueve locales** (`en, es, ca, it, fr, de, pt, gl, eu`), `en` siempre.
- Las etiquetas del catálogo (§5.1) son contenido del módulo: `packages/finances/locales/<locale>.json`
  con el texto inglés como clave. El instalador las copia a `public.translations` con
  `source = 'module:finances'`.
- Los textos de interfaz (revisión, errores, ajustes, pastillas de grupo, aviso «categoría
  variable: no se recordará», interruptores «marcar este concepto como de categoría variable» /
  «este concepto siempre es X, recuérdalo», aviso de lote idéntico, botón «Filtros», chips de
  filtros, pantalla Movimientos, el aviso «El fichero supera los 4 MB. Divídelo por meses o
  expórtalo en CSV.» y la administración de conectores y Uso de IA) van al catálogo general
  `packages/i18n/catalog.en.json` y a sus ocho traducciones; `pnpm i18n:scan` y `pnpm i18n:check`
  son la puerta. Ningún literal inglés en JSX.
- Los mensajes de error nuevos usan `code` + mensaje inglés por defecto (ADR 0007) y traducción en
  los nueve.
- Los importes y fechas se formatean con los helpers de ADR 0008 en el idioma de la petición.

## 14. Pruebas y criterios de aceptación

### 14.1 Pruebas

| Nivel | Qué |
|---|---|
| Dominio (90/80) | Normalización, prioridad de reglas, confianza de la revisión, checksum, deduplicación, redondeo de coste, dominios de los cinco atributos |
| Puertas (85/75) | zod de la extracción y del confirm, autorización por scope, envelope sin fugas |
| RLS | Suite por tabla: una cuenta no ve ni escribe lo de otra; `viewer` no escribe |
| Catálogo | 14 grupos × 69 hojas × 9 locales: la semilla, los `locales/*.json` y el test que cuenta coinciden; `finance.fees` sigue en `finance` y `banca.*` tiene sus cuatro hojas; cada grupo tiene un `color_slot` válido y distinto (14 tokens propios, uno por grupo) e icono, cada hoja un icono de la paleta de 74 trazos SVG compartida con Android/PWA y la API devuelve `group.color_slot`, `group.icon` y `leaf.icon` |
| Conceptos variables | Diccionario `concept_patterns` con **27 filas** sembradas marcadas `category_variable = true` (nueve patrones genéricos y variantes), con `reason`, `updated_by` y `updated_at`; un concepto variable confirmado dos veces con categorías distintas no crea regla y el segundo no hereda el primero; al desmarcarlo, la siguiente confirmación crea la regla; una regla explícita con ancla de importe sigue ganando y aplicándose; la revisión marca `category_variable` con «categoría variable: no se recordará», la confianza nunca pasa de `medium` y la extracción nunca propone `high`; `GET /concepts` lee y `PATCH /concepts/{id}` alterna la marca |
| Miembros | Alta por email sin filtrar existencia, cambio de rol, baja, último owner, cuenta huérfana y asignación por super_admin |
| Parser | Fixtures anonimizados de CSV (`,`/`;`, decimal, BOM, débito/crédito), incluido el formato CaixaBank (`Concepto;Fecha;Importe;Saldo`, `;`, 4 cabeceras, `dd/MM/YYYY`, negativo = gasto), XLSX y PDF con capa de texto |
| IA | JSON grabado válido e inválido; sin llamadas reales en CI; una prueba manual con extracto redactado; clave que no descifra falla cerrada; los cinco proveedores tienen host fijo (sin SSRF): `api.anthropic.com` (Messages API) y `openrouter.ai` (compatible OpenAI) incluidos |
| Coste/tope | Dobles de proveedor: 402 cae al respaldo; la cota superior bloquea antes de llamar; sin bucles |
| Sin persistencia | Antes de confirmar, `imports` y `movements` están vacíos; no se escribe fichero, ni `/tmp`, ni Storage, ni `raw`; solo `ai_usage`; el token caduca y el confirm lo rechaza |
| Confirmación | Una transacción: fila inválida o sin categoría no deja nada; dos filas idénticas del lote crean dos movimientos (ordinal 1 y 2); reimportar el mismo mes crea 0 y omite ambas; una fila nueva idéntica a una existente se omite; doble confirm con la misma clave no duplica |
| Lote idéntico | La revisión marca `identical_in_batch` y el cliente avisa «Dos movimientos idénticos en este extracto, ¿son correctos?»; quitar una antes de confirmar deja un solo movimiento |
| Filtros y Movimientos | Toda lista y el informe aplican rango de fechas, varias categorías, atributos cerrados y sobre con botón «Filtros» y chips quitables; la pantalla Movimientos y la corrección `PATCH /movements/{id}` funcionan en panel, app y PWA donde la API lo permite; el límite de 4 MB se valida antes de subir con el aviso exacto |
| E2E | Extraer → revisar en cliente → confirmar → informe; recargar la revisión la pierde y volver a extraer funciona |
| Migraciones | `up` y `down`, instalación/desinstalación y digests; Core 0051, 0052 (check de proveedor) y 0053 (separación conector/modelo y `ai_usage.model`) y módulo 1.0.0–1.9.0 (1.7.0 añade icono/color del catálogo, 1.8.0 la paleta de 14 colores únicos por grupo y 1.9.0 los presupuestos mensuales por grupo y `widget_summary.budgets`, con up/down) |
| Presupuestos | Tabla y RLS por membresía; `GET/PUT/DELETE /budgets` (permisos, validación `invalid_group`/`invalid_amount`, upsert concurrente, borrado idempotente); mes por defecto en el huso de la instancia; gasto con el neteo del informe; umbrales exactos 80/100 %; `budget_alerts` al cruzar umbral y silencio si ya estaba por encima, con devolución o sin presupuesto; reset conserva los presupuestos; pruebas de componente panel/PWA y Compose/DTO/ViewModel Android |

### 14.2 Criterios de aceptación del sprint

1. Reimportar el mismo mes crea **0 movimientos** y responde con los `row_id` omitidos; un lote con
   dos filas idénticas crea **dos** movimientos (ordinal 1 y 2) y la revisión avisa de que son
   idénticas.
2. Antes de confirmar no hay `imports`, ni `movements`, ni fichero, ni extracción cruda; solo
   `ai_usage`; el test lo comprueba en base y en Storage.
3. Un checksum `false` o `null` no se confirma sin acuse (`mismatch` / `unverifiable`).
4. Confirmar un comercio nuevo crea una regla y la siguiente extracción no llama a la IA; una
   categoría variable no crea regla de concepto salvo que se desmarque o se pida explícitamente
   «siempre es X, recuérdalo» (§7.6).
5. Un conector sin saldo cae al siguiente y queda marcado con fecha; el gasto del mes respeta el tope.
6. El informe por sobre cuadra con los movimientos, excluye `internal.*`, `trabajo.*` y `banca.*`
   del total de consumo y muestra el trabajo y la banca en sus bloques (banca junto a trabajo y por
   encima de `internal`); agrupado por `beneficiary` responde «cuánto fue a los hijos».
7. La clave del conector no aparece en ninguna respuesta, log ni volcado.
8. Panel, app y PWA extraen y revisan en memoria y confirman; las tres cadenas existen en los nueve
   idiomas; cerrar la revisión la pierde y el aviso lo dice.
9. `pnpm lint`, `pnpm tsc`, `pnpm test`, build del admin, `:app:testDebugUnitTest`, `i18n:check`,
   `check:openapi` y `check:ai-docs` en verde, y `scripts/verify-local.sh` ejecutado.
10. Auditoría de seguridad (OWASP) sin hallazgos altos abiertos.
11. El manifest declara **dos scopes** (`finances:read`, `finances:read_write`) y **tres tools MCP
    `read`** — `finances_list_accounts`, `finances_list_movements`, `finances_report` — con
    `finances:read`; ninguna tool exige un scope de escritura, la API vive en `/api/v1/finances` y el
    snapshot del catálogo pasa.
12. El catálogo siembra **14 grupos y 69 hojas**; el informe personal excluye `trabajo.*` y
    `banca.*` del total de consumo (banca en su bloque, por encima de `internal`) y se puede agrupar
    por `beneficiary`; `finance.fees` sigue en `finance`; el grupo `otros` (`varios`, `donaciones` y `transferencias`)
    no se confunde con «sin clasificar».
13. Un miembro puede entrar por email, cambiar de rol y salir; nunca se queda una cuenta sin owner
    efectivo por la API, y una huérfana se ve y se reasigna.
14. Un token de revisión caducado o de otro usuario se rechaza con `review_expired`/`forbidden` y no
    escribe nada; el cliente ofrece volver a extraer.
15. Un concepto variable (Bizum, transferencia, liquidación, domiciliación…) no crea regla de
    concepto al confirmar: dos Bizum con categorías distintas no se heredan; la revisión muestra
    «categoría variable: no se recordará» e incluye el interruptor para marcar el concepto como
    variable o decir «este concepto siempre es X, recuérdalo»; al quitar la marca desde la
    revisión, el panel (`PATCH /concepts/{id}`) o la API, la siguiente confirmación crea la regla;
    su confianza nunca supera `medium` y la extracción nunca propone `high`; una regla explícita
    con ancla de importe o contraparte sigue ganando y aplicándose (§7.6). El diccionario
    `concept_patterns` tiene **27 filas** sembradas marcadas variables y `GET /concepts` lo lista.
16. Los conectores de IA se administran en Administración → Ajustes → IA como Core de instancia con
    los cinco proveedores (`openai`, `gemini`, `opencode_console`, `anthropic`, `openrouter`), host
    fijo y sin `base_url`, sin modelo en el conector (Probar usa el modelo de prueba por defecto del
    proveedor desde código) y con endpoint de modelos por conector (fallback curado); Finanzas elige
    conector y modelo en `finances.ai` dentro de la página estándar de ajustes del módulo (select de
    modelo cargado del proveedor, precios/límites auto-rellenados, override avanzado, respaldos
    ordenados, enlace a Ajustes → IA) y la extracción pasa la selección por llamada al gateway;
    **Uso de IA** está en Platform y muestra el libro global con filtro de módulo, modelo, 13 meses
    y nunca contenido. Los demás ajustes del módulo son los genéricos (`finances.ai_connectors` no
    existe) y `max_file_mb` va de 1 a 4 con 4 por defecto; el cliente rechaza antes de subir el
    mensaje «El fichero supera los 4 MB. Divídelo por meses o expórtalo en CSV.».
17. Todas las listas y el informe filtran por rango de fechas, varias categorías agrupadas con
    seleccionar todo, atributos cerrados y sobre mediante un botón «Filtros» con modal u hoja
    inferior y chips quitables; existe la pantalla Movimientos en panel (`/panel/finances/movements`),
    app y PWA con detalle y corrección donde la API lo permite.
18. Los presupuestos mensuales por grupo personal (migración 1.9.0) funcionan en panel, PWA y
    Android: `GET/PUT/DELETE /budgets` con permisos y validación (`invalid_group` para `banca`,
    `internal`, `income`, `trabajo`), progreso con el mismo neteo que el informe, aviso exacto al
    80 % y superado al 100 %, alta/edición/borrado para owner/member y solo lectura para viewer;
    confirmar una importación que cruza un umbral devuelve `budget_alerts` (y ninguna si el grupo ya
    estaba por encima o no hay presupuesto); la tarjeta de inicio muestra el progreso compacto; el
    reset de datos importados conserva los presupuestos; cadenas en los nueve idiomas y tests de
    dominio, rutas, panel/PWA y Android en verde.

## 15. Desglose de tareas

Cada tarea es pequeña, ordenada y con su aceptación. La columna «Superficies» dice qué toca de
panel / app / PWA; `—` es «no cambia», nunca silencio.

| # | Tarea | Depende de | Superficies (panel / app / PWA) | Aceptación |
|---|---|---|---|---|
| 01 | Core: `ai_connectors` + `ai_usage` (0051), 0052 que amplía el check de proveedor a `anthropic` y `openrouter`, 0053 que separa conector y modelo (quita modelo/precios/máximos de `ai_connectors` y añade `ai_usage.model`), RLS cerrada y revoke, cifrado, `key_status`, API de administración (§11.3) incluido `GET .../models` con hosts fijos y fallback curado, auditoría en `admin_actions`, página Ajustes → IA con rejilla de proveedores (sin modelo en conector; Probar con modelo de prueba por defecto desde código) y Uso de IA en Platform, y runbook de rotación | — | Panel: Ajustes → IA y Uso de IA (Platform) · App/PWA: — | Rejilla de cinco proveedores con logos, clave visible con mostrar/ocultar y solo `last4` guardado/mostrado como `····last4`, sin campos de modelo/precios/máximos en el conector, opciones avanzadas plegables (tope y moneda), Probar/Editar/Archivar con Probar usando el modelo de prueba del proveedor y resultado sin modelo; modelos endpoint por conector con normalización, precios micros/Mtok, sin fuga de clave y fallback curado; Uso de IA global con filtro de módulo, modelo, outcomes y coste € 13 meses sin contenido; `revoke all` + RLS sin política; cada escritura deja `admin_actions`; sin `base_url` ni proveedor genérico; rotación en `docs/infrastructure.md` |
| 02 | Core: gateway de IA con selección por llamada (conector + modelo + precios + presupuestos), hosts fijos de los cinco proveedores, fallback, 401/402/429, clave que no descifra y tope con cota superior | 01 | — | Con dos conectores falsos, 402 cae al segundo y se registra; clave nula = `ai_key_unavailable`; la misma credencial sirve modelos/precios distintos por llamada y el cuerpo, la reserva (`estimated_micros`) y el coste real usan la selección de la llamada; `ai_usage` guarda conector + modelo + tokens + coste; el tope se comprueba con `estimated_micros` y no se rebasa; `api.anthropic.com` (Messages API) y `openrouter.ai` (compatible OpenAI) son hosts fijos |
| 03 | Manifest (1.3.0, dos scopes, sin `admin_screens`), paquete, migración 1.0.0 (`category_groups`, `categories`, miembros, `member_events`, cuentas, cuentas bancarias, sobres), API de miembros, RLS habilitada, `MODULE_PAGES`, locales, icono y slot `graphite` | 01 | Panel: resumen · App: pantalla del módulo · PWA: `/app/finances` | Instalar/activar/desinstalar limpio; RLS en todas las tablas y aislamiento entre cuentas; 14 grupos/69 hojas × 9 idiomas; `banca` con sus cuatro hojas y `finance.fees` intacto; `public_names` sembrado en los nueve; `assets/icon.svg` es la G copiada sin cambios (una tinta, `currentColor`) y el test del manifest comprueba que existe y que `branding.color` es `graphite`; `graphite` existe como noveno slot en `MODULE_COLORS`, el esquema, `module-system.md`, `--module-graphite` y el DS; ajustes genéricos sin `ai_connectors` y `max_file_mb` 1–4 con 4 por defecto; alta por email sin filtrar existencia y último owner protegido |
| 04 | Motor de reglas: normalización versionada, prioridad, excepciones por cuenta e importe, conceptos variables desde el diccionario sin regla de concepto y migración 1.1.0 | 03 | — | Tabla de prioridad en verde; dos Bizum confirmados con categorías distintas no crean regla y el segundo no hereda el primero; al desmarcar el concepto, la siguiente confirmación crea la regla; una regla explícita con ancla de importe o contraparte sí se aplica; la extracción propone por regla y la confirmación crea/actualiza reglas salvo en conceptos variables |
| 05 | Extracción CSV/XLSX: parser determinista (incluido el CSV de CaixaBank `Concepto;Fecha;Importe;Saldo`, `;`, 4 cabeceras, `dd/MM/YYYY`, negativo = gasto), checksum, confianza, `identical_in_batch`, revisión y token firmado (sin escribir nada) | 04 | Las tres: importar | Fixture CaixaBank y demás fixtures extraen y revisan; dos filas idénticas llegan marcadas; un concepto variable lleva `category_variable`, nunca sale `high` y su confianza no pasa de `medium`; antes de confirmar la base sigue vacía (salvo `ai_usage`); token con `exp` |
| 06 | Extracción PDF: capa de texto, OCR, IA, esquema zod y dependencias con licencia (sin retener la respuesta) | 02, 05 | Las tres: importar | Fixture PDF extrae; categoría desconocida queda sin categoría; un concepto variable nunca sale `high`; la respuesta cruda no se guarda; dependencia justificada |
| 07 | Confirmar: validación, deduplicación contra existentes con ordinal de lote, transacción única, migración 1.2.0 (`imports`, `movements`, decisiones), upsert de la marca `category_variable` e idempotencia | 06 | Las tres: revisión y confirmar | Dos filas idénticas crean dos movimientos; reimportar el mismo mes crea 0 y lista los omitidos; fila inválida no deja nada; doble confirm con la misma clave no duplica; reglas creadas salvo concepto variable; `category_variable: false` quita la marca y crea la regla con actor y fecha |
| 08 | Revisión en cliente (panel) y corrección posterior: editar/eliminar filas, aviso de idénticas, aviso de categoría variable e interruptor variable / «siempre es X, recuérdalo», pastillas de grupo (con la de «no es gasto» en `banca.*`), `learn_rule`, acuse de checksum, `PATCH /movements` | 07 | Panel | 20 filas se confirman en una acción; el aviso de idénticas permite quitar una; la fila variable muestra «categoría variable: no se recordará» y sus dos toggles; sin acuse no se confirma un checksum no verificado; recargar la revisión la pierde |
| 09 | Panel: cuentas, miembros, importaciones, pantalla **Movimientos** (`/panel/finances/movements`) con filtros, detalle y corrección, reglas (con la sección de conceptos variables), ajustes estándar del módulo con el control propio de `finances.ai` (conector → modelo cargado del proveedor, precios/límites auto-rellenados, override avanzado, respaldos ordenados, enlace a Ajustes → IA) y widget; migración 1.3.0 (`concept_patterns`, semilla de 27 patrones) y API `GET /concepts` + `PATCH /concepts/{id}` | 08 | Panel | Cada ruta abre con sesión, incluida `/panel/finances/movements` en `admin_pages`; altas/roles/bajas; ajustes con `max_file_mb` 1–4 y aviso de 4 MB antes de subir; `finances.ai` se edita en la misma página estándar con select de modelo por conector, fallback curado si el proveedor falla, auto-relleno de precios/límites, bloqueo si falta precio y guardado/recarga; botón «Filtros» con modal y chips quitables en listas; corrección `PATCH /movements/{id}`; las importaciones listan periodo/creados/omitidos/checksum; la sección lista los conceptos variables con motivo/autor/fecha y permite quitar la marca; `PATCH /concepts/{id}` registra `updated_by`/`updated_at` y la siguiente importación respeta la marca |
| 10 | Informe por sobre, categoría, beneficiario y año, bloque de trabajo, bloque de banca y CSV, con filtros comunes | 09 | Panel; app y PWA consumo | Cuadra con los movimientos; excluye internos, trabajo y banca del total de consumo; muestra trabajo y banca en sus bloques (banca junto a trabajo y encima de internos); filtros por rango, varias categorías agrupadas con seleccionar todo, atributos cerrados y sobre con botón «Filtros» y chips quitables; CSV con las mismas cifras y filtros |
| 11 | API `/api/v1/finances` (dos scopes, extracción, confirmación, miembros, categorías localizadas, conceptos variables, idempotencia), OpenAPI y filtros comunes del informe | 10 | App y PWA lo consumen | `check:openapi` verde; `POST /imports` exige `Idempotency-Key`; el catálogo llega traducido; `GET /concepts` y `PATCH /concepts/{id}` documentados; `POST /extract` rechaza por encima de `finances.max_file_mb` (1–4, defecto 4 MB) y el cuerpo de 4,5 MB de Vercel responde 413 |
| 12 | App Android: módulo, miembros (owner), extracción, revisión en ViewModel, pantalla **Movimientos** con filtros, detalle y corrección, informe y widget | 11 | App | APK con changelog; extraer un PDF deja la revisión en memoria; el owner echa y cambia roles; Movimientos y el informe usan botón «Filtros» con hoja inferior y chips quitables; la corrección funciona donde la API la permite (`PATCH /movements/{id}`); recargar la revisión la pierde |
| 13 | PWA: extracción, revisión en memoria, pantalla **Movimientos** con filtros, detalle y corrección, informe y miembros (owner) | 11 | PWA | Mismo flujo que la app sin widgets ni FCM; botón «Filtros» con hoja inferior y chips quitables; corrección donde la API la permite; categorías en el idioma de la petición |
| 14 | MCP de solo lectura: `finances_list_accounts`, `finances_list_movements` y `finances_report` + `docs/mcp.md` + catálogo | 11 | — (MCP) | Las tres empiezan por `finances_`, responden con `finances:read`, ninguna es `write` y el snapshot pasa |
| 15 | Landing, docs del paquete, demo y auditoría de seguridad | todas | Panel: docs del módulo · App/PWA: — · landing pública | La landing solo afirma lo entregado; auditoría sin altos abiertos; `verify-local.sh` |

## 16. Decisiones abiertas para el propietario

**D1, D2 y D13 ya están resueltas por el propietario** (2026-12-14) y no se vuelven a abrir:
nombre público **Finances**, `key` **`finances`**, slug **`finances`** (D1); MCP solo lectura, tres
tools `finances_*`, `audience: user`, `kind: read`, scope `finances:read` y sin escritura en v1
(§11.2, D2); y el extracto **nunca** se guarda, ni temporal ni opcionalmente (§4.8, D13). Las dos
decisiones de producto de la misma fecha sobre **`banca`** (no es consumo) y **conceptos variables
que no aprenden solos** (tabla `concept_patterns`, `category_variable`, toggles de revisión/panel y
API) quedan fijadas en §3.11-§3.12, §5.1, §5.4 y §7.6. Las decisiones del prototipo clicable
(2026-12-15) sobre conectores de IA como administración del Core con Uso de IA en Platform,
ajustes genéricos y límite de 4 MB, filtros comunes y pantalla Movimientos, y formato CSV real de
CaixaBank quedan fijadas en §3.1, §3.7, §3.13, §3.14, §6.6 y §10. Ninguna decisión abierta bloquea
la aprobación del diseño.

| # | Decisión | Recomendación |
|---|---|---|
| **D3** | OCR de PDF escaneados | Sin OCR local en v1: si no hay capa de texto y el conector no lee PDF, `pdf_requires_vision` con un mensaje claro. Añadir OCR cuando aparezca un extracto escaneado real |
| **D4** | Quién puede importar en una cuenta | Cualquier `owner` o `member`; `viewer` solo lee. El movimiento confirmado es de la cuenta, no de quien lo sube |
| **D5** | Sobres anidados | Planos en v1; el catálogo ya da los dos niveles. Anidar sobres duplica la clasificación |
| **D6** | Categorías de ingreso | Sí, el bloque `income.*` entra desde el primer día; el informe separa gasto e ingreso |
| **D7** | Cómo se muestran los traspasos | Excluidos del gasto por defecto (`internal.*`), con una línea «traspasos» aparte para no falsear el total |
| **D8** | Retenciones | **No hay retención de extracto**: ni fichero, ni copia, ni respuesta cruda. Solo `ai_usage` se conserva 13 meses (conector, tokens, coste) y `imports`/`movements` lo confirmado. Fijas en v1 |
| **D9** | Proveedores de v1 y separación conector/modelo | OpenAI, Gemini, OpenCode Console, Claude/Anthropic y OpenRouter, cada uno con host fijo en código (`anthropic` en `api.anthropic.com` con Messages API; `openrouter` en `openrouter.ai` compatible con OpenAI) y sin `base_url`; OpenCode Console recomendado por retención cero. Un proveedor nuevo (incluido un compatible genérico) es un adaptador **y** una allowlist de hosts con guard SSRF, no una migración. Decisión del propietario (2026-12-15): el conector es proveedor + cuenta/credencial + ciclo de vida; el modelo, precios y presupuestos se eligen por módulo (`finances.ai`) y el endpoint de modelos del proveedor usa el mismo host fijo con fallback curado en código |
| **D10** | Moneda del tope | La moneda de facturación del conector, sin conversión en v1; el panel avisa si dos conectores facturan en monedas distintas |
| **D11** | Perfil de columnas por banco | Guardado por cuenta bancaria (`import_profile`), confirmado una vez; editable sin reinterpretar el pasado |
| **D12** | PDF con contraseña | Rechazo en v1 con `pdf_encrypted` y la instrucción de exportarlo sin contraseña |
| **D14** | Alcance del demo | Sembrar dos importaciones ficticias con sus movimientos en la demo de la instancia, como OweNo, en la tarea de cierre; sin ficheros |
