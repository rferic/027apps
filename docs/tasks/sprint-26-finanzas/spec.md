# Spec — Sprint 26: módulo de finanzas (extractos, reglas y sobres)

**Fecha:** 2026-12-14
**Estado:** Borrador para aprobación del propietario. Nada de este documento está implementado.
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
movimiento propuesto con una confianza calculada, lo confirme en una bandeja y, a partir de ahí, el
módulo clasifique solo. Y que pueda responder, entre dos fechas, cuánto se ha gastado por sobre y
cuánto cuesta cada sobre al año.

**Dentro de v1**

- Cuentas compartidas con miembros y roles; cuentas bancarias dentro de cada cuenta.
- Subida de extractos PDF, CSV y XLSX; parser determinista para lo tabular, IA para el PDF.
- Extracción de movimientos como **propuestas** con confianza calculada; nada cuenta sin confirmar.
- Checksum del extracto (saldo inicial/cierre y totales contra la suma extraída), con marca de
  incompleto y acuse explícito para confirmarlo.
- Deduplicación por hash de fichero y por clave de movimiento; reimportar un mes no cambia nada.
- Catálogo cerrado de categorías de dos niveles, atributos cerrados y sobres libres para informes.
- Motor de reglas: la confirmación crea regla, la excepción por movimiento gana, el cambio de
  categoría no reescribe el pasado.
- Conectores de IA en Ajustes, con clave cifrada, estado, prueba, tope mensual y respaldos.
- Bandeja de revisión, panel de cuentas y extractos, informe por sobre y año con exportación.
- Tres tools MCP de **solo lectura**: cuentas, movimientos filtrados e informe por categoría/sobre.
- Panel, app Android y PWA; nueve idiomas.

**Fuera de v1**

- Conexión bancaria directa (PSD2/open banking). Se importan ficheros, no se sincroniza.
- Escritura por MCP: un movimiento nace de una importación, no de un asistente (§11.2).
- Presupuestos y alertas de gasto; multi-divisa real (una moneda por cuenta) y conversión.
- Facturas o recibos: solo extractos.
- Edición masiva del pasado por cambio de regla (v2 si se pide).
- Traducción automática de conceptos; el concepto se normaliza, no se traduce.
- Envío de extractos a proveedores de retención desconocida.

## 3. Decisiones del propietario (cerradas, no se reabren)

Estas diez decisiones están acordadas con el propietario. El documento las desarrolla; ninguna
tarea puede contradecirlas sin una decisión nueva escrita.

1. **CSV/XLSX primero, PDF como respaldo.** Parser determinista cuando el fichero es tabular; IA
   cuando es PDF. OCR solo para PDF escaneados, detectando la capa de texto.
2. **La IA extrae, no decide.** Todo movimiento entra como propuesta con confianza calculada; nada
   cuenta hasta revisarlo. Clasifica la regla; la IA solo cuando no hay regla.
3. **Checksum del extracto.** Saldo inicial/cierre y totales declarados se comparan con la suma de
   lo extraído; una diferencia marca el importe incompleto y se ve.
4. **Deduplicación** por cuenta bancaria + fecha + importe + concepto normalizado, más el hash del
   fichero: reimportar un mes no cambia nada.
5. **Dos dimensiones más sobres.** Una categoría por movimiento de un catálogo cerrado de dos
   niveles (clave + etiqueta i18n), atributos de dominio cerrado (naturaleza, recurrencia,
   fijo/variable, beneficiario y reembolsable) y sobres libres para informes. Etiquetas libres
   rechazadas a propósito. El catálogo cerrado tiene **56 hojas en 14 grupos** (§5.1).
6. **Confianza calculada, no declarada por el modelo.** Alta (regla + checksum bien), media
   (comercio nuevo, fila consistente), baja (parseo ambiguo, descuadre, concepto opaco). El número
   del modelo se guarda aparte como «estimación del modelo».
7. **Conectores de IA en Ajustes → IA**: lista con proveedor, modelo, clave cifrada, estado y última
   prueba; varios activos a la vez; botón Probar; tope de gasto mensual por conector. La
   configuración del módulo elige un primario y una lista ordenada de respaldos.
8. **Borrar un conector lo archiva**: nunca se borra de verdad uno en uso; el módulo avisa y cae al
   siguiente; cada importación registra conector y modelo.
9. **Sin saldo**: detectar 401/402/429 de cuota, marcar el conector «sin saldo» con fecha, caer al
   siguiente, sin bucles de reintento, y comprobar el tope en la app antes de llamar.
10. **Privacidad**: el extracto es el dato más sensible. Claves con el cifrado de ajustes existente;
    el PDF no se guarda salvo que el usuario lo pida (por defecto no) y la extracción cruda caduca.
    Se prefieren proveedores de retención cero.

## 4. Modelo de datos

### 4.1 Esquema, nombres y migraciones

- **Clave de trabajo del módulo: `finance`.** El paquete es `packages/finance`, el esquema
  `module_finance` y los ajustes `finance.*`. La `key` se fija en la primera migración y **no se
  renombra sin migración**; el nombre público es solo marca (D1 de §16). El slug público de la API
  se decide con el nombre (`/api/v1/ledger` con la recomendación, nunca `/api/v1/finance` como alias
  nuevo: no hay legado que preservar).
- **El Core estrena dos tablas en `public`** porque el conector de IA es infraestructura de
  instancia, no de un módulo: cualquier módulo futuro podrá usarlo. Migración
  **`0051_ai_connectors.sql`** (0050 es la última aplicada; el 26 toma la 0051 y no reutiliza
  números). Su `down` gemelo vive en `supabase/migrations/down/0051_ai_connectors.sql`.
- **El módulo versiona su DDL en semver** dentro de su manifest y su paquete:
  `1.0.0` (cuentas, miembros, cuentas bancarias, catálogo, sobres), `1.1.0` (extractos,
  movimientos, deduplicación), `1.2.0` (reglas, decisiones, jobs de retención). Los ficheros son
  `packages/finance/sql/001-init.sql` … con su `NNN-*.down.sql`, con `digest` y `down_digest`.
  `movements.matched_rule_id` llega en `1.2.0` con un `alter table` porque `rules` no existe en
  `1.1.0`; se documenta con `movements` por claridad, no porque se cree allí.
- **Las tablas del módulo no llevan prefijo de módulo**: viven en su propio esquema y se resuelven
  sin cualificar en sus migraciones, como hace OweNo con las suyas. Lo que sí queda prohibido es
  tocar `public` desde el DDL del módulo (el instalador lo rechaza).
- `statements.ai_connector_id` es un **uuid sin FK**: una FK no puede cruzar de `module_finance` a
  `public`, y el instalador prohíbe la referencia. El módulo guarda el id y el modelo como texto;
  el nombre del conector se resuelve al pintar.

### 4.2 Tablas del módulo (`module_finance`)

**`accounts`** — la cuenta compartida («Familia», «Casa»).

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk, `gen_random_uuid()` |
| `name` | text | not null, `length(btrim(name)) between 1 and 80` |
| `base_currency` | char(3) | not null, `~ '^[A-Z]{3}$'` (ADR 0008) |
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
| `state` | text | not null default `'active'`, `check in ('invited','active','left','removed')` |
| `invited_by` | uuid | `references public.profiles on delete set null` |
| `joined_at`, `left_at` | timestamptz | null |
| `created_at`, `updated_at` | timestamptz | not null |

`unique (account_id, user_id)`. Una cuenta tiene **al menos un `owner`** (invariante del caso de uso).

**`bank_accounts`** — la cuenta del banco dentro de la cuenta compartida.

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

**`categories`** — catálogo cerrado sembrado por migración (no editable).

| Columna | Tipo | Reglas |
|---|---|---|
| `key` | text | pk, `~ '^[a-z_]+\.[a-z_]+$'` (`vehicle.fuel`) |
| `group_key` | text | not null, primera mitad de `key`, `~ '^[a-z_]+$'` |
| `label` | text | not null; **texto inglés**, clave del i18n del módulo |
| `direction` | text | not null, `check in ('expense','income','internal')` |
| `sort_order` | int | not null |
| `is_system` | bool | not null default false (grupo `internal`) |

Sin `account_id`: el catálogo es global y cerrado. No hay política de escritura para
`authenticated`; solo el instalador (service) lo siembra.

**`envelopes`** — agrupación libre para informes («Coche», «Casa», «Cole»).

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk |
| `account_id` | uuid | not null, `references accounts on delete cascade` |
| `name` | text | not null, 1..60 |
| `color_slot` | text | not null default `'teal'`, uno de los 8 del DS |
| `archived_at` | timestamptz | null |
| `created_by` | uuid | `references public.profiles on delete set null` |
| `created_at`, `updated_at` | timestamptz | not null |

`unique (account_id, name)`. Plano en v1 (D5): el catálogo ya aporta los dos niveles.

**`statements`** — el extracto subido y su estado.

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk |
| `account_id` | uuid | not null, `references accounts on delete cascade` |
| `bank_account_id` | uuid | not null, `references bank_accounts on delete cascade` |
| `uploaded_by` | uuid | `references public.profiles on delete set null` |
| `state` | text | not null default `'uploaded'`, `check in ('uploaded','parsed','checked','review','confirmed','discarded','failed')` |
| `parser` | text | null, `check in ('csv','xlsx','pdf_text','pdf_ocr')` |
| `file_name` | text | not null, 1..200 |
| `file_mime` | text | not null |
| `file_bytes` | int | not null, `> 0` |
| `file_sha256` | char(64) | not null, `~ '^[0-9a-f]{64}$'` |
| `period_start`, `period_end` | date | null hasta `parsed`; `period_end >= period_start` |
| `currency` | char(3) | not null |
| `opening_balance_minor`, `closing_balance_minor` | bigint | null |
| `total_in_minor`, `total_out_minor` | bigint | null (declarados por el banco) |
| `checksum` | jsonb | null; forma en §6.4 |
| `checksum_ok` | boolean | null = no verificable |
| `checksum_acknowledged_at` | timestamptz | null |
| `checksum_acknowledged_by` | uuid | `references public.profiles on delete set null` |
| `ai_connector_id` | uuid | null, sin FK (§4.1) |
| `ai_model` | text | null |
| `ai_prompt_version` | text | null (`finance.extract.v1`) |
| `ai_cost_micros` | bigint | null |
| `raw_extraction` | jsonb | null; caduca (§9) |
| `raw_purged_at` | timestamptz | null |
| `stored_path` | text | null; solo si el usuario pidió guardar el PDF |
| `stored_purged_at` | timestamptz | null |
| `attempt` | int | not null default 0, `between 0 and 3` |
| `failure_code` | text | null, dominio de §6.5 |
| `failure_detail` | text | null, 1..200, **sin contenido del extracto** |
| `created_at`, `updated_at` | timestamptz | not null |
| `confirmed_at`, `discarded_at` | timestamptz | null |

Índice único parcial `(bank_account_id, file_sha256) where state <> 'discarded'`: el mismo fichero
no entra dos veces, pero descartarlo permite volver a subirlo.
`check (state <> 'confirmed' or (checksum_ok is true or checksum_acknowledged_at is not null))`.

**`movements`** — el movimiento extraído, propuesto o confirmado.

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk |
| `statement_id` | uuid | not null, `references statements on delete cascade` |
| `account_id` | uuid | not null, `references accounts on delete cascade` (denormalizado para RLS e índices) |
| `bank_account_id` | uuid | not null, `references bank_accounts on delete cascade` |
| `occurred_on` | date | not null |
| `amount_minor` | bigint | not null, `<> 0`; negativo = salida, positivo = entrada |
| `currency` | char(3) | not null |
| `concept` | text | not null, 1..300 (tal cual lo trae el banco) |
| `normalized_concept` | text | not null, 1..160 |
| `normalization_version` | int | not null |
| `category_key` | text | null si no hay propuesta (CSV sin regla); obligatoria al confirmar; `references categories(key)` |
| `nature` | text | null, `check in ('one_off','subscription','refund','fee','transfer')` |
| `recurring` | text | null, `check in ('yes','no')` |
| `cost_type` | text | null, `check in ('fixed','variable')` |
| `beneficiary` | text | null, `check in ('me','partner','children','household','others')` |
| `reimbursable` | text | null, `check in ('yes','no','pending')` |
| `envelope_id` | uuid | null, `references envelopes on delete set null` |
| `confidence` | text | not null, `check in ('high','medium','low')` |
| `confidence_reasons` | text[] | not null default `'{}'` |
| `model_estimate` | numeric(4,3) | null, `between 0 and 1`; **solo se muestra** |
| `state` | text | not null default `'proposed'`, `check in ('proposed','confirmed','discarded')` |
| `matched_rule_id` | uuid | null, `references rules on delete set null`; se añade en `1.2.0` (§4.1) |
| `balance_after_minor` | bigint | null; continuidad de filas si el banco la trae |
| `source_row` | int | null; posición en el fichero |
| `dedupe_key` | char(64) | not null |
| `occurrence` | int | not null default 1, `>= 1` |
| `confirmed_by` | uuid | `references public.profiles on delete set null` |
| `confirmed_at` | timestamptz | null |
| `created_at`, `updated_at` | timestamptz | not null |

`unique (bank_account_id, dedupe_key, occurrence)`.
`check (state <> 'confirmed' or (category_key is not null and nature is not null and recurring is not null and cost_type is not null and beneficiary is not null and reimbursable is not null))`.
`check (category_key is distinct from 'internal.transfer' or nature = 'transfer')`.
`check (reimbursable not in ('yes','pending') or category_key like 'trabajo.%')`.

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
| `created_from_movement_id` | uuid | null, `references movements on delete set null` |
| `created_by` | uuid | `references public.profiles on delete set null` |
| `created_at`, `updated_at` | timestamptz | not null |

`unique nulls not distinct (account_id, bank_account_id, pattern, match, amount_minor)`: confirmar
dos veces el mismo comercio actualiza una regla, no crea dos.

**`movement_decisions`** — la auditoría de cada decisión de la bandeja.

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk |
| `movement_id` | uuid | not null, `references movements on delete cascade` |
| `account_id` | uuid | not null, `references accounts on delete cascade` |
| `actor_id` | uuid | `references public.profiles on delete set null` |
| `action` | text | not null, `check in ('confirm','confirm_only','override','discard','reopen')` |
| `applied_rule_id` | uuid | null, `references rules on delete set null` |
| `created_rule_id` | uuid | null, `references rules on delete set null` |
| `overrode_rule_id` | uuid | null, `references rules on delete set null` |
| `before` | jsonb | null; `{category_key, nature, recurring, cost_type, beneficiary, reimbursable, envelope_id}` |
| `after` | jsonb | null; misma forma |
| `created_at` | timestamptz | not null default `now()` |

Solo datos de clasificación: ni el concepto ni el importe se copian aquí (ya están en `movements`).

### 4.3 Invariantes

1. Un movimiento confirmado tiene categoría y los cinco atributos; uno propuesto puede tenerlos a
   medias y muestra la propuesta.
2. Un movimiento pertenece a la cuenta y a la cuenta bancaria de su extracto; el caso de uso lo
   comprueba y el modelo lo denormaliza para que RLS no necesite un join.
3. `internal.*` nunca suma en gasto ni en ingreso; el informe lo muestra aparte. `trabajo.*`
   tampoco entra en el informe personal: se muestra en su bloque de trabajo (§6.7).
4. **Sin categoría no es una categoría**: un movimiento esperando en la bandeja está `proposed` con
   `category_key = null` y el panel lo llama «sin clasificar»; `otros.varios` es una categoría
   elegida a propósito y nunca significa «pendiente».
5. La suma de los movimientos confirmados de un extracto confirmado solo puede diferir del checksum
   si hay acuse explícito (`checksum_acknowledged_at`).
6. Una cuenta no se queda sin `owner` activo; quitar al último se rechaza.
7. La `key` de categoría de un movimiento o regla pertenece al catálogo sembrado; borrar una
   categoría no es una operación (no existe la ruta).
8. Un extracto `confirmed` es inmutable salvo corrección de un movimiento, que deja decisión.

### 4.4 Índices

| Índice | Para |
|---|---|
| `movements (account_id, occurred_on desc)` | informe y bandeja por fecha |
| `movements (account_id, state) where state = 'proposed'` | bandeja de revisión |
| `movements (statement_id)` | detalle del extracto |
| `movements (envelope_id, occurred_on)` | coste por sobre |
| `movements (category_key, occurred_on)` | informe por categoría |
| `movements (account_id, beneficiary, occurred_on)` | «¿cuánto fue a los hijos?» |
| `movements (account_id, reimbursable) where reimbursable in ('yes','pending')` | anticipos de trabajo pendientes |
| `statements (account_id, created_at desc)` | listado |
| `statements (state) where state in ('uploaded','parsed','checked','review')` | lo que está en curso |
| `rules (account_id, bank_account_id, match)` | resolución de reglas |
| `movement_decisions (movement_id, created_at desc)` | historial de una decisión |
| `members (user_id) where state = 'active'` | «mis cuentas» |

### 4.5 RLS y privilegios

El módulo sigue el patrón de OweNo: RLS por pertenencia con una **vista del esquema** que ya filtra
por el llamante (una política no puede consultar la tabla que protege sin recursión).

```sql
create view finance_my_membership as
  select m.account_id, m.role
    from module_finance.members m
   where m.user_id = public.core_current_user_id()
     and m.state = 'active';
```

| Tabla | `select` para `authenticated` | Escritura |
|---|---|---|
| `accounts` | `id in (select account_id from finance_my_membership)` | Solo `service_role`; el caso de uso exige `owner` para archivar |
| `members` | misma pertenencia | Solo `service_role`; el caso de uso exige `owner` |
| `bank_accounts`, `envelopes` | misma pertenencia | Solo `service_role`; `owner` o `member` |
| `statements` | misma pertenencia | Solo `service_role`; `owner` o `member` |
| `movements` | misma pertenencia | Solo `service_role`; `owner` o `member` |
| `rules` | misma pertenencia | Solo `service_role`; `owner` o `member` |
| `movement_decisions` | misma pertenencia | Solo `service_role` (lo escribe el caso de uso) |
| `categories` | `using (true)` | Nadie: solo instalador |

- El **camino de los clientes es la API** (ADR 0004): el panel y la PWA llaman casos de uso en
  servidor y la app llama `/api/v1`. El pool de servicio escribe tras comprobar módulo activo,
  concesión, scope y pertenencia. RLS es la segunda cerradura y la suite de aislamiento la prueba.
- Un `viewer` lee todo y no escribe nada; el caso de uso lo rechaza antes que la base.
- El instalador concede `usage` del esquema y DML a `authenticated`, y todo a `service_role`.
- `categories` es de lectura para cualquier autenticado: no revela nada de nadie.

### 4.6 Dinero y fechas (ADR 0008)

- Importes en **enteros de céntimos** (`bigint amount_minor`), nunca coma flotante; `currency`
  ISO 4217 por movimiento y por cuenta bancaria. v1 no convierte: una cuenta, una moneda; una cuenta
  bancaria con moneda distinta de la `base_currency` de la cuenta se rechaza al crearla, y un
  extracto en otra moneda se rechaza con `currency_mismatch`.
- Signo: negativo = sale dinero, positivo = entra. Un movimiento con `0` se rechaza al validar.
- Fechas de calendario (`date`) para `occurred_on` y el periodo; instantes (`timestamptz`) para
  creación, confirmación y caducidades. El huso de la instancia solo se usa al pintar.
- El redondeo del reparto no aplica aquí; sí el redondeo de coste de IA, que se guarda en
  **micros** de la moneda del conector.

### 4.7 Tablas del Core (`public`)

**`ai_connectors`** — la lista de Ajustes → IA.

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk |
| `name` | text | not null, 1..80, unique (por instancia) |
| `provider` | text | not null, `check in ('openai','openai_compatible','gemini','anthropic','opencode_console')` |
| `base_url` | text | null; solo `openai_compatible`; `https://` obligatorio |
| `model` | text | not null, 1..120 |
| `api_key_encrypted` | text | not null, formato `v1:<iv>:<tag>:<ciphertext>` de `packages/core/src/crypto.ts` |
| `api_key_last4` | char(4) | not null; lo único que devuelve la API |
| `status` | text | not null default `'active'`, `check in ('active','no_balance','error')` |
| `status_changed_at` | timestamptz | null |
| `last_test_at` | timestamptz | null |
| `last_test_ok` | boolean | null |
| `last_test_error` | text | null, 1..120, sin cuerpo de respuesta |
| `input_price_micros_per_mtok` | int | not null, `>= 0` |
| `output_price_micros_per_mtok` | int | not null, `>= 0` |
| `monthly_cap_micros` | bigint | null = sin tope; en la moneda del conector |
| `billing_currency` | char(3) | not null default `'EUR'` |
| `zero_retention_confirmed_at` | timestamptz | null |
| `zero_retention_confirmed_by` | uuid | `references public.profiles on delete set null` |
| `sort_order` | int | not null default 0 |
| `archived_at` | timestamptz | null; **archivar es el borrado** |
| `created_by` | uuid | `references public.profiles on delete set null` |
| `created_at`, `updated_at` | timestamptz | not null |

El archivado es ortogonal al estado: un conector archivado nunca se elige (la lista de selección
filtra `archived_at is null`) y conserva su gasto. Los precios los teclea el administrador al
crear el conector (prefijados desde la lista del proveedor); no se codifican en el producto.

**`ai_usage`** — el libro de gasto, por llamada.

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk |
| `connector_id` | uuid | not null, `references ai_connectors(id)` **sin cascade**: un conector no se borra |
| `module_key` | text | not null (`finance`) |
| `operation` | text | not null (`extract_statement`) |
| `ref_kind`, `ref_id` | text, uuid | null; a qué apunta (extracto) |
| `input_tokens`, `output_tokens` | int | not null default 0 |
| `cost_micros` | bigint | not null default 0 |
| `outcome` | text | not null, `check in ('ok','error','quota','rate_limited','cap_blocked')` |
| `created_at` | timestamptz | not null default `now()` |

Índice `(connector_id, created_at desc)` para el gasto del mes. Retención de 13 meses **por poda
perezosa en cada inserción** (rango sobre `created_at`), como hacen 0047 y 0050 en vez de un cron:
el Core no tiene despachador de trabajos propio y no se le inventa uno. RLS activada **sin
política**; `revoke all` a `anon`/`authenticated`, `grant all` a `service_role`, como
0047/0049/0050. La API de administración nunca devuelve la clave, solo `last4`.

### 4.8 Almacenamiento del PDF (opcional)

- `finance.store_statements` por defecto **`false`**: el fichero se lee en memoria, se extrae y se
  descarta; solo quedan nombre, tamaño, hash y periodo.
- Si el propietario lo enciende, el bucket privado `finance-statements` (creado en 0051,
  `on conflict do nothing`) guarda `account/<account_id>/statement/<statement_id>.<ext>`; las URLs
  firmadas duran 60 s. El borrado de objetos lo hace el **servicio** con la API de Storage (nunca
  SQL: un job de módulo no alcanza `storage`), al listar o abrir el extracto y al cerrar la cuenta,
  a los **90 días** (constante, no ajuste). Desinstalar con objetos pendientes se rechaza hasta que
  el servicio los purga; el `down` no borra ficheros.
- El bucket es privado, sin política pública; solo el servidor firma.

## 5. Catálogo de categorías y atributos

### 5.1 Catálogo cerrado de dos niveles (56 hojas)

La migración `1.0.0` siembra el catálogo con `key`, `group_key`, `direction`, `sort_order` y
`label` **en inglés** (la clave del i18n del módulo). Las etiquetas de los nueve idiomas viven en
`packages/finance/locales/<locale>.json` con el texto inglés como clave, tal como exige el sistema
de módulos. Las tablas siguientes son el contenido exacto de esos ficheros: **14 grupos y 56 hojas**.

**Grupos (14).**

| Clave | en | es | ca | it | fr | de | pt | gl | eu |
|---|---|---|---|---|---|---|---|---|---|
| `home` | Home | Hogar | Llar | Casa | Logement | Wohnen | Casa | Fogar | Etxea |
| `utilities` | Utilities | Suministros | Subministraments | Utenze | Charges | Energieversorgung | Utilidades | Subministracións | Argindarrak |
| `food` | Food | Alimentación | Alimentació | Alimentari | Alimentation | Lebensmittel | Alimentação | Alimentación | Elikadura |
| `vehicle` | Vehicle | Vehículo | Vehicle | Veicolo | Véhicule | Fahrzeug | Veículo | Vehículo | Ibilgailua |
| `health` | Health | Salud | Salut | Salute | Santé | Gesundheit | Saúde | Saúde | Osasuna |
| `family` | Family and education | Familia y educación | Família i educació | Famiglia e istruzione | Famille et éducation | Familie und Bildung | Família e educação | Familia e educación | Familia eta hezkuntza |
| `leisure` | Leisure | Ocio | Oci | Tempo libero | Loisirs | Freizeit | Lazer | Lecer | Ostia |
| `shopping` | Shopping | Compras | Compres | Acquisti | Achats | Einkaufen | Compras | Compras | Erosketak |
| `finance` | Finance | Finanzas | Finances | Finanze | Finances | Finanzen | Finanças | Finanzas | Finantzak |
| `internal` | Internal | Internos | Interns | Interni | Internes | Intern | Internos | Internos | Barnekoak |
| `income` | Income | Ingresos | Ingressos | Entrate | Revenus | Einnahmen | Receitas | Ingresos | Sarrerak |
| `other` | Other | Otros | Altres | Altro | Autres | Sonstiges | Outros | Outros | Besteak |
| `otros` | Miscellaneous | Otros gastos | Altres despeses | Altre spese | Autres dépenses | Sonstige Ausgaben | Outras despesas | Outros gastos | Beste gastuak |
| `trabajo` | Work | Trabajo | Feina | Lavoro | Travail | Arbeit | Trabalho | Traballo | Lana |

**Hojas (56).**

| Clave | en | es | ca | it | fr | de | pt | gl | eu |
|---|---|---|---|---|---|---|---|---|---|
| `home.rent` | Rent | Alquiler | Lloguer | Affitto | Loyer | Miete | Arrendamento | Aluguer | Alokairua |
| `home.mortgage` | Mortgage | Hipoteca | Hipoteca | Mutuo | Prêt immobilier | Hypothek | Hipoteca | Hipoteca | Hipoteka |
| `home.community` | Community fees | Comunidad de vecinos | Comunitat de veïns | Spese condominiali | Charges de copropriété | Hausgeld | Condomínio | Comunidade de veciños | Auzokide komunitatea |
| `home.insurance` | Home insurance | Seguro del hogar | Assegurança de la llar | Assicurazione casa | Assurance habitation | Hausratversicherung | Seguro de habitação | Seguro do fogar | Etxeko asegurua |
| `home.repairs` | Repairs and maintenance | Reparaciones y mantenimiento | Reparacions i manteniment | Riparazioni e manutenzione | Réparations et entretien | Reparaturen und Wartung | Reparações e manutenção | Reparacións e mantemento | Konponketak eta mantentze-lanak |
| `home.goods` | Furniture and household goods | Muebles y menaje | Mobles i estris de la llar | Mobili e casalinghi | Meubles et articles ménagers | Möbel und Haushaltswaren | Móveis e artigos domésticos | Mobles e útiles do fogar | Altzariak eta etxeko tresneria |
| `utilities.electricity` | Electricity | Luz | Llum | Elettricità | Électricité | Strom | Eletricidade | Luz | Argindarra |
| `utilities.gas` | Gas | Gas | Gas | Gas | Gaz | Gas | Gás | Gas | Gasa |
| `utilities.water` | Water | Agua | Aigua | Acqua | Eau | Wasser | Água | Auga | Ura |
| `utilities.internet` | Internet | Internet | Internet | Internet | Internet | Internet | Internet | Internet | Internet |
| `utilities.mobile` | Mobile | Móvil | Mòbil | Telefono cellulare | Téléphone mobile | Mobilfunk | Telemóvel | Móbil | Telefono mugikorra |
| `food.groceries` | Groceries | Supermercado | Supermercat | Spesa alimentare | Courses | Lebensmittel | Supermercado | Supermercado | Supermerkatua |
| `food.restaurants` | Restaurants and bars | Restaurantes y bares | Restaurants i bars | Ristoranti e bar | Restaurants et bars | Restaurants und Bars | Restaurantes e bares | Restaurantes e bares | Jatetxeak eta tabernak |
| `food.cafes` | Cafés | Cafeterías | Cafeteries | Bar e caffè | Cafés | Cafés | Cafeterias | Cafeterías | Kafetegiak |
| `vehicle.fuel` | Fuel | Combustible | Combustible | Carburante | Carburant | Kraftstoff | Combustível | Combustible | Erregai |
| `vehicle.maintenance` | Maintenance and repairs | Taller y mantenimiento | Taller i manteniment | Officina e manutenzione | Garage et entretien | Werkstatt und Wartung | Oficina e manutenção | Taller e mantemento | Tailerra eta mantentze-lanak |
| `vehicle.insurance` | Vehicle insurance | Seguro del vehículo | Assegurança del vehicle | Assicurazione auto | Assurance auto | Kfz-Versicherung | Seguro do veículo | Seguro do vehículo | Ibilgailuaren asegurua |
| `vehicle.taxes` | Vehicle tax and inspection | Impuestos e ITV | Impostos i ITV | Bollo e revisione | Taxes et contrôle technique | Kfz-Steuer und TÜV | Impostos e inspeção | Impostos e ITV | Zergak eta ITV |
| `vehicle.parking` | Parking and tolls | Aparcamiento y peajes | Aparcament i peatges | Parcheggi e pedaggi | Parking et péages | Parken und Maut | Estacionamento e portagens | Aparcadoiro e peaxes | Aparkalekua eta bidesariak |
| `vehicle.public` | Public transport | Transporte público | Transport públic | Trasporto pubblico | Transports publics | Öffentliche Verkehrsmittel | Transporte público | Transporte público | Garraio publikoa |
| `health.pharmacy` | Pharmacy | Farmacia | Farmàcia | Farmacia | Pharmacie | Apotheke | Farmácia | Farmacia | Farmazia |
| `health.doctor` | Doctor and specialists | Médicos y especialistas | Metges i especialistes | Medici e specialisti | Médecins et spécialistes | Ärzte und Fachärzte | Médicos e especialistas | Médicos e especialistas | Medikuak eta espezialistak |
| `health.dental` | Dental | Dental | Dental | Odontoiatria | Dentaire | Zahnarzt | Dentária | Dental | Odontologia |
| `health.insurance` | Health insurance | Seguro de salud | Assegurança de salut | Assicurazione sanitaria | Assurance santé | Krankenversicherung | Seguro de saúde | Seguro de saúde | Osasun asegurua |
| `health.physiotherapy` | Physiotherapy | Fisioterapia | Fisioteràpia | Fisioterapia | Kinésithérapie | Physiotherapie | Fisioterapia | Fisioterapia | Fisioterapia |
| `family.education` | Education | Educación | Educació | Istruzione | Éducation | Bildung | Educação | Educación | Hezkuntza |
| `family.childcare` | Childcare | Cuidados infantiles | Cura de infants | Cura dei bambini | Garde d'enfants | Kinderbetreuung | Cuidados infantis | Coidados infantís | Haurren zaintza |
| `family.extracurriculars` | Extracurriculars | Actividades extraescolares | Activitats extraescolars | Attività extrascolastiche | Activités périscolaires | Außerschulische Aktivitäten | Atividades extracurriculares | Actividades extraescolares | Eskolaz kanpoko jarduerak |
| `family.pets` | Pets | Mascotas | Mascotes | Animali domestici | Animaux | Haustiere | Animais de estimação | Mascotas | Maskotak |
| `family.care` | Care | Cuidados a dependientes | Cures a dependents | Assistenza a persone non autosufficienti | Aide à la dépendance | Pflege | Cuidados a dependentes | Coidados a dependentes | Mendekotasunaren zaintza |
| `leisure.subscriptions` | Streaming and subscriptions | Streaming y suscripciones | Streaming i subscripcions | Streaming e abbonamenti | Streaming et abonnements | Streaming und Abos | Streaming e subscrições | Streaming e subscricións | Streaming eta harpidetzak |
| `leisure.travel` | Travel and holidays | Viajes y vacaciones | Viatges i vacances | Viaggi e vacanze | Voyages et vacances | Reisen und Urlaub | Viagens e férias | Viaxes e vacacións | Bidaiak eta oporrak |
| `leisure.events` | Cinema and events | Cine y eventos | Cinema i esdeveniments | Cinema ed eventi | Cinéma et événements | Kino und Veranstaltungen | Cinema e eventos | Cine e eventos | Zinema eta ekitaldiak |
| `leisure.sport` | Sport and gym | Deporte y gimnasio | Esport i gimnàs | Sport e palestra | Sport et salle de sport | Sport und Fitnessstudio | Desporto e ginásio | Deporte e ximnasio | Kirola eta gimnasioa |
| `shopping.clothing` | Clothing and footwear | Ropa y calzado | Roba i calçat | Abbigliamento e calzature | Vêtements et chaussures | Kleidung und Schuhe | Roupa e calçado | Roupa e calzado | Arropa eta oinetakoak |
| `shopping.electronics` | Electronics | Electrónica | Electrònica | Elettronica | Électronique | Elektronik | Eletrónica | Electrónica | Elektronika |
| `shopping.personal_care` | Personal care | Cuidado personal | Cura personal | Cura personale | Soins personnels | Körperpflege | Cuidados pessoais | Coidados persoais | Norberaren zaintza |
| `finance.fees` | Bank fees and commissions | Comisiones bancarias | Comissions bancàries | Commissioni bancarie | Frais bancaires | Bankgebühren | Comissões bancárias | Comisións bancarias | Banku komisioak |
| `finance.interest` | Interest | Intereses | Interessos | Interessi | Intérêts | Zinsen | Juros | Xuros | Interesak |
| `finance.taxes` | Taxes | Impuestos | Impostos | Tasse | Impôts | Steuern | Impostos | Impostos | Zergak |
| `internal.transfer` | Transfer between accounts | Traspaso entre cuentas | Transferència entre comptes | Trasferimento tra conti | Virement entre comptes | Übertrag zwischen Konten | Transferência entre contas | Transferencia entre contas | Kontuen arteko transferentzia |
| `internal.cash` | Cash withdrawal | Retirada de efectivo | Retirada d'efectiu | Prelievo di contante | Retrait d'espèces | Bargeldabhebung | Levantamento de numerário | Retirada de efectivo | Diru ateratzea |
| `internal.adjustment` | Balance adjustment | Ajuste de saldo | Ajust de saldo | Rettifica del saldo | Ajustement de solde | Saldoanpassung | Ajuste de saldo | Axuste de saldo | Saldoaren doikuntza |
| `income.salary` | Salary | Nómina | Nòmina | Stipendio | Salaire | Gehalt | Salário | Nómina | Soldata |
| `income.pension` | Pension | Pensión | Pensió | Pensione | Pension | Rente | Pensão | Pensión | Pentsioa |
| `income.benefits` | Benefits | Prestaciones | Prestacions | Sussidi | Prestations | Leistungen | Prestações | Prestacións | Laguntzak |
| `income.refund` | Refunds and reimbursements | Devoluciones y reembolsos | Devolucions i reemborsaments | Rimborsi | Remboursements | Erstattungen | Devoluções e reembolsos | Devolucións e reembolsos | Diru-itzultzeak |
| `other.charity` | Charity | Donaciones | Donacions | Donazioni | Dons | Spenden | Doações | Doazóns | Dohaintzak |
| `otros.varios` | Various | Varios | Varis | Vari | Divers | Verschiedenes | Vários | Varios | Askotarikoak |
| `trabajo.travel` | Travel | Desplazamientos | Desplaçaments | Trasferte | Déplacements | Fahrten | Deslocações | Desprazamentos | Joan-etorriak |
| `trabajo.trips` | Business trips | Viajes de trabajo | Viatges de feina | Viaggi di lavoro | Voyages d'affaires | Geschäftsreisen | Viagens de trabalho | Viaxes de traballo | Lan-bidaiak |
| `trabajo.meals` | Meals | Comidas | Àpats | Pasti | Repas | Mahlzeiten | Refeições | Comidas | Otorduak |
| `trabajo.equipment` | Equipment | Equipamiento | Equipament | Attrezzatura | Équipement | Ausstattung | Equipamento | Equipamento | Ekipamendua |
| `trabajo.training` | Training | Formación | Formació | Formazione | Formation | Weiterbildung | Formação | Formación | Prestakuntza |
| `trabajo.software` | Software | Software | Programari | Software | Logiciel | Software | Software | Software | Softwarea |
| `trabajo.other` | Other work | Otros gastos de trabajo | Altres despeses de feina | Altre spese di lavoro | Autres frais professionnels | Sonstige Arbeitskosten | Outros gastos de trabalho | Outros gastos de traballo | Laneko beste gastu batzuk |

**El sobre del ejemplo del propietario** no es una categoría: «Coche» es un sobre que agrupa
`vehicle.fuel`, `vehicle.maintenance`, `vehicle.insurance` y `vehicle.taxes`. El informe por sobre
responde el coste anual sin tocar el catálogo.

**Tres aclaraciones del catálogo:**

- **Deporte y fisioterapia.** El deporte (gimnasio, material, entradas) es `leisure.sport`; la
  fisioterapia es `health.physiotherapy`. La salud no recoge el deporte y el ocio no recoge la
  rehabilitación.
- **`otros.varios` no es «sin clasificar».** Un movimiento esperando en la bandeja está `proposed`
  con `category_key = null` y el panel lo llama «sin clasificar»; no hay categoría para eso.
  `otros.varios` (y su grupo `otros`) es una categoría que alguien **elige** para un gasto real que
  no encaja en ninguna otra, y cuenta en el informe personal como cualquier otra. El grupo `other`
  queda solo para `other.charity` (donaciones).
- **`trabajo.*` es gasto de trabajo, no personal.** Su razón de existir es quedar fuera del informe
  personal y estar listo para un asesor: se informa en su propio bloque, junto con lo reembolsable
  (§6.7). Un gasto de trabajo adelantado se marca `reembolsable = yes` y su devolución llega como
  `income.refund`.

**Semillas y tests que cuentan.** La migración `1.0.0` siembra **14 filas de grupo y 56 de hoja**;
el test del catálogo (en el paquete y en la suite de base de datos, al implementar) cuenta 14 y 56 y
falla si una clave falta, sobra o no tiene etiqueta en los nueve locales. `locales/<locale>.json`
tendrá 56 claves de hoja y 14 de grupo.

### 5.2 Dominios de atributos (cerrados)

Cinco dimensiones, cada una cerrada y sin texto libre. Un movimiento propuesto puede tenerlas a
medias; uno confirmado las tiene las cinco.

| Atributo | Columna | Valores | Defecto al confirmar |
|---|---|---|---|
| Naturaleza | `nature` | `one_off`, `subscription`, `refund`, `fee`, `transfer` | `one_off` |
| Recurrencia | `recurring` | `yes`, `no` | `no` (una suscripción obliga `yes`) |
| Coste | `cost_type` | `fixed`, `variable` | `variable` (una suscripción o un seguro obligan `fixed`) |
| Beneficiario | `beneficiary` | `me`, `partner`, `children`, `household`, `others` | `household` |
| Reembolsable | `reimbursable` | `yes`, `no`, `pending` | `no` |

`beneficiary` responde «¿cuánto se gastó en los hijos este año?» sin inventar una categoría por
persona: no crea categorías nuevas, se filtra en el informe y en la bandeja. `reimbursable`
distingue el gasto de trabajo que se adelanta (`yes`), el que está pendiente de cobro (`pending`) y
el gasto real (`no`), y se apoya en `income.refund` para la devolución.

Reglas de coherencia que valida el caso de uso (no la base, para poder mostrar el motivo):
`nature = 'subscription'` ⇒ `recurring = 'yes'` y `cost_type = 'fixed'`;
`internal.transfer` ⇒ `nature = 'transfer'`; `income.*` ⇒ `nature` distinta de `transfer`;
`reimbursable in ('yes','pending')` ⇒ la categoría es `trabajo.*`.

### 5.3 Por qué no hay etiquetas libres

Una etiqueta libre multiplica los sinónimos («súper», «Super», «supermercado»), hace imposible el
informe y envenena las reglas: la regla aprendería una etiqueta que solo un miembro usa. El catálogo
cerrado y los atributos cerrados hacen que dos personas clasifiquen igual sin hablar. Lo libre es el
**sobre**, que solo agrupa para informar y no condiciona la clasificación.

## 6. Importación como máquina de estados

### 6.1 Estados

| Estado | Qué significa | Qué permite |
|---|---|---|
| `uploaded` | Fichero recibido, hash calculado, sin interpretar | Detectar formato y parsear; descartar |
| `parsed` | Movimientos leídos (determinista o IA), aún sin comprobar | Verificar checksum; si falla el parseo, `failed` |
| `checked` | Checksum comparado (bien, mal o no verificable) y movimientos guardados como propuestas | Pasar a `review` |
| `review` | Bandeja abierta: las propuestas esperan decisión | Confirmar, cambiar, descartar; reintentar no aplica |
| `confirmed` | Extracto cerrado; sus movimientos confirmados cuentan | Leer, corregir con decisión, exportar |
| `discarded` | Descartado por el usuario; conserva auditoría | Nada; permite volver a subir el mismo fichero |
| `failed` | No se pudo leer o extraer | Reintentar, descartar |

Transiciones válidas: `uploaded → parsed | failed`, `parsed → checked | failed`,
`checked → review | discarded`, `review → confirmed | discarded`, `failed → uploaded` (reintento),
y `* → discarded` con decisión. Ninguna otra. El caso de uso las implementa con un `UPDATE … WHERE
state = <esperado>` para que dos pestañas no pisen.

Un movimiento, dentro de esos estados, es `proposed`, `confirmed` o `discarded`. **«Sin clasificar»
no es un estado ni una categoría**: es un movimiento `proposed` con `category_key = null`, el que
espera en la bandeja; el panel lo pinta así y no cuenta en ningún informe. `otros.varios` es una
categoría distinta, elegida a propósito para un gasto real que no encaja en otra (§5.1).

### 6.2 Flujo

1. **Subida.** `POST /api/v1/ledger/statements` (multipart, ≤ `finance.max_file_mb` = 10 MB).
   Se calcula `file_sha256` antes de tocar el fichero. Si ya existe uno no descartado en esa cuenta
   bancaria → `409 duplicate_file` con su `id`; el cliente lo abre.
2. **Detección.** MIME declarado + firma del fichero (magic bytes). PDF, CSV, XLSX; ZIP sin
   `xl/` es un rechazo. Un PDF cifrado con contraseña → `failed` con `pdf_encrypted` (D12).
3. **Parseo.** CSV/XLSX: determinista (§6.6). PDF: capa de texto; si no hay → OCR del conector si
   puede; si no → `failed` con `pdf_requires_vision`. La IA devuelve JSON validado con zod (§8).
4. **Persistencia de propuestas.** Cada fila se inserta con `ON CONFLICT (bank_account_id,
   dedupe_key, occurrence) DO NOTHING`; las que ya existían se cuentan como `skipped`.
5. **Checksum.** Se compara lo declarado con lo sumado (§6.4) y se guarda el resultado.
6. **Bandeja.** El estado pasa a `review` con el recuento de propuestas y el aviso de checksum si
   toca. Se encola `finance.statement_ready` (target `user`, solo push) para quien subió el
   extracto: en la app, la extracción de un PDF termina sin que el usuario esté mirando.

### 6.3 Deduplicación (decisión 4)

- **Fichero:** índice único parcial `(bank_account_id, file_sha256)`; descartar libera el hash.
- **Movimiento:** `dedupe_key = sha256("<normalization_version>|<bank_account_id>|<occurred_on>|
  <amount_minor>|<normalized_concept>")` y `occurrence` = ordinal 1..n de tuplas idénticas **dentro
  del extracto**. Dos cafés iguales el mismo día son `occurrence` 1 y 2; reimportar el mismo mes
  reproduce los mismos ordinales y todo colisiona.
- Cubre también extractos solapados (uno del 1 al 15 y otro del 1 al 30): lo ya visto no entra.
- Un movimiento descartado por el usuario **sí** bloquea su clave: no reaparece en la siguiente
  importación sin una decisión explícita (`reopen`).

### 6.4 Checksum (decisión 3)

Se comparan, con tolerancia **0** en céntimos, hasta cuatro igualdades:

| Comprobación | Declarado | Calculado |
|---|---|---|
| Cuadre de saldo | `closing_balance_minor - opening_balance_minor` | `sum(amount_minor)` |
| Entradas | `total_in_minor` | `sum(amount_minor) where amount_minor > 0` |
| Salidas | `total_out_minor` | `sum(amount_minor) where amount_minor < 0` |
| Continuidad (si el banco da saldo por fila) | `balance_after_minor` de cada fila | saldo anterior + importe |

`checksum` guarda:

```json
{
  "opening": 123456, "closing": 100000,
  "declared_in": 200000, "declared_out": -223456,
  "computed_in": 200000, "computed_out": -223456,
  "movements": 42,
  "differences": [{ "check": "balance", "expected": -23456, "actual": -22956 }]
}
```

Los totales que el banco declara en positivo se normalizan al signo del movimiento (salidas en
negativo) antes de comparar; `total_out_minor` en la tabla de `statements` sigue esa misma
convención.

- Todo cuadra → `checksum_ok = true`.
- Algo no cuadra → `checksum_ok = false`. El extracto **sigue a revisión**, pero se pinta como
  incompleto y confirmarlo exige `checksum_acknowledged_at` (casilla «he revisado la diferencia»),
  que queda con quién y cuándo. La confianza de todos sus movimientos baja a `low`.
- No hay datos para comparar (el banco no da saldos ni totales) → `checksum_ok = null`; se puede
  confirmar, la confianza tope es `medium` y el panel lo dice.
- El checksum **nunca** descarta movimientos: señala. Es la diferencia entre «no lo he leído» y
  «el banco y yo no coincidimos».

### 6.5 Fallos y reintento

Códigos de `failure_code`: `file_too_large`, `unsupported_format`, `file_corrupt`,
`pdf_encrypted`, `pdf_no_text`, `pdf_requires_vision`, `ocr_failed`, `parser_error`,
`period_unreadable`, `currency_mismatch`, `no_movements`, `ai_unavailable`, `ai_invalid_output`,
`ai_cap_exceeded`.

| Fallo | Reintento |
|---|---|
| `file_corrupt`, `pdf_no_text`, `parser_error` | Reintento manual: `POST /statements/{id}/retry` con el fichero otra vez (mismo hash), máx. 3 intentos; nunca automático |
| `ai_unavailable`, `ai_cap_exceeded` | Reintento manual cuando el conector vuelva o el tope se reinicie; también re-subiendo el fichero, porque por defecto no se guarda (§9). Sin bytes no hay reintento |
| `ai_invalid_output` | Reintento manual una vez por versión de prompt; si repite, el código queda como evidencia |
| `pdf_encrypted`, `currency_mismatch`, `unsupported_format` | No se reintenta: el usuario corrige el fichero o la cuenta |
| `no_movements` | No se reintenta sin cambiar de fichero; se descarta |

Ningún reintento borra la traza: `attempt` sube, `failure_code` se sustituye y se añade una línea al
log de la aplicación con `request_id` y `statement_id`, **nunca** con el contenido del extracto. No
hay reintentos automáticos en bucle: un fallo de proveedor espera a una acción humana o al siguiente
importe. El índice único del fichero **no** excluye `failed`: volver a subir el mismo fichero devuelve
el extracto existente (`409 duplicate_file` con su `id`) y el reintento se hace sobre él, así que no
se crean dos filas para el mismo intento.

### 6.6 Parsers deterministas (CSV/XLSX)

- CSV: detección de BOM, delimitador (`,` `;` tabulación) y codificación (UTF-8, UTF-8 con BOM,
  Windows-1252); cabecera obligatoria. Sin cabecera → `parser_error` con la pista de mapear a mano.
- XLSX: primera hoja con cabecera; se ignoran hojas ocultas y filas vacías.
- **Perfil por cuenta bancaria** (`bank_accounts.import_profile`):
  ```json
  {
    "date_column": "Fecha", "date_format": "dd/MM/yyyy",
    "concept_column": "Concepto", "amount_column": "Importe",
    "amount_decimal": ",", "amount_sign": "signed",
    "balance_column": "Saldo", "currency_column": null,
    "skip_rows": 0
  }
  ```
  `amount_sign`: `signed` (el importe trae el signo) o `debit_credit` (dos columnas). El perfil se
  detecta al vuelo y se propone; el usuario lo confirma una vez y se guarda. Cambiarlo no
  reinterpreta importaciones pasadas.
- El parser **no clasifica**: emite filas con fecha, importe, concepto y saldo; el motor de reglas
  (§7) asigna categoría. Un CSV es determinista: una fila que no encaja en el perfil es un error de
  fila, no una propuesta de baja confianza — si hay más de 5 filas ilegibles, el extracto entero va
  a `failed` con `parser_error`.

### 6.7 Informe por sobre y año

- Solo cuentan movimientos `confirmed` cuya categoría no sea `internal.*` ni `trabajo.*`. Los
  traspasos se muestran en una línea aparte y **no** suman al gasto personal; el gasto de trabajo se
  muestra en su **bloque de trabajo**, separado, para que el informe personal sea el de la casa.
- **Bloque de trabajo**: total por categoría `trabajo.*` y por `reimbursable` (`yes` es un
  adelanto, `pending` está por cobrar y `no` es coste real del trabajo), más su enlace con
  `income.refund`. Es la vista que un día se lleva al asesor.
- **Por beneficiario**: cualquier informe acepta `group_by=beneficiary`; responde «cuánto fue a los
  hijos este año» sumando los movimientos con `beneficiary = 'children'`, sin categorías nuevas.
- Gasto de un sobre en un rango: `sum(-amount_minor)` de los negativos **menos** `sum(amount_minor)`
  de los positivos con `nature = 'refund'` del mismo sobre; un reembolso devuelve dinero al sobre,
  no crea ingreso. Los ingresos se informan en su propio bloque, nunca mezclados.
- «Coste anual por sobre» = doce cubos mensuales del año natural y su total, con el huso de la
  instancia solo para decidir a qué mes cae un `occurred_on`. El rango libre (`from`/`to`) usa la
  misma suma sobre los días pedidos.
- Un movimiento sin sobre cae en «Sin sobre»; el informe no lo esconde, para que el total cuadre
  con la suma de confirmados. Un movimiento sin categoría no está confirmado y no entra.
- Los importes son enteros de céntimos; el porcentaje por sobre es una vista, no se guarda. La
  exportación CSV lleva las mismas columnas y las mismas cifras que la pantalla.

## 7. Motor de reglas

### 7.1 Normalización del concepto

`normalize(concept, version)` produce un token estable, en minúsculas y sin ruido bancario:

1. Unicode NFKD, se eliminan las marcas diacríticas; minúsculas.
2. Se quitan fechas y horas (`dd/mm`, `dd-mm-yyyy`, `hh:mm`), números de tarjeta (4+ dígitos) y
   secuencias numéricas al final.
3. Se quitan los tokens de ruido del banco: `compra`, `pago`, `recibo`, `tarjeta`, `visa`,
   `mastercard`, `tpv`, `bizum`, `transferencia`, `adeudo`, `domiciliacion`, `s l`, `s a`,
   `sl`, `sa`, `de`, `en`, `the`.
4. Se colapsan espacios y se recorta a 160 caracteres.

Ejemplo: `COMPRA TARJETA MERCADONA 03/11/2026` → `mercadona`.
`ADEUDO SEGURO MAPFRE POLIZA 88213` → `mapfre`.

La versión (`NORMALIZATION_VERSION`) viaja en el movimiento y en la regla. Cambiar el normalizador
**no** reclasifica el pasado: una regla se compara renormalizando el concepto con la versión de la
regla, y solo las importaciones nuevas usan la versión nueva. Un cambio de versión es una tarea con
su propio test de regresión sobre todos los patrones sembrados.

### 7.2 Prioridad de coincidencia

Para un movimiento sin confirmar, en este orden:

1. **Override del movimiento** (decisión anterior sobre ese mismo movimiento): manda siempre.
2. **Regla activa más específica**, comparando en cascada:
   1. `bank_account_id` = la cuenta bancaria del movimiento gana a `null` (regla de toda la cuenta).
   2. `amount_minor` fijado gana a no fijado (la **excepción durable**).
   3. `exact` > `prefix` > `contains`.
   4. Patrón más largo.
   5. `precedence` más alto (ajuste manual).
   6. `updated_at` más reciente.
3. **Sin regla** → propuesta: la IA si el extracto es PDF; sin categoría (`category_key = null`) si
   es CSV/XLSX, que es el estado «sin clasificar» de la bandeja, no una categoría.

Una regla `active = false` no clasifica pero **silencia** el comercio: no se vuelve a proponer una
regla nueva para ese patrón; el movimiento queda **sin categoría** (`category_key = null`) hasta que
alguien decida. Es la respuesta a «no quiero que este comercio aprenda nada».

Se escribe un test de tabla con el orden completo: dos reglas que encajan, cuál gana y por qué.

### 7.3 Confirmar crea regla

- Si el movimiento **no tenía regla** y el usuario confirma la propuesta (o cambia la categoría),
  se crea una regla `origin = 'confirmation'`, `match = 'exact'`, `pattern = normalized_concept`,
  ámbito cuenta (no cuenta bancaria) y los cinco atributos aceptados (los defectos son
  `beneficiary = household` y `reimbursable = no` salvo que el usuario los cambie). El ámbito cuenta
  es deliberado: el mismo comercio en dos tarjetas del mismo banco debe clasificar igual; bajar a
  cuenta bancaria es una edición manual.
- Si ya existía una regla con esa firma, se actualiza (no se duplica) y `hits` sube.
- El usuario puede elegir **«no crear regla»**: entonces la decisión es `confirm_only`, no hay
  regla y el siguiente import propondrá otra vez. Útil para un movimiento raro de un comercio
  habitual.

### 7.4 Excepciones

Hay dos formas, y ambas **ganan** a la regla general:

1. **Excepción durable**: una regla con `amount_minor` fijado. Ejemplo: `mapfre` es
   `home.insurance` normalmente, pero el recibo anual del coche de 480 € es `vehicle.insurance`. Se
   crea con importe fijado y gana por especificidad a la regla general de `mapfre`. Se gestiona en
   la lista de reglas y se distingue con la etiqueta «excepción».
2. **Override del movimiento**: cambiar la categoría de un movimiento concreto y elegir «solo
   este». Se guarda en `movement_decisions` (`action = 'override'`, `overrode_rule_id`) y en los
   valores finales del movimiento; **no toca la regla** y no afecta a ningún otro movimiento.

Qué NO es una excepción: una segunda regla con el mismo patrón y distinto importe sin fijarlo (eso
es ambigüedad y pierde por `updated_at`). El motor evita la ambigüedad porque la firma única impide
dos reglas idénticas.

### 7.5 Cambiar una categoría

- **Regla:** cambia solo el futuro. Los movimientos ya confirmados conservan su categoría; el
  pasado no se reescribe nunca de forma implícita. La lista de reglas avisa cuántos movimientos
  históricos tenía la regla y que no se tocan.
- **Movimiento confirmado:** editarlo crea una decisión (`override`) con `before`/`after`, actualiza
  el movimiento y, si el usuario marca «aplicar a los siguientes», ofrece crear la excepción
  durable. La edición no reabre el extracto ni cambia el checksum ya aceptado.
- **Reclasificar un rango entero** (por ejemplo, cambiar 300 movimientos de `food.groceries` a
  `home.goods`) no está en v1: sería una operación de datos con su propia confirmación y su propio
  informe de impacto (backlog).
- **Reabrir un descartado**: `reopen` devuelve un movimiento `discarded` a `proposed` para volver a
  revisarlo; lo permite un `owner` o `member`, conserva su clave de deduplicación y deja decisión.

## 8. Contrato de IA

La IA **extrae**; el motor de reglas decide; el usuario confirma. Esa separación es la decisión 2 y
la frontera del código.

### 8.1 Una interfaz interna, dos dueños

- **Core** (`packages/core/src/ai`) posee los conectores, el gasto, el tope, la detección de
  sin-saldo, el orden de respaldo y el transporte. Ningún módulo ve una clave.
- **Módulo** (`packages/finance/src/extraction`) posee el prompt, el esquema de salida, la
  validación, el checksum y la confianza. No conoce proveedores.
- El caso de uso del módulo recibe un puerto inyectado; en producción lo implementa el Core, en
  tests un doble:

```ts
// packages/finance/src/ports.ts
export interface StatementExtractionPort {
  extractStatement(input: {
    statementId: string;
    accountId: string;
    file: { bytes: Uint8Array; mime: 'application/pdf'; name: string };
    locale: SupportedLocale;
    catalogue: ReadonlyArray<{ key: string; label: string; direction: 'expense' | 'income' | 'internal' }>;
    attributes: { nature: string[]; recurring: string[]; costType: string[] };
    connectors: { primary: string; fallbacks: string[] };
    promptVersion: 'finance.extract.v1';
    jsonSchema: unknown;
    system: string;
    user: string;
  }): Promise<{
    json: unknown;                 // sin validar: el módulo lo valida con zod
    connectorId: string;
    model: string;
    usage: { inputTokens: number; outputTokens: number; costMicros: number };
  }>;
}

// packages/core/src/ai/gateway.ts
export interface AiGateway {
  complete(input: {
    moduleKey: string;
    operation: string;
    refId: string;
    connectors: { primary: string; fallbacks: string[] };
    system: string;
    user: string;
    jsonSchema: unknown;
    maxOutputTokens: number;
  }): Promise<ExtractionCompletion>;
}
```

Si el primario y todos los respaldos fallan, el puerto lanza `ai_unavailable` con el último código;
el módulo marca el extracto `failed` y **no** inventa movimientos.

### 8.2 Prompt

- El prompt de sistema fija el papel («extractor de movimientos bancarios, no clasificador»), el
  signo (negativo salida, positivo entrada), el formato de fecha ISO y la prohibición de inventar.
- El prompt de usuario incluye: idioma, el **catálogo cerrado** (clave + etiqueta), los dominios de
  atributos, las reglas ya aprendidas del comercio si se conocen (como pista, no como verdad) y el
  PDF. **Nunca** incluye identidad, correo ni el IBAN completo; el número de cuenta se omite o se
  trunca a 4.
- La petición pide `response_format: json_schema` cuando el proveedor lo soporta; si no, se valida
  igual. `temperature = 0`.
- Versión `finance.extract.v1`. Un cambio de prompt sube la versión y se guarda en el extracto, para
  poder explicar dos importaciones distintas del mismo banco.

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
- `category_key` debe existir en el catálogo; un valor desconocido **no se adivina**: se guarda
  `null` (sin clasificar) y la fila va con confianza `low`.
- Atributos: la IA solo propone `nature`, `recurring` y `cost_type`; valor del dominio o `null`.
  **No propone `beneficiary` ni `reimbursable`**: no puede saber quién se beneficia ni si lo pagará
  la empresa; esos dos los fija la regla o el usuario, con sus defectos (`household`, `no`).
  `model_estimate` numérico 0..1 o `null`.
- **Sin sobres**: el modelo no propone sobre; los sobres son del usuario y no se adivinan.
- `movements` no vacío; una respuesta vacía es `ai_invalid_output`.
- `concept` no vacío; si viene vacío se usa `"Sin concepto"` y baja a `low`.
- El **modelo puede proponer** `category_key`; si no viene, el motor de reglas decide. La propuesta
  del modelo nunca se marca como confirmada.

**Lo que se descarta de la respuesta**: cualquier campo fuera del esquema; el JSON crudo se guarda
en `statements.raw_extraction` (solo si la retención está en plazo) para depurar, nunca se sirve a
un cliente.

### 8.4 Confianza calculada

| Nivel | Condición (todas) |
|---|---|
| `high` | Una regla (no silenciada, no ambigua) clasificó **y** checksum `true` **y** fila consistente (fecha en periodo, importe parseado sin ambigüedad, continuidad de saldo si existe) |
| `medium` | Sin regla (propuesta del modelo o sin categoría) **o** checksum `null`, con fila consistente |
| `low` | Parseo ambiguo (fecha/importe deducidos), checksum `false`, OCR usado, concepto opaco (<3 letras o solo dígitos), fila fuera de periodo, o dos reglas empatadas hasta `updated_at` |

`confidence_reasons` guarda los códigos (`rule_matched`, `no_rule`, `checksum_ok`, `checksum_null`,
`checksum_failed`, `ocr`, `date_outside_period`, `opaque_concept`, `rule_ambiguous`). El número del
modelo va a `model_estimate` y se pinta como «estimación del modelo», **nunca** como la confianza.
Una importación de CSV determinista no puede ser `low` por parseo (sería un fallo de fila), pero sí
por checksum o concepto opaco.

### 8.5 Conectores, respaldos y sin saldo

- Ajustes → IA lista los conectores con `provider`, `model`, `api_key_last4`, `status`,
  `status_changed_at`, `last_test_at` y el gasto del mes frente al tope. Crear, editar, **Probar** y
  **Archivar**. Probar hace una llamada mínima (un prompt de 8 tokens) y guarda
  `last_test_ok`/`last_test_error` sin cuerpo de respuesta.
- El módulo guarda `finance.ai_connector` (primario) y `finance.ai_fallbacks` (lista ordenada). Un
  conector archivado en uso no rompe: la configuración avisa y el motor usa el siguiente. Cada
  extracto guarda `ai_connector_id`, `ai_model` y `ai_prompt_version`.
- **Antes de llamar** se comprueba el tope: `sum(cost_micros) del mes en curso < monthly_cap_micros`.
  Si no, no hay llamada, `ai_usage.outcome = 'cap_blocked'` y el extracto queda `failed` con
  `ai_cap_exceeded` (el usuario puede subir el tope o esperar al mes siguiente).
- **Después de llamar** se interpreta el error: `401`/`403` → `status = 'error'`; `402` o mensaje
  de cuota agotada → `status = 'no_balance'`, `status_changed_at = now()`; `429` → `no_balance` si
  el proveedor lo dice así, `error` si es límite temporal, **sin reintento automático**. Un conector
  `no_balance`/`error` no se elige como primario en la siguiente llamada: se salta.
- Un conector `no_balance` vuelve a `active` solo cuando el administrador pulsa Probar y responde
  bien (o lo edita). No hay sondeo.

### 8.6 Coste por extracto

Los precios viven en el conector (`input_price_micros_per_mtok`, `output_price_micros_per_mtok`),
no en el código: cambian y cada proveedor factura distinto. La estimación que se enseña antes de
importar:

```text
input_tokens   ≈ 500 × páginas + 200
output_tokens  ≈ 90 × movimientos + 400
cost_micros    = ceil(input_tokens  × input_price_micros_per_mtok  / 1_000_000)
               + ceil(output_tokens × output_price_micros_per_mtok / 1_000_000)
```

Ejemplo **ilustrativo** con precios de gama alta (3 €/Mtok de entrada, 15 €/Mtok de salida):
20 páginas y 80 movimientos → 10.200 tokens de entrada y 7.600 de salida → 30.600 + 114.000 =
**144.600 micros ≈ 0,14 € por extracto**. Doce extractos al año rondan 1,7 €. El coste real de cada
llamada se guarda en `statements.ai_cost_micros` y en `ai_usage`; el panel enseña estimado y real.
Los precios concretos se confirman al crear el conector contra la página del proveedor: no se
congelan aquí.

## 9. Privacidad y seguridad

El extracto es el dato más sensible del producto: dice dónde vive la familia, qué come, qué paga y
a quién. El diseño lo trata así.

1. **Claves.** Cifradas con el `SETTINGS_ENCRYPTION_KEY` existente (AES-256-GCM, formato `v1:`,
   `packages/core/src/crypto.ts`), nunca en claro en base, logs ni respuestas. La API devuelve
   `api_key_last4`, proveedor, modelo y estado. Rotar la clave maestra es una operación de
   infraestructura documentada en `docs/infrastructure.md`; el módulo no la inventa.
2. **PDF no guardado por defecto** (`finance.store_statements = false`): se procesa en memoria y se
   descarta. Guardarlo es una decisión del usuario, con bucket privado y URL firmada de 60 s.
3. **IBAN truncado**: solo `iban_last4`, y nunca se envía al proveedor si la extracción no lo
   necesita; el prompt pide omitirlo. Un IBAN completo no se persiste.
4. **Extracción cruda con caducidad fija de 30 días**: el job `purge_raw` pone
   `raw_extraction = null` y `raw_purged_at`. No es un ajuste: un job de módulo corre sin sesión y
   no puede leer `public.settings`; cambiarlo es una migración con su constante. Los movimientos
   confirmados no dependen de la extracción cruda.
5. **Retención de uso de IA**: `ai_usage` guarda conector, tokens e importe, **nunca** el contenido;
   se conserva 13 meses y solo lo lee el servidor.
6. **Proveedores.** Se prefieren de retención cero (la familia OpenCode Console es la recomendada) y
   el conector exige una casilla de confirmación con fecha y actor
   (`zero_retention_confirmed_at/by`). La afirmación «no entrena con los datos» se verifica contra
   la política del proveedor al crearlo, no se asume: la spec deja el enlace y la fecha.
7. **Sin contenido en logs ni errores.** `failure_detail` está acotado a 200 caracteres y no copia
   conceptos ni importes; el envelope de error (ADR 0007) no expone rutas internas. Los conceptos
   del banco son datos personales: no salen en mensajes de error.
8. **Autorización.** Módulo activo + concesión + scope + pertenencia a la cuenta; un `viewer` no
   escribe; archivar una cuenta o un conector exige `owner`/`admin`. La suite RLS prueba el cruce
   entre dos cuentas de dos familias.
9. **Abuso.** Límite de subida por cuenta y hora (10), tamaño máximo, páginas máximas (60) y tope de
   gasto por conector. Una subida rechazada no consume llamada de IA.
10. **Borrado.** Desinstalar el módulo borra su esquema; los objetos del bucket se borran con el
    `down` o el job (no se dejan huérfanos). El borrado de un usuario deja `uploaded_by` y
    `confirmed_by` a `null` en extractos y movimientos, como exige D16 del Core.
11. **MCP de solo lectura.** Las tres tools leen por el caso de uso con `finance:read`, filtran por
    pertenencia y no devuelven IBAN, clave de conector ni extracción cruda. El cliente OAuth ve solo
    lo que el usuario concede, y desconectar la concesión corta el acceso en la siguiente petición.

## 10. Superficies

Regla de [`client-parity.md`](../../conventions/client-parity.md): cada tarea declara las tres.

### 10.1 Panel (`apps/admin`, `/panel`)

| Pantalla | Qué ofrece |
|---|---|
| **Ajustes → IA** (`/panel/settings/ai`) | Lista de conectores, alta/edición, Probar, estado con fecha, gasto del mes frente al tope, archivar. Nueva sección de ajustes del Core (`settings-sections.ts`, `minRole: admin`) con una página propia, no el editor clave-valor: una lista con ciclo de vida no cabe en `settings`. La sección `security` sigue en `super_admin` |
| **Ajustes del módulo** (`/panel/modules/finance`) | Conector primario y respaldos ordenados, guardar PDF (sí/no), OCR, moneda por defecto, tamaño y páginas máximas |
| **Resumen** (`/panel/finance`) | Cuentas, cuentas bancarias, últimos extractos con estado y checksum, pendientes de revisión |
| **Extractos** (`/panel/finance/statements`) | Listado con estado, periodo, conector/modelo y coste; detalle con checksum, propuestas y reintento/descarte |
| **Revisión** (`/panel/finance/review`) | Bandeja: propuestas agrupadas por comercio, confirmar en bloque, cambiar categoría/atributos/sobre, `beneficiario` y `reembolsable`, «solo este», descartar |
| **Reglas** (`/panel/finance/rules`) | Listado, edición de patrón/categoría, activar/silenciar, borrar (solo manuales), aviso de histórico no reescrito |
| **Informe** (`/panel/finance/report`) | Rango de fechas, gasto por sobre, categoría y beneficiario, coste anual por sobre, bloque de trabajo (por categoría y reembolsable), exportación CSV |
| **Dashboard** | Widget de panel (`finance.metric`): pendientes de revisión y gasto del mes |

### 10.2 App Android (`apps/android`)

| Pantalla | Qué ofrece |
|---|---|
| Módulo (`FinanceScreen`) | Cuentas y cuentas bancarias, extractos con estado, pendientes |
| Subida | Selector de documentos (Storage Access Framework) para PDF/CSV/XLSX, subida multipart, estado en vivo (`uploaded → review`) |
| Revisión | Bandeja con confirmar, cambiar categoría/atributos/sobre, `beneficiario` y `reembolsable`, «solo este», descartar |
| Informe | Rango de fechas, coste por sobre, bloque de trabajo y filtro por beneficiario, solo lectura |
| Widget de portada | `finance.summary`: gasto del mes y pendientes de revisar |

Aviso push `finance.statement_ready` cuando la extracción termina, para quien subió el extracto.

No lleva en v1: administración de conectores, edición de reglas ni ajustes de retención. Es la
misma regla que dejó la administración en el panel (sprint 22). El cambio llega al APK: sube
`versionName`/`versionCode` y su entrada en `Changelog.kt` (español e inglés).

### 10.3 PWA (`/app`)

| Pantalla | Qué ofrece |
|---|---|
| `/app/finance` | Cuentas, extractos, pendientes |
| `/app/finance/upload` | Subida desde el selector de ficheros del navegador |
| `/app/finance/review` | Revisión y confirmación |
| `/app/finance/report` | Informe de solo lectura |

Sin widgets ni FCM (limitación de la PWA, sprint 22). La administración (conectores, reglas,
ajustes) enlaza al panel; no se duplica.

## 11. API v1 y MCP

### 11.1 API

Ruta canónica `/api/v1/ledger` (slug público del módulo), `moduleKey: "finance"`. **Cinco scopes**:
uno de lectura, `finance:read`, para todas las lecturas de la API y las tres tools MCP, y cuatro de
escritura por recurso: `accounts:write`, `statements:write`, `movements:write`, `envelopes:write`.
Así una clave o una concesión MCP de solo lectura se expresa con un único scope y ninguna tool
`read` exige uno de escritura. Envelope de error del ADR 0007; ids en la URL; paginación por cursor
donde hay listas.

| Método | Ruta | Scope | Qué hace |
|---|---|---|---|
| GET | `/accounts` | `finance:read` | Cuentas del llamante y rol |
| POST | `/accounts` | `accounts:write` | Crea cuenta; el llamante es `owner` |
| GET | `/accounts/{id}/bank-accounts` | `finance:read` | Cuentas bancarias |
| POST | `/accounts/{id}/bank-accounts` | `accounts:write` | Alta de cuenta bancaria |
| POST | `/statements` | `statements:write` | Subida multipart; `Idempotency-Key` |
| GET | `/statements` | `finance:read` | Listado con estado y checksum |
| GET | `/statements/{id}` | `finance:read` | Detalle: propuestas, checksum, conector |
| POST | `/statements/{id}/retry` | `statements:write` | Reintento manual (multipart, mismo hash) |
| POST | `/statements/{id}/discard` | `statements:write` | Descarte |
| POST | `/statements/{id}/confirm` | `statements:write` | Confirmar (exige acuse si checksum mal) |
| GET | `/statements/{id}/movements` | `finance:read` | Movimientos del extracto |
| PATCH | `/movements/{id}` | `movements:write` | Clasificación con decisión auditada |
| GET | `/rules` | `finance:read` | Reglas de la cuenta |
| POST | `/rules` | `movements:write` | Alta manual |
| PATCH/DELETE | `/rules/{id}` | `movements:write` | Edición y borrado (solo manuales) |
| GET | `/report` | `finance:read` | `?from&to&group_by=envelope\|category\|beneficiary`; excluye `internal.*` y `trabajo.*` del total personal y devuelve el bloque de trabajo |
| GET | `/envelopes` | `finance:read` | Sobres de la cuenta |
| POST/PATCH | `/envelopes` | `envelopes:write` | Alta y edición de sobres |

- `pnpm check:openapi` es la puerta: toda ruta publicada en `docs/api/openapi.json` y en el DTO de
  la app.
- Escrituras idempotentes con `withIdempotency` (migración 0047); la subida usa el hash del fichero
  como idempotencia natural además de la cabecera.
- Rate limits: subida 10/hora por cuenta; lectura 120/minuto; escritura 60/minuto (heredan el
  límite de la instancia).

### 11.2 MCP

Decidido por el propietario el 2026-12-14 (D2, §16): **solo lectura en v1**. Tres tools, todas
`kind: read`, `audience: user`, `exposure: default` y scope `finance:read`; el techo de instancia es
`mcp_exposed = read`. En el manifest no existe un valor `read` para `exposure` (enum
`default|optional`): el «solo lectura» se declara con `kind: read`, con que ninguna tool exija un
scope de escritura y con la política de instancia.

| Tool | Entrada | Qué responde |
|---|---|---|
| `finance_list_accounts` | — | Las cuentas compartidas y sus cuentas bancarias que el llamante puede ver |
| `finance_list_movements` | `account_id?`, `from`, `to`, `category_key?`, `nature?`, `recurring?`, `cost_type?`, `beneficiary?`, `reimbursable?`, `envelope_id?`, `cursor?` | Movimientos confirmados por cuenta, rango de fechas, categoría, atributo y sobre; paginado por cursor |
| `finance_report` | `from`, `to`, `group_by: category\|envelope\|beneficiary` | Totales por categoría, por sobre o por beneficiario del periodo, con el bloque de trabajo separado: el informe que el propietario quiere preguntarle a un asistente |

- **Sin tools de escritura en v1**: un movimiento nace de una importación, no de un asistente, y el
  banco es el último sitio donde abrir una ruta de escritura antes de que exista la bandeja de
  revisión. Volverá, si se pide, con la bandeja y las reglas ya en producción y con su propia
  decisión escrita.
- Las tres leen por el caso de uso (no por SQL), filtran por pertenencia a la cuenta y no devuelven
  IBAN, clave de conector ni extracción cruda.
- `mcp.description`: «Shared accounts, confirmed bank movements and spending reports.»
  `mcp.questions`: «How much did we spend on fuel this year?», «What does the car cost us per
  year?», «Which category grew the most between two dates?», «How much did we spend per envelope
  last year?», «How much went to the children this year?».
- `docs/mcp.md` documenta las tres y `pnpm mcp:catalogue:check` congela el catálogo.

## 12. Manifest (borrador)

```jsonc
{
  "key": "finance",
  "name": "Ledger",
  "branding": {
    "description": "Shared bank accounts, statement imports, learned rules and yearly cost per envelope.",
    "icon": "assets/icon.svg",
    "color": "indigo"
  },
  "version": "1.0.0",
  "contract": 1,
  "is_public": false,
  "migrations": [
    { "version": "1.0.0", "up": "./sql/001-init.sql", "down": "./sql/001-init.down.sql", "digest": "sha256:0000000000000000000000000000000000000000000000000000000000000000", "down_digest": "sha256:0000000000000000000000000000000000000000000000000000000000000000" },
    { "version": "1.1.0", "up": "./sql/002-statements.sql", "down": "./sql/002-statements.down.sql", "digest": "sha256:0000000000000000000000000000000000000000000000000000000000000000", "down_digest": "sha256:0000000000000000000000000000000000000000000000000000000000000000" },
    { "version": "1.2.0", "up": "./sql/003-rules.sql", "down": "./sql/003-rules.down.sql", "digest": "sha256:0000000000000000000000000000000000000000000000000000000000000000", "down_digest": "sha256:0000000000000000000000000000000000000000000000000000000000000000" }
  ],
  "settings": [
    {
      "category": "finance",
      "label": "Ledger",
      "icon": "wallet",
      "sort_order": 90,
      "settings": [
        { "key": "default_currency", "type": "currency", "default": "EUR", "label": "Default currency", "is_public": false, "is_secret": false, "mcp_access": "read", "sort_order": 10 },
        { "key": "ai_connector", "type": "string", "default": "", "label": "Primary AI connector", "is_public": false, "is_secret": false, "mcp_access": "none", "sort_order": 20 },
        { "key": "ai_fallbacks", "type": "json", "default": [], "label": "Fallback connectors", "is_public": false, "is_secret": false, "mcp_access": "none", "sort_order": 30 },
        { "key": "store_statements", "type": "bool", "default": false, "label": "Store statement files", "is_public": false, "is_secret": false, "mcp_access": "none", "sort_order": 40 },
        { "key": "ocr_enabled", "type": "bool", "default": true, "label": "OCR for scanned PDFs", "is_public": false, "is_secret": false, "mcp_access": "none", "sort_order": 50 },
        { "key": "max_file_mb", "type": "int", "min": 1, "max": 25, "default": 10, "label": "Maximum file size (MB)", "is_public": false, "is_secret": false, "mcp_access": "none", "sort_order": 60 },
        { "key": "max_pages", "type": "int", "min": 1, "max": 200, "default": 60, "label": "Maximum pages per statement", "is_public": false, "is_secret": false, "mcp_access": "none", "sort_order": 70 }
      ]
    }
  ],
  "i18n": ["en", "es", "ca", "it", "fr", "de", "pt", "gl", "eu"],
  "scopes": ["finance:read", "accounts:write", "statements:write", "movements:write", "envelopes:write"],
  "mcp": {
    "description": "Shared accounts, confirmed bank movements and spending reports.",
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
      "name": "finance_list_accounts",
      "kind": "read",
      "description": "List the shared accounts and bank accounts the caller can see.",
      "scopes": ["finance:read"],
      "audience": "user",
      "exposure": "default",
      "examples": ["Which shared accounts can I see?", "What bank accounts do we have?"]
    },
    {
      "name": "finance_list_movements",
      "kind": "read",
      "description": "List confirmed movements for an account, filtered by date range, category, attributes and envelope, paginated by cursor.",
      "scopes": ["finance:read"],
      "audience": "user",
      "exposure": "default",
      "examples": ["How much did we spend on fuel this year?", "Show the supermarket movements from last month."]
    },
    {
      "name": "finance_report",
      "kind": "read",
      "description": "Totals by category, envelope or beneficiary for a period, with work spending reported separately.",
      "scopes": ["finance:read"],
      "audience": "user",
      "exposure": "default",
      "examples": ["What does the car cost us per year?", "How much did we spend per envelope last year?", "How much went to the children this year?"]
    }
  ],
  "admin_pages": [
    { "route": "overview", "label": "Finance overview", "icon": "wallet", "group": "module", "role": "admin" },
    { "route": "statements", "label": "Statements", "icon": "box", "group": "module", "role": "admin" },
    { "route": "review", "label": "Review", "icon": "check", "group": "module", "role": "admin" },
    { "route": "rules", "label": "Rules", "icon": "tag", "group": "module", "role": "admin" },
    { "route": "report", "label": "Report", "icon": "chart", "group": "module", "role": "admin" }
  ],
  "admin_screens": [
    { "key": "finance", "title": "Finance", "api_route": "/api/v1/ledger/accounts" }
  ],
  "dashboard_widgets": [
    { "key": "finance.summary", "type": "summary", "surface": "app", "title": "Spending", "icon": "wallet", "order": 10, "data_fn": "widget_summary" },
    { "key": "finance.metric", "type": "metric", "surface": "panel", "title": "Pending review", "icon": "check", "order": 10, "data_fn": "widget_pending" }
  ],
  "app_actions": [
    { "key": "finance_upload", "label": "Upload statement", "icon": "add", "screen": "finance_upload" }
  ],
  "events": [
    { "type": "finance.statement_ready", "target": "user", "notify": ["push"] }
  ],
  "jobs": [
    { "key": "purge_raw", "schedule": "10 3 * * *", "fn": "job_purge_raw", "timeout_seconds": 60 }
  ],
  "docs": {
    "readme": "README.md",
    "api": "docs/api.md",
    "mcp": "docs/mcp.md",
    "settings": "docs/settings.md",
    "events": "docs/events.md"
  }
}
```

Las tres `mcp_tools` son `read` y comparten `finance:read` (D2, §16): ninguna exige un scope de
escritura ni toca datos. `contract: 1` y los `digest`/`down_digest` de cada migración se rellenan al
implementar. `finance.default_currency` es el valor inicial de una cuenta nueva, no una conversión.
`demo` (`seed_fn`/`clear_fn`) se añade en la tarea de cierre si el módulo entra en la demo de la
instancia.

## 13. i18n

- **Nueve locales** (`en, es, ca, it, fr, de, pt, gl, eu`), `en` siempre.
- Las etiquetas del catálogo (§5.1) son contenido del módulo: `packages/finance/locales/<locale>.json`
  con el texto inglés como clave. El instalador las copia a `public.translations` con
  `source = 'module:finance'`.
- Los textos de interfaz (bandeja, estados, errores, ajustes) van al catálogo general
  `packages/i18n/catalog.en.json` y a sus ocho traducciones; `pnpm i18n:scan` y `pnpm i18n:check` son
  la puerta. Ningún literal inglés en JSX.
- Los mensajes de error nuevos usan `code` + mensaje inglés por defecto (ADR 0007) y traducción en
  los nueve.
- Los importes y fechas se formatean con los helpers de ADR 0008 en el idioma de la petición.

## 14. Pruebas y criterios de aceptación

### 14.1 Pruebas

| Nivel | Qué |
|---|---|
| Dominio (90/80) | Normalización, prioridad de reglas, confianza, checksum, deduplicación, redondeo de coste, dominios de los cinco atributos |
| Puertas (85/75) | zod de la subida y del `PATCH`, autorización por scope, envelope sin fugas |
| RLS | Suite por tabla: una cuenta no ve ni escribe lo de otra; `viewer` no escribe |
| Catálogo | 14 grupos × 56 hojas × 9 locales: la semilla, los `locales/*.json` y el test que cuenta coinciden |
| Parser | Fixtures anonimizados de CSV (`,`/`;`, decimal, BOM), XLSX y PDF con capa de texto |
| IA | JSON grabado válido e inválido; sin llamadas reales en CI; una prueba manual con extracto redactado |
| Coste/tope | Dobles de proveedor: 402 cae al respaldo; tope bloquea antes de llamar; sin bucles |
| E2E | Subir → revisar → confirmar → informe; reimportar el mismo mes no cambia cifras |
| Migraciones | `up` y `down`, instalación/desinstalación y digests |

### 14.2 Criterios de aceptación del sprint

1. Reimportar el mismo mes deja el mismo número de movimientos y el mismo informe.
2. Un extracto con descuadre se ve como incompleto y no se confirma sin acuse.
3. Confirmar un comercio nuevo crea una regla y la siguiente importación no llama a la IA.
4. Un conector sin saldo cae al siguiente y queda marcado con fecha; el gasto del mes respeta el tope.
5. El informe por sobre cuadra con los movimientos confirmados, excluye `internal.*` y `trabajo.*`
   del total personal y muestra el trabajo aparte; agrupado por `beneficiary` responde «cuánto fue a
   los hijos».
6. La clave del conector no aparece en ninguna respuesta, log ni volcado.
7. Panel, app y PWA ofrecen subir y revisar; las tres cadenas existen en los nueve idiomas.
8. `pnpm lint`, `pnpm tsc`, `pnpm test`, build del admin, `:app:testDebugUnitTest`, `i18n:check`,
   `check:openapi` y `check:ai-docs` en verde, y `scripts/verify-local.sh` ejecutado.
9. Auditoría de seguridad (OWASP) sin hallazgos altos abiertos.
10. El manifest declara **cinco scopes** y **tres tools MCP `read`** con `finance:read`; ninguna
    tool exige un scope de escritura y el snapshot del catálogo pasa.
11. El catálogo siembra **14 grupos y 56 hojas**; el informe personal excluye `trabajo.*` y se puede
    agrupar por `beneficiary`; `otros.varios` no se confunde con «sin clasificar».

## 15. Desglose de tareas

Cada tarea es pequeña, ordenada y con su aceptación. La columna «Superficies» dice qué toca de
panel / app / PWA; `—` es «no cambia», nunca silencio.

| # | Tarea | Depende de | Superficies (panel / app / PWA) | Aceptación |
|---|---|---|---|---|
| 01 | Core: `ai_connectors` + `ai_usage` (0051), cifrado y API de administración | — | Panel: Ajustes → IA · App/PWA: — | Alta/edición/probar/archivar; la clave no sale; gasto por mes; archivar en uso avisa |
| 02 | Core: gateway de IA, adaptadores, fallback, 401/402/429 y tope | 01 | — | Con dos conectores falsos, 402 cae al segundo y se registra; tope agotado = sin llamada |
| 03 | Manifest, paquete, migración 1.0.0, catálogo sembrado (14 grupos × 56 hojas), cinco atributos, RLS y locales | 01 | Panel: resumen · App: pantalla del módulo · PWA: `/app/finance` | Instalar/activar/desinstalar limpio; aislamiento entre cuentas; 56 hojas × 9 idiomas y el test que cuenta coincide |
| 04 | Importación determinista y máquina de estados (1.1.0) | 03 | Las tres: subida | Reimportar el mismo mes = 0 nuevos; CSV corrupto = `failed` con código |
| 05 | PDF: capa de texto, OCR, extracción IA, esquema zod, retención | 02, 04 | Las tres: subida | Fixture extrae; categoría desconocida deja `null` (sin clasificar); el job purga la extracción |
| 06 | Motor de reglas: normalización, prioridad, excepciones por importe (1.2.0) | 05 | — | Tabla de prioridad en verde; la segunda importación no llama a la IA |
| 07 | Confirmación, override, cambio de categoría, `beneficiario`/`reembolsable` y auditoría | 06 | Panel/app/PWA: bandeja | Confirmar crea regla idempotente con los cinco atributos; «solo este» no la toca; cada cambio deja decisión |
| 08 | Bandeja de revisión del panel | 07 | Panel | 20 propuestas en una acción; el descarte no crea regla; el checksum mal se avisa |
| 09 | Panel: cuentas, extractos, reglas, ajustes del módulo y widget | 08 | Panel | Cada ruta abre con sesión; primario y respaldos se guardan y se aplican |
| 10 | Informe por sobre, categoría, beneficiario y año, bloque de trabajo y CSV | 09 | Panel; app y PWA consumo | Cuadra con confirmados; excluye internos y trabajo del total personal; CSV con las mismas cifras |
| 11 | API `/api/v1/ledger`, scopes, filtros por atributo, idempotencia y OpenAPI | 10 | App y PWA lo consumen | `check:openapi` verde; escritura repetida no duplica; envelope ADR 0007 |
| 12 | App Android: módulo, subida, revisión, informe y widget | 11 | App | APK con changelog; subir un PDF deja el extracto en `review` |
| 13 | PWA: subida, revisión e informe | 11 | PWA | Mismo flujo que la app sin widgets ni FCM |
| 14 | MCP de solo lectura: `finance_list_accounts`, `finance_list_movements` y `finance_report` + `docs/mcp.md` + catálogo | 11 | — (MCP) | Las tres responden con `finance:read`; ninguna tool `write`; el snapshot del catálogo pasa |
| 15 | Landing, docs del paquete, demo y auditoría de seguridad | todas | Panel: docs del módulo · App/PWA: — · landing pública | La landing solo afirma lo entregado; auditoría sin altos abiertos; `verify-local.sh` |

## 16. Decisiones abiertas para el propietario

Queda **D1** abierta. **D2 ya está resuelta por el propietario** (2026-12-14) y no se vuelve a
abrir: MCP solo lectura, tres tools, `audience: user`, `kind: read`, scope `finance:read` y sin
escritura en v1 (§11.2). Ninguna decisión abierta bloquea la aprobación del diseño; **D1 sí bloquea
la tarea 03**, porque la `key` se fija en la primera migración.

| # | Decisión | Recomendación |
|---|---|---|
| **D1** | Nombre público, `key` y slug de API del módulo | `key: "finance"` (técnica, ya usada aquí), nombre público **Ledger**, slug `/api/v1/ledger`, panel `/panel/finance`, ajustes `finance.*`. Se decide antes de la primera migración: la `key` no se renombra sin migración |
| **D3** | OCR de PDF escaneados | Sin OCR local en v1: si no hay capa de texto y el conector no lee PDF, `pdf_requires_vision` con un mensaje claro. Añadir OCR cuando aparezca un extracto escaneado real |
| **D4** | Quién puede importar en una cuenta | Cualquier `owner` o `member`; `viewer` solo lee. El extracto es de la cuenta, no de quien lo sube |
| **D5** | Sobres anidados | Planos en v1; el catálogo ya da los dos niveles. Anidar sobres duplica la clasificación |
| **D6** | Categorías de ingreso | Sí, el bloque `income.*` entra desde el primer día; el informe separa gasto e ingreso |
| **D7** | Cómo se muestran los traspasos | Excluidos del gasto por defecto (`internal.*`), con una línea «traspasos» aparte para no falsear el total |
| **D8** | Retenciones | Extracción cruda 30 días (constante del job); PDF guardado 90 días si se activa; `ai_usage` 13 meses con poda en cada inserción. Fijas en v1; cambiarlas es una migración |
| **D9** | Proveedores de v1 | Compatible OpenAI, Gemini y OpenCode Console; el último como recomendado por retención cero. Un proveedor nuevo es un adaptador, no una migración |
| **D10** | Moneda del tope | La moneda de facturación del conector, sin conversión en v1; el panel avisa si dos conectores facturan en monedas distintas |
| **D11** | Perfil de columnas por banco | Guardado por cuenta bancaria (`import_profile`), confirmado una vez; editable sin reinterpretar el pasado |
| **D12** | PDF con contraseña | Rechazo en v1 con `pdf_encrypted` y la instrucción de exportarlo sin contraseña |
| **D13** | Guardar el PDF | Por defecto **no** (decisión 10). Activarlo es una acción explícita del propietario de la cuenta, con bucket privado y caducidad |
| **D14** | Alcance del demo | Sembrar dos extractos ficticios y sus movimientos en la demo de la instancia, como OweNo, en la tarea de cierre |
