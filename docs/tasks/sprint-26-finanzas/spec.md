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
   rechazadas a propósito. El catálogo cerrado tiene **56 hojas en 13 grupos** (§5.1).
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
| `base_currency` | char(3) | not null, `~ '^[A-Z]{3}$'`; el servicio exige que esté habilitada en la instancia (ADR 0008) |
| `store_statements` | bool | not null default false; el dueño lo enciende y solo si la instancia lo permite (§4.8) |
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

**`category_groups`** — los 13 grupos del catálogo, sembrados por migración.

| Columna | Tipo | Reglas |
|---|---|---|
| `key` | text | pk, `~ '^[a-z_]+$'` (`vehicle`), sin punto |
| `label` | text | not null; **texto inglés**, clave del i18n del módulo |
| `sort_order` | int | not null, único |

**`categories`** — las 56 hojas del catálogo, sembradas por migración (no editables).

| Columna | Tipo | Reglas |
|---|---|---|
| `key` | text | pk, `~ '^[a-z_]+\.[a-z_]+$'` (`vehicle.fuel`), siempre con punto |
| `group_key` | text | not null, `references category_groups(key) on delete restrict` |
| `label` | text | not null; **texto inglés**, clave del i18n del módulo |
| `direction` | text | not null, `check in ('expense','income','internal')` |
| `sort_order` | int | not null |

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

**`statements`** — el extracto subido y su estado.

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk |
| `account_id` | uuid | not null, `references accounts on delete cascade` |
| `bank_account_id` | uuid | not null, `references bank_accounts on delete cascade` |
| `uploaded_by` | uuid | `references public.profiles(id) on delete set null` |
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
| `checksum_acknowledged_by` | uuid | `references public.profiles(id) on delete set null` |
| `checksum_ack_reason` | text | null, `check in ('mismatch','unverifiable')` |
| `ai_connector_id` | uuid | null, sin FK (§4.1) |
| `ai_model` | text | null |
| `ai_prompt_version` | text | null (`finance.extract.v1`) |
| `ai_cost_micros` | bigint | null |
| `processing_started_at` | timestamptz | null; reclamo de la extracción (§6.2) |
| `skipped_movements` | int | not null default 0; filas que ya existían por deduplicación |
| `stored_path` | text | null; solo si la cuenta pidió guardar el PDF |
| `stored_purged_at` | timestamptz | null |
| `attempt` | int | not null default 0, `between 0 and 2` (tres intentos en total) |
| `failure_code` | text | null, dominio de §6.5 |
| `failure_detail` | text | null, 1..200, **sin contenido del extracto** |
| `created_at`, `updated_at` | timestamptz | not null |
| `confirmed_at`, `discarded_at` | timestamptz | null |

Índice único parcial `(bank_account_id, file_sha256) where state <> 'discarded'`: el mismo fichero
no entra dos veces, pero descartarlo permite volver a subirlo.
`check (state <> 'confirmed' or checksum_ok is true or checksum_acknowledged_at is not null)`.
`check (checksum_ack_reason is null or checksum_acknowledged_at is not null)`.
`check (checksum_ack_reason is distinct from 'mismatch' or checksum_ok is false)`.
`check (checksum_ack_reason is distinct from 'unverifiable' or checksum_ok is null)`.

La extracción cruda **no vive aquí**: un `select` de miembro sobre `statements` no debe poder leer
el JSON completo del banco. Vive en `statement_extractions`, solo para el servidor (§4.5, §9).

**`statement_extractions`** — la respuesta cruda del extractor, para depurar y caducar.

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk |
| `statement_id` | uuid | not null, `references statements on delete cascade`, unique |
| `payload` | jsonb | not null |
| `prompt_version` | text | not null |
| `created_at` | timestamptz | not null default `now()` |

RLS activada **sin política** (nadie autenticado la lee) y solo `service_role` la toca; el detalle
del extracto y las tools MCP nunca la devuelven. El job `purge_raw` **borra la fila** a los 30 días
(no hay columna de purga que pueda quedar a medias).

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
| `normalized_concept` | text | not null, 1..160; token del motor de reglas (§7.1) |
| `dedupe_concept` | text | not null, 1..300; normalización **estable** para deduplicar (§6.3) |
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
| `confirmed_by` | uuid | `references public.profiles(id) on delete set null` |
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
| `created_by` | uuid | `references public.profiles(id) on delete set null` |
| `created_at`, `updated_at` | timestamptz | not null |

`unique nulls not distinct (account_id, bank_account_id, pattern, match, amount_minor)`: confirmar
dos veces el mismo comercio actualiza una regla, no crea dos.

**`movement_decisions`** — la auditoría de cada decisión de la bandeja.

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk |
| `movement_id` | uuid | not null, `references movements on delete cascade` |
| `account_id` | uuid | not null, `references accounts on delete cascade` |
| `actor_id` | uuid | `references public.profiles(id) on delete set null` |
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
   `category_key = null` y el panel lo llama «sin clasificar»; el grupo `otros` (`otros.varios` y
   `otros.donaciones`) son categorías elegidas a propósito y nunca significan «pendiente».
5. La suma de los movimientos confirmados de un extracto confirmado solo puede diferir del checksum
   si hay acuse explícito (`checksum_acknowledged_at`, §6.4).
6. Una cuenta conserva siempre un `owner` **efectivo** (con `user_id` no nulo) en las operaciones de
   la API; quitar o degradar al último se rechaza. Si el borrado de un usuario la deja sin owner, la
   cuenta queda `orphaned` en solo lectura hasta que un `super_admin` asigne uno (§4.10).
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
| `categories (group_key, sort_order)` | catálogo por grupo |
| `movement_decisions (movement_id, created_at desc)` | historial de una decisión |
| `member_events (account_id, created_at desc)` | historial de miembros |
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
| `member_events` | misma pertenencia | Solo `service_role` (lo escribe el caso de uso) |
| `category_groups`, `categories` | `using (true)` | Nadie: solo instalador |
| `statement_extractions` | **sin política** (0 filas) | Solo `service_role` |

**Cada tabla del módulo habilita RLS en su migración**, sin excepción:

```sql
alter table module_finance.accounts enable row level security;
-- … una por tabla, incluidas las globales y las de servidor …
```

El instalador concede DML a `authenticated` en todas las tablas del esquema (regla del Core), así
que la protección **es la RLS**, no la ausencia de `grant`: una tabla con RLS y sin política no
devuelve filas, y una con política filtra por la vista. `statement_extractions` se queda sin
política a propósito: ni el dueño de la cuenta lee el JSON crudo del banco.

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

**`ai_connectors`** — la lista de Ajustes → IA.

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk |
| `name` | text | not null, 1..80, unique (por instancia) |
| `provider` | text | not null, `check in ('openai','gemini','opencode_console')` |
| `model` | text | not null, 1..120 |
| `api_key_encrypted` | text | not null, formato `v1:<iv>:<tag>:<ciphertext>` de `packages/core/src/crypto.ts` |
| `api_key_last4` | char(4) | not null; lo único que devuelve la API |
| `key_status` | text | not null default `'ok'`, `check in ('ok','unreadable')`; `unreadable` si la clave no descifra (§8.5) |
| `status` | text | not null default `'active'`, `check in ('active','no_balance','error')` |
| `status_changed_at` | timestamptz | null |
| `last_test_at` | timestamptz | null |
| `last_test_ok` | boolean | null |
| `last_test_error` | text | null, 1..120, sin cuerpo de respuesta |
| `input_price_micros_per_mtok` | int | not null, `>= 0` |
| `output_price_micros_per_mtok` | int | not null, `>= 0` |
| `max_input_tokens` | int | not null, `>= 1000`, default 32000; presupuesto de entrada por llamada |
| `max_output_tokens` | int | not null, `>= 100`, default 8000; se envía al proveedor |
| `monthly_cap_micros` | bigint | null = sin tope; en la moneda del conector |
| `billing_currency` | char(3) | not null default `'EUR'` |
| `zero_retention_confirmed_at` | timestamptz | null |
| `zero_retention_confirmed_by` | uuid | `references public.profiles(id) on delete set null` |
| `sort_order` | int | not null default 0 |
| `archived_at` | timestamptz | null; **archivar es el borrado** |
| `created_by` | uuid | `references public.profiles(id) on delete set null` |
| `created_at`, `updated_at` | timestamptz | not null |

**Sin `base_url` y sin proveedor genérico en v1.** Cada proveedor tiene su host fijo en el código
(`openai`, `gemini`, `opencode_console`), así que no hay URL que un administrador pueda apuntar a
`169.254.169.254`, a `localhost` o a un host propio para exfiltrar el extracto y la clave. Un
proveedor compatible genérico exige antes una allowlist de hosts, bloqueo de rangos privados y
`https` obligatorio, y sería una decisión aparte (D9).

El archivado es ortogonal al estado: un conector archivado nunca se elige (la lista de selección
filtra `archived_at is null`) y conserva su gasto. Los precios los teclea el administrador al
crear el conector (prefijados desde la lista del proveedor); no se codifican en el producto.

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
| `module_key` | text | not null (`finance`) |
| `operation` | text | not null (`extract_statement`) |
| `ref_kind`, `ref_id` | text, uuid | null; a qué apunta (extracto) |
| `input_tokens`, `output_tokens` | int | not null default 0 |
| `estimated_micros` | bigint | not null default 0; **cota superior** usada para el tope (§8.5) |
| `cost_micros` | bigint | not null default 0 |
| `outcome` | text | not null, `check in ('ok','error','quota','rate_limited','cap_blocked')` |
| `created_at` | timestamptz | not null default `now()` |

Índice `(connector_id, created_at desc)` para el gasto del mes. Retención de 13 meses **por poda
perezosa en cada inserción** (rango sobre `created_at`), como hacen 0047 y 0050 en vez de un cron:
el Core no tiene despachador de trabajos propio y no se le inventa uno. RLS activada **sin
política**; `revoke all` a `anon`/`authenticated`, `grant all` a `service_role`, como
0047/0049/0050. La API de administración nunca devuelve la clave, solo `last4`.

### 4.8 Almacenamiento del PDF (opcional, en dos llaves)

Guardar el extracto exige **dos síes**: el de la instancia y el del dueño de la cuenta.

- `finance.allow_statement_storage` (ajuste del módulo, admin, por defecto **`false`**): si está
  apagado, ninguna cuenta guarda ficheros aunque lo pida.
- `accounts.store_statements` (por cuenta, por defecto **`false`**, lo enciende un `owner`): con el
  permiso de instancia, la cuenta decide si conserva sus PDF.
- Con ambos encendidos, el bucket privado `finance-statements` (creado en 0051,
  `on conflict do nothing`) guarda `account/<account_id>/statement/<statement_id>.<ext>`; las URLs
  firmadas duran 60 s. El borrado de objetos lo hace el **servicio** con la API de Storage (nunca
  SQL: un job de módulo no alcanza `storage`), al listar o abrir el extracto y al cerrar la cuenta,
  a los **90 días** (constante, no ajuste). El `down` **no** borra ficheros: desinstalar con objetos
  pendientes se rechaza hasta que el servicio los purga, y el runbook de desinstalación lo dice.
- El bucket es privado, sin política pública; solo el servidor firma.

### 4.9 Auditoría de las escrituras de administración

Los conectores y la configuración del módulo son administración de instancia, así que **cada
escritura deja fila en `public.admin_actions`** (0050) con el puerto de `api/admin-actions.ts`:
`ai_connector.create`, `ai_connector.update`, `ai_connector.test`, `ai_connector.archive`, y
`module_settings.update` cuando cambia `finance.*`. `actor_kind`/`actor_id` son la sesión, `via`
`panel` o `api`, `target_kind` `ai_connector` y `payload_hash` el sha256 del cuerpo canónico; el
payload no se guarda. Un fallo de la llamada de prueba se audita con `outcome = 'failed'` y
`error_code` del dominio, nunca con el cuerpo del proveedor.

### 4.10 Miembros, roles y altas de una cuenta

Una cuenta compartida no sirve sin poder meter y sacar personas. v1 lo resuelve con dos caminos y
sin inventar correo propio:

1. **La persona ya tiene cuenta en la instancia.** El `owner` la añade por email desde el panel; el
   servicio resuelve el perfil con el directorio del Core y crea la membresía `active` con el rol
   elegido. La respuesta es genérica («si esa persona tiene cuenta, ya forma parte») para no revelar
   qué emails existen.
2. **La persona no tiene cuenta.** No la crea el módulo: un `admin`/`super_admin` usa la invitación
   del Core que ya existe (`/panel/invitations`) con el módulo `finance`, y el correo es la plantilla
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
  `POST /api/v1/ledger/accounts/{id}/owner` (auditado). No hay hook ni proceso oculto: el estado se
  deriva de la propia tabla y el panel lo muestra.
- Cada alta, cambio de rol, baja y asignación de owner deja fila en `member_events`
  (`account_id`, `member_id`, `action`, `actor_id`, `created_at`) para poder responder «quién me
  quitó de la cuenta».
- Superficies: el **panel** (admin) lista y gestiona cualquier cuenta; la **app y la PWA**
  gestionan miembros cuando el llamante es `owner` (añadir por email, rol, baja, salir), porque un
  `owner` de familia no tiene por qué ser administrador de la instancia. Todos los clientes listan
  miembros; la diferencia está escrita, no olvidada.

## 5. Catálogo de categorías y atributos

### 5.1 Catálogo cerrado de dos niveles (56 hojas)

La migración `1.0.0` siembra los grupos (`category_groups`: `key`, `label`, `sort_order`) y las hojas
(`categories`: `key`, `group_key`, `direction`, `sort_order`, `label`) con el **texto inglés** como
clave del i18n del módulo. Las etiquetas de los nueve idiomas viven en
`packages/finance/locales/<locale>.json` con el texto inglés como clave, tal como exige el sistema
de módulos. Las tablas siguientes son el contenido exacto de esos ficheros: **13 grupos y 56 hojas**.

**Grupos (13).**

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
| `otros` | Other | Otros | Altres | Altro | Autres | Sonstiges | Outros | Outros | Besteak |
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
| `otros.donaciones` | Donations | Donaciones | Donacions | Donazioni | Dons | Spenden | Doações | Doazóns | Dohaintzak |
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
- **`otros` no es «sin clasificar».** Un movimiento esperando en la bandeja está `proposed`
  con `category_key = null` y el panel lo llama «sin clasificar»; no hay categoría para eso.
  El grupo `otros` tiene **dos hojas que alguien elige a propósito**: `otros.varios` (un gasto real
  que no encaja en ninguna otra) y `otros.donaciones` (donaciones). Ninguna de las dos significa
  «pendiente» y ambas cuentan en el informe personal como cualquier otra categoría.
- **`trabajo.*` es gasto de trabajo, no personal.** Su razón de existir es quedar fuera del informe
  personal y estar listo para un asesor: se informa en su propio bloque, junto con lo reembolsable
  (§6.7). Un gasto de trabajo adelantado se marca `reembolsable = yes` y su devolución llega como
  `income.refund`.

**Semillas y tests que cuentan.** La migración `1.0.0` siembra **13 filas en `category_groups` y
56 en `categories`**; el test del catálogo (en el paquete y en la suite de base de datos, al
implementar) cuenta 13 y 56 y falla si una clave falta, sobra o no tiene etiqueta en los nueve
locales. `locales/<locale>.json` tendrá 56 claves de hoja y 13 de grupo.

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
`checked → review | discarded`, `review → confirmed | discarded`, `failed → uploaded` (reintento
con el mismo fichero) y `* → discarded`. Ninguna otra. El caso de uso las implementa con un
`UPDATE … WHERE state = <esperado>` para que dos pestañas no pisen.

**Descartar y volver a subir (sin estado zombi).** Descartar está permitido desde `checked`,
`review` y `failed`, y se **rechaza si algún movimiento del extracto está confirmado**
(`conflict`, `details.reason = 'statement_has_confirmed_movements'`). Al descartar se borran sus
movimientos `proposed` —liberando sus claves de deduplicación— y la fila del extracto se queda como
auditoría (`state='discarded'`). El índice único excluye `discarded`, así que **volver a subir el
mismo fichero crea un extracto nuevo** y no choca con nada. No hay `reopen` de un extracto
descartado: el reintento es volver a subirlo; el `reopen` existe para un **movimiento** descartado
dentro de un extracto vivo (§11.1).

Un movimiento, dentro de esos estados, es `proposed`, `confirmed` o `discarded`. **«Sin clasificar»
no es un estado ni una categoría**: es un movimiento `proposed` con `category_key = null`, el que
espera en la bandeja; el panel lo pinta así y no cuenta en ningún informe. El grupo `otros` tiene
dos categorías elegidas a propósito, `otros.varios` y `otros.donaciones`, y ninguna de las dos
significa «sin clasificar» (§5.1).

### 6.2 Flujo

**v1 es síncrono, con reclamo y una sola transacción de datos.** No hay worker ni cola: el extracto
se procesa en la petición de subida (límite de plataforma 60 s; `maxDuration = 60`). Si en el futuro
se quiere asíncrono, necesita un worker de verdad y una decisión aparte.

1. **Subida y reclamo.** `POST /api/v1/ledger/statements` (multipart, ≤ `finance.max_file_mb` =
   10 MB). Se calcula `file_sha256` antes de tocar el fichero. Si ya existe uno no descartado en esa
   cuenta bancaria → `409 conflict` con `details.reason = 'duplicate_file'` y su `id`; el cliente lo
   abre. Si no, se inserta la fila `uploaded` con `processing_started_at = now()`; ese `UPDATE …
   WHERE state='uploaded'` es el reclamo: una segunda petición con el mismo hash choca con el índice
   y no procesa dos veces. Un proceso muerto deja `uploaded` con `processing_started_at` viejo
   (> 5 min) y el reintento lo toma.
2. **Detección.** MIME declarado + firma del fichero (magic bytes). PDF, CSV, XLSX; ZIP sin
   `xl/` es un rechazo. Un PDF cifrado con contraseña → `failed` con `pdf_encrypted` (D12).
3. **Parseo.** CSV/XLSX: determinista (§6.6). PDF: capa de texto; si no hay → OCR del conector si
   puede; si no → `failed` con `pdf_requires_vision`. La IA devuelve JSON validado con zod (§8).
   La llamada al proveedor ocurre **fuera** de la transacción de datos.
4. **Persistencia de propuestas y checksum, en una transacción.** Tras validar la respuesta, una
   sola transacción inserta los movimientos (`ON CONFLICT (bank_account_id, dedupe_key, occurrence)
   DO NOTHING`), cuenta `skipped_movements`, guarda `checksum`/`checksum_ok` y pasa a `review`. Si
   cualquier paso falla, **rollback**: no hay importación parcial; la fila se queda `uploaded` y el
   error se anota en un `UPDATE` aparte (`failed` o reintento).
5. **Bandeja.** El estado pasa a `review` con el recuento de propuestas y el aviso de checksum si
   toca. Se encola `finance.statement_ready` (target `user`, solo push) para quien subió el
   extracto: en la app, la extracción de un PDF termina sin que el usuario esté mirando.

### 6.3 Deduplicación (decisión 4)

- **Fichero:** índice único parcial `(bank_account_id, file_sha256)`; descartar libera el hash.
- **Movimiento:** `dedupe_key = sha256("<bank_account_id>|<occurred_on>|<amount_minor>|
  <dedupe_concept>")` y `occurrence` = ordinal 1..n de tuplas idénticas **dentro del extracto**. Dos
  cafés iguales el mismo día son `occurrence` 1 y 2; reimportar el mismo mes reproduce los mismos
  ordinales y todo colisiona.
- `dedupe_concept` es una normalización **estable y versionless**: recorta, pasa a minúsculas y
  colapsa espacios sobre el concepto original. **No** es el token del motor de reglas
  (`normalized_concept`, con su `normalization_version`): si la clave llevara la versión, subir el
  normalizador duplicaría los solapados. Cambiar el normalizador de reglas no altera esta clave.
- Las filas que ya existían se cuentan en `statements.skipped_movements`; el detalle del extracto
  muestra «N ya estaban».
- Cubre también extractos solapados (uno del 1 al 15 y otro del 1 al 30): lo ya visto no entra.
- Un movimiento descartado **dentro de un extracto vivo** sí bloquea su clave: no reaparece en la
  siguiente importación sin `reopen` (movimiento, §11.1). Descartar el extracto entero borra sus
  propuestas y libera las claves (§6.1).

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

- **Tres estados y su confirmación.**
  - `checksum_ok = true`: todo cuadra; se confirma sin acuse.
  - `checksum_ok = false`: algo no cuadra; el extracto sigue a revisión, se pinta como incompleto y
    confirmarlo exige `checksum_acknowledged_at` + `checksum_ack_reason = 'mismatch'` (casilla «he
    revisado la diferencia»), con quién y cuándo. La confianza de esos movimientos es `low`.
  - `checksum_ok = null`: el banco no da saldos ni totales; se puede revisar, la confianza tope es
    `medium`, y confirmar exige el mismo acuse con `checksum_ack_reason = 'unverifiable'` («el
    banco no permite verificar»). Sin acuse no hay confirmación: el CHECK y el texto dicen lo mismo.
- El checksum **nunca** descarta movimientos: señala. Es la diferencia entre «no lo he leído», «no
  puedo comprobarlo» y «el banco y yo no coincidimos».

### 6.5 Fallos y reintento

Códigos de `failure_code`: `file_too_large`, `unsupported_format`, `file_corrupt`,
`pdf_encrypted`, `pdf_no_text`, `pdf_requires_vision`, `ocr_failed`, `parser_error`,
`period_unreadable`, `currency_mismatch`, `no_movements`, `ai_unavailable`, `ai_key_unavailable`,
`ai_invalid_output`, `ai_cap_exceeded`, `statement_too_large_for_connector`.

| Fallo | Reintento |
|---|---|
| `file_corrupt`, `pdf_no_text`, `parser_error` | Reintento manual: `POST /statements/{id}/retry` con el fichero otra vez (mismo hash), **tres intentos en total** (`attempt` 0, 1, 2); nunca automático |
| `ai_unavailable`, `ai_key_unavailable`, `ai_cap_exceeded` | Reintento manual cuando el conector vuelva, la clave se arregle o el tope se reinicie; también re-subiendo el fichero, porque por defecto no se guarda (§9). Sin bytes no hay reintento |
| `ai_invalid_output` | Reintento manual una vez por versión de prompt; si repite, el código queda como evidencia |
| `pdf_encrypted`, `currency_mismatch`, `unsupported_format`, `statement_too_large_for_connector` | No se reintenta: el usuario corrige el fichero, la cuenta o el límite del conector |
| `no_movements` | No se reintenta sin cambiar de fichero; se descarta |

Ningún reintento borra la traza: `attempt` sube, `failure_code` se sustituye y se añade una línea al
log de la aplicación con `request_id` y `statement_id`, **nunca** con el contenido del extracto. No
hay reintentos automáticos en bucle: un fallo de proveedor espera a una acción humana o al siguiente
importe. El índice único del fichero **no** excluye `failed`: volver a subir el mismo fichero devuelve
el extracto existente (`409 conflict`, `details.reason = 'duplicate_file'`) y el reintento se hace
sobre él. Agotados los tres intentos, el extracto queda `failed` y solo se descarta.

**Códigos de fallo y códigos de API son cosas distintas.** `failure_code` es el dominio del extracto
(columna de `statements`); la API solo devuelve los `code` cerrados de ADR 0007
(`validation_failed`, `conflict`, `not_found`, `insufficient_scope`, `rate_limited`, …). Un duplicado
es `409 conflict` con `details.reason = 'duplicate_file'`; una moneda distinta es
`validation_failed` (400) con `details.reason = 'currency_mismatch'` (o `currency_not_enabled` si la
divisa no está habilitada en la instancia). No se inventan códigos en el envelope.

### 6.6 Parsers deterministas (CSV/XLSX)

- CSV: detección de BOM, delimitador (`,` `;` tabulación) y codificación (UTF-8, UTF-8 con BOM,
  Windows-1252); cabecera obligatoria. Sin cabecera → `parser_error` con la pista de mapear a mano.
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
    "skip_rows": 0
  }
  ```
  `amount_sign`: `signed` (una columna con signo) o `debit_credit` (dos columnas: `debit_column` y
  `credit_column`; el importe sale negativo de la de débito y positivo de la de crédito). Con
  `debit_credit`, `amount_column` es null y el perfil se rechaza si faltan las dos. El perfil se
  detecta al vuelo y se propone; el usuario lo confirma una vez y se guarda. Cambiarlo no
  reinterpreta importaciones pasadas.
- **Dependencias del parseo (tarea 05).** CSV con parser propio (nada de dependencias para separar
  comas y comillas); XLSX con una librería de hoja de cálculo; PDF con un extractor de capa de
  texto; OCR **solo** a través del proveedor de IA. Cada dependencia se elige en la tarea con su
  licencia y su peso en el bundle comprobados (política de dependencias del repo), y se justifica en
  el PR; ninguna toca la red por su cuenta más allá del proveedor elegido.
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
`ADEUDO SEGURO MAPFRE POLIZA 88213` → `seguro mapfre poliza` (se quitan `adeudo` y el número;
`seguro` y `poliza` se quedan porque describen el recibo).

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
en `statement_extractions` (tabla de servidor, §4.2) para depurar y el job `purge_raw` lo borra a los
30 días; nunca se sirve a un cliente.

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

- Ajustes → IA lista los conectores con `provider`, `model`, `api_key_last4`, `key_status`,
  `status`, `status_changed_at`, `last_test_at` y el gasto del mes frente al tope. Crear, editar,
  **Probar** y **Archivar** por `/api/v1/settings/ai/connectors` (§11.3). Probar hace una llamada
  mínima (un prompt de 8 tokens) y guarda `last_test_ok`/`last_test_error` sin cuerpo de respuesta.
- Los proveedores de v1 tienen **host fijo en el código** (`openai`, `gemini`, `opencode_console`);
  no hay `base_url` que apuntar a otro sitio (§4.7). El módulo guarda el primario y los respaldos en
  un único ajuste `finance.ai_connectors` (`{ primary, fallbacks[] }`), validado contra conectores
  existentes y no archivados. Cada extracto guarda `ai_connector_id`, `ai_model` y
  `ai_prompt_version`.
- **Clave que no descifra.** `crypto.decrypt` devuelve `null` con la clave maestra ausente, rotada o
  corrupta; el conector pasa a `key_status = 'unreadable'` y la llamada falla cerrada con
  `ai_key_unavailable` (se salta al respaldo; si no hay, el extracto `failed`). Nunca se envía una
  petición con la clave vacía ni se cae a otro texto. La rotación de `SETTINGS_ENCRYPTION_KEY` está
  en `docs/infrastructure.md`: ventana de mantenimiento, re-cifrado de `settings.value_encrypted` y
  `ai_connectors.api_key_encrypted` con la clave nueva, y despliegue de la clave nueva sola cuando
  ya no queda ningún valor con la vieja.
- **Antes de llamar** se comprueba el tope con el **máximo que la llamada puede costar**, no con una
  media: `sum(cost_micros) del mes + coste_max <= monthly_cap_micros`, con
  `coste_max = max_input_tokens × input_price + max_output_tokens × output_price`. El extracto se
  rechaza antes de llamar si su texto estimado supera `max_input_tokens`
  (`failure_code = 'statement_too_large_for_connector'`). Si no cabe en el tope, no hay llamada,
  `ai_usage.outcome = 'cap_blocked'` con `estimated_micros = coste_max` y el extracto queda `failed`
  con `ai_cap_exceeded`. La reserva es una cota real, así que una llamada no puede rebasar el mes.
- **Después de llamar** se interpreta el error: `401`/`403` → `status = 'error'`; `402` o mensaje
  de cuota agotada → `status = 'no_balance'`, `status_changed_at = now()`; `429` → `no_balance` si
  el proveedor lo dice así, `error` si es límite temporal, **sin reintento automático**. Un conector
  `no_balance`/`error`/`unreadable` no se elige en la siguiente llamada: se salta.
- Un conector `no_balance` vuelve a `active` solo cuando el administrador pulsa Probar y responde
  bien (o lo edita). No hay sondeo. Cada alta, edición, prueba y archivo deja fila en
  `admin_actions` (§4.9).

### 8.6 Coste por extracto

Los precios viven en el conector (`input_price_micros_per_mtok`, `output_price_micros_per_mtok`),
no en el código: cambian y cada proveedor factura distinto. La estimación que se enseña antes de
importar:

```text
coste_mostrado (estimación) = ceil((500 × páginas + 200) × input_price_micros_per_mtok  / 1_000_000)
                            + ceil((90 × movimientos + 400) × output_price_micros_per_mtok / 1_000_000)
coste_reservado (tope)      = max_input_tokens  × input_price_micros_per_mtok  / 1_000_000
                            + max_output_tokens × output_price_micros_per_mtok / 1_000_000
```

La estimación que se enseña antes de importar sale de páginas y movimientos. La comprobación del
tope usa `coste_reservado`, que es una **cota real** (los máximos configurados en el conector), así
que una llamada no puede rebasar el mes. El coste real se guarda después y sustituye a la
estimación en el gasto del mes siguiente.

Ejemplo **ilustrativo** con precios de gama alta (3 €/Mtok de entrada, 15 €/Mtok de salida),
20 páginas y 80 movimientos: estimación ≈ 30.600 + 114.000 = 144.600 micros ≈ 0,14 €; reserva con
`max_input_tokens = 32.000` y `max_output_tokens = 8.000` = 96.000 + 120.000 = **216.000 micros ≈
0,22 €**. Doce extractos al año reservan 2,6 € y cuestan ~1,7 €. El coste real de cada llamada se
guarda en `statements.ai_cost_micros` y en `ai_usage`; el panel enseña estimado, reservado y real.
Los precios concretos se confirman al crear el conector contra la página del proveedor: no se
congelan aquí.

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
2. **PDF no guardado por defecto** (`finance.allow_statement_storage = false` y
   `accounts.store_statements = false`): se procesa en memoria y se descarta. Guardarlo exige los dos
   síes (§4.8), bucket privado y URL firmada de 60 s.
3. **IBAN truncado**: solo `iban_last4`, y nunca se envía al proveedor si la extracción no lo
   necesita; el prompt pide omitirlo. Un IBAN completo no se persiste.
4. **Extracción cruda con caducidad fija de 30 días** en `statement_extractions` (tabla de servidor,
   sin política RLS): el job `purge_raw` **borra la fila**. No es un ajuste porque el SQL de un
   módulo no puede referenciar `public.settings` (`assertSafeModuleSql` lo rechaza); cambiarlo es una
   migración. Los movimientos confirmados no dependen de ella.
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
   escribe; archivar una cuenta exige `owner` y un conector, `admin`/`super_admin`. La suite RLS
   prueba el cruce entre dos cuentas de dos familias.
9. **Abuso.** Subida máxima de 10 por **usuario** y hora (el rate limit del Core es por identidad,
   no por cuenta), tamaño máximo, páginas máximas (60) y tope de gasto por conector. Una subida
   rechazada no consume llamada de IA.
10. **Borrado.** Desinstalar el módulo borra su esquema. El `down` **no** borra objetos del bucket:
    si una cuenta guardó PDF, el servicio los purga (90 días) y la desinstalación se rechaza hasta
    que no queden objetos; el runbook lo dice. El borrado de un usuario deja `uploaded_by` y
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
| **Ajustes del módulo** (`/panel/modules/finance`) | Selector de conectores (primario y respaldos ordenados) como control propio sobre el ajuste `finance.ai_connectors` (§12), OCR, moneda por defecto, tamaño y páginas máximas; el permiso de instancia para guardar PDF |
| **Miembros** (`/panel/finance/members?account=<id>`) | Lista de miembros y rol, alta por email, cambio de rol, baja, salir, enlace a `/panel/invitations` para quien no tiene cuenta, y asignación de owner en una cuenta huérfana (super_admin) |
| **Cuenta** (detalle en Resumen) | El `owner` enciende `store_statements` de su cuenta si la instancia lo permite (§4.8) |
| **Resumen** (`/panel/finance`) | Cuentas, cuentas bancarias, últimos extractos con estado y checksum, pendientes de revisión |
| **Extractos** (`/panel/finance/statements`) | Listado con estado, periodo, conector/modelo y coste; detalle con checksum, propuestas y reintento/descarte |
| **Revisión** (`/panel/finance/review`) | Bandeja: propuestas agrupadas por comercio, confirmar en bloque, cambiar categoría/atributos/sobre, `beneficiario` y `reembolsable`, «solo este», descartar |
| **Reglas** (`/panel/finance/rules`) | Listado, edición de patrón/categoría, activar/silenciar, borrar (solo manuales), aviso de histórico no reescrito |
| **Informe** (`/panel/finance/report`) | Rango de fechas, gasto por sobre, categoría y beneficiario, coste anual por sobre, bloque de trabajo (por categoría y reembolsable), exportación CSV |
| **Dashboard** | Widget de panel (`finance.metric`): pendientes de revisión y gasto del mes |

### 10.2 App Android (`apps/android`)

| Pantalla | Qué ofrece |
|---|---|
| Módulo (`FinanceScreen`) | Cuentas y cuentas bancarias, extractos con estado, pendientes, miembros y rol |
| Miembros | El `owner` añade por email, cambia rol, quita y sale; el resto solo lista |
| Subida | Selector de documentos (Storage Access Framework) para PDF/CSV/XLSX, subida multipart, estado en vivo (`uploaded → review`) |
| Revisión | Bandeja con confirmar, cambiar categoría/atributos/sobre, `beneficiario` y `reembolsable`, «solo este», descartar |
| Informe | Rango de fechas, coste por sobre, bloque de trabajo, filtro por beneficiario y agrupación por beneficiario, solo lectura |
| Widget de portada | `finance.summary`: gasto del mes y pendientes de revisar |

Las etiquetas de categoría y grupo llegan **ya resueltas** del `GET /api/v1/ledger/categories` en el
idioma de la petición; la app no bundlea las 56 etiquetas ni las resuelve por su cuenta. El aviso
push `finance.statement_ready` se mapea al kind `finance.statement`: se añade al catálogo de
notificaciones del Core (`packages/core/src/notifications/catalog.ts`) y a `NotificationModel.kt`
en la misma tarea, o el switch de Ajustes → Notificaciones enseñaría la clave cruda.

No lleva en v1: administración de conectores, edición de reglas, gestión de miembros ni ajustes de
retención. Es la misma regla que dejó la administración en el panel (sprint 22). El cambio llega al
APK: sube `versionName`/`versionCode` y su entrada en `Changelog.kt` (español e inglés).

### 10.3 PWA (`/app`)

| Pantalla | Qué ofrece |
|---|---|
| `/app/finance` | Cuentas, extractos, pendientes y miembros; el `owner` gestiona altas, roles y bajas |
| `/app/finance/upload` | Subida desde el selector de ficheros del navegador |
| `/app/finance/review` | Revisión y confirmación |
| `/app/finance/report` | Informe de solo lectura |

Sin widgets ni FCM (limitación de la PWA, sprint 22). Las categorías se leen de
`GET /api/v1/ledger/categories` con las etiquetas ya en el idioma de la petición. La administración
de instancia (conectores, reglas globales, ajustes) enlaza al panel; los miembros los gestiona el
`owner` desde la propia PWA.

## 11. API v1 y MCP

### 11.1 API

Ruta canónica `/api/v1/ledger` (slug público del módulo), `moduleKey: "finance"`. **Dos scopes**,
los que una clave de máquina o una concesión OAuth puede llevar (el guard solo otorga
`<módulo>:read` y `<módulo>:read_write`): `finance:read` para todas las lecturas (API y las tres
tools MCP) y `finance:read_write` para toda escritura. No hay scopes por recurso: una clave con
`finance:read` no escribe, y las reglas de quién puede tocar qué viven en el caso de uso
(`owner`/`member`/`viewer`), no en el scope. Envelope de error del ADR 0007; ids en la URL;
paginación por cursor donde hay listas.

| Método | Ruta | Scope | Qué hace |
|---|---|---|---|
| GET | `/accounts` | `finance:read` | Cuentas del llamante y rol |
| POST | `/accounts` | `finance:read_write` | Crea cuenta; el llamante es `owner` |
| GET | `/accounts/{id}/bank-accounts` | `finance:read` | Cuentas bancarias |
| POST | `/accounts/{id}/bank-accounts` | `finance:read_write` | Alta de cuenta bancaria |
| GET | `/accounts/{id}/members` | `finance:read` | Miembros y roles |
| POST | `/accounts/{id}/members` | `finance:read_write` | Añade por email (owner); respuesta genérica |
| PATCH | `/accounts/{id}/members/{memberId}` | `finance:read_write` | Cambia rol (owner) |
| DELETE | `/accounts/{id}/members/{memberId}` | `finance:read_write` | Quita (owner; no al último owner) |
| POST | `/accounts/{id}/leave` | `finance:read_write` | Salir; el último owner debe transferir |
| POST | `/accounts/{id}/owner` | `finance:read_write` | Un `super_admin` asigna owner a una cuenta huérfana; cualquier otro rol recibe `forbidden` |
| POST | `/statements` | `finance:read_write` | Subida multipart; `Idempotency-Key` |
| GET | `/statements` | `finance:read` | Listado con estado y checksum |
| GET | `/statements/{id}` | `finance:read` | Detalle: propuestas, checksum, conector |
| POST | `/statements/{id}/retry` | `finance:read_write` | Reintento manual (multipart, mismo hash) |
| POST | `/statements/{id}/discard` | `finance:read_write` | Descarte (§6.1) |
| POST | `/statements/{id}/confirm` | `finance:read_write` | Confirmar; cuerpo `{movement_ids?, acknowledge_checksum?, checksum_ack_reason?}`; en bloque sin `movement_ids` |
| GET | `/statements/{id}/movements` | `finance:read` | Movimientos del extracto |
| PATCH | `/movements/{id}` | `finance:read_write` | Clasificación con decisión auditada |
| POST | `/movements/{id}/reopen` | `finance:read_write` | Reabre un movimiento descartado (§7.5) |
| GET | `/categories` | `finance:read` | Catálogo (13 grupos y 56 hojas) con etiquetas en el idioma de la petición |
| GET | `/rules` | `finance:read` | Reglas de la cuenta |
| POST | `/rules` | `finance:read_write` | Alta manual |
| PATCH/DELETE | `/rules/{id}` | `finance:read_write` | Edición y borrado (solo manuales) |
| GET | `/report` | `finance:read` | `?from&to&group_by=envelope\|category\|beneficiary`; excluye `internal.*` y `trabajo.*` del total personal y devuelve el bloque de trabajo |
| GET | `/envelopes` | `finance:read` | Sobres de la cuenta |
| POST/PATCH | `/envelopes` | `finance:read_write` | Alta y edición de sobres |

- **Toda escritura es idempotente** con `withIdempotency` (`packages/core/src/api/idempotency.ts`,
tabla `public.api_idempotency`, migración 0047): el route handler exige `Idempotency-Key`, con
`endpoint = "ledger/<ruta>"` y scope llamante+endpoint+clave. La subida añade el hash del fichero
como segunda barrera; `confirm`, `discard` y `reopen` son idempotentes por estado (repetir devuelve
el mismo recurso, no un segundo efecto). Sin cabecera, la escritura se rechaza con
`validation_failed` (`details.reason = 'idempotency_key_required'`), también en las que podrían
repetirse legítimamente: el cliente decide la clave, no el servidor.
- **Rate limits por identidad, no por cuenta.** El Core limita por usuario o clave con los ajustes
  de instancia (`rate_limit.mobile_per_min`, `rate_limit.api_key_per_min`,
  `rate_limit.write_per_min`); la subida añade un bucket propio de 10/hora **por usuario**. No hay
  límite por cuenta porque el contador no conoce la cuenta.
- **Confirmar en bloque** (`POST /statements/{id}/confirm` sin `movement_ids`) confirma todas las
  propuestas; si alguna sigue sin categoría, la llamada se rechaza con `conflict` y
  `details.reason = 'uncategorised_movements'` y no confirma ninguna (todo o nada). Con
  `movement_ids` confirma solo esas.
- `pnpm check:openapi` es la puerta: toda ruta publicada en `docs/api/openapi.json` y en el DTO de
  la app.

### 11.2 MCP

Decidido por el propietario el 2026-12-14 (D2, §16): **solo lectura en v1**. Tres tools, todas
`kind: read`, `audience: user`, `exposure: default` y scope `finance:read`; el techo de instancia es
`mcp_exposed = read`. En el manifest no existe un valor `read` para `exposure` (enum
`default|optional`): el «solo lectura» se declara con `kind: read`, con que ninguna tool exija un
scope de escritura y con la política de instancia.

| Tool | Entrada | Qué responde |
|---|---|---|
| `ledger_list_accounts` | — | Las cuentas compartidas y sus cuentas bancarias que el llamante puede ver |
| `ledger_list_movements` | `account_id?`, `from`, `to`, `category_key?`, `nature?`, `recurring?`, `cost_type?`, `beneficiary?`, `reimbursable?`, `envelope_id?`, `cursor?` | Movimientos confirmados por cuenta, rango de fechas, categoría, atributo y sobre; paginado por cursor |
| `ledger_report` | `from`, `to`, `group_by: category\|envelope\|beneficiary` | Totales por categoría, por sobre o por beneficiario del periodo; el total personal **excluye `internal.*` y `trabajo.*`** y el trabajo va en su bloque. Es el informe que el propietario quiere preguntarle a un asistente |

- **Los nombres llevan el slug público `ledger_`, no la `key` `finance`**: `mcp-tools.test.ts` exige
  que toda tool empiece por el prefijo del slug (`notnow_`, `oweno_`, y aquí `ledger_`). Es la misma
  regla que hace `/api/v1/ledger`.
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

### 11.3 API de administración de conectores

El panel de Ajustes → IA no inventa un canal: usa rutas del Core, solo `admin`/`super_admin`, con
los scopes de Core `settings:read`/`settings:write` y auditoría en `admin_actions` (§4.9).

| Método | Ruta | Qué hace |
|---|---|---|
| GET | `/api/v1/settings/ai/connectors` | Lista con proveedor, modelo, `last4`, estado, última prueba y gasto del mes |
| POST | `/api/v1/settings/ai/connectors` | Alta; la clave se cifra y nunca se devuelve |
| PATCH | `/api/v1/settings/ai/connectors/{id}` | Edita nombre, modelo, precios, tope y clave (si viene) |
| POST | `/api/v1/settings/ai/connectors/{id}/test` | Probar: llamada mínima, guarda `last_test_ok/error` |
| DELETE | `/api/v1/settings/ai/connectors/{id}` | Archiva (nunca borra); rechaza si es el primario y no hay respaldo |

El picker del módulo guarda ids existentes y no archivados en un único ajuste JSON
`finance.ai_connectors` (§12); el servidor valida los ids al guardar y rechaza uno inexistente o
archivado.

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
  "version": "1.2.0",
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
      "sort_order": 100,
      "settings": [
        { "key": "default_currency", "type": "currency", "default": "EUR", "label": "Default currency", "is_public": false, "is_secret": false, "mcp_access": "read", "sort_order": 10 },
        { "key": "ai_connectors", "type": "json", "default": { "primary": "", "fallbacks": [] }, "label": "AI connectors", "help": "Primary connector and ordered fallbacks. Rendered by a custom picker, not the generic editor.", "is_public": false, "is_secret": false, "mcp_access": "none", "sort_order": 20 },
        { "key": "allow_statement_storage", "type": "bool", "default": false, "label": "Allow accounts to store statements", "is_public": false, "is_secret": false, "mcp_access": "none", "sort_order": 30 },
        { "key": "ocr_enabled", "type": "bool", "default": true, "label": "OCR for scanned PDFs", "is_public": false, "is_secret": false, "mcp_access": "none", "sort_order": 40 },
        { "key": "max_file_mb", "type": "int", "min": 1, "max": 25, "default": 10, "label": "Maximum file size (MB)", "is_public": false, "is_secret": false, "mcp_access": "none", "sort_order": 50 },
        { "key": "max_pages", "type": "int", "min": 1, "max": 200, "default": 60, "label": "Maximum pages per statement", "is_public": false, "is_secret": false, "mcp_access": "none", "sort_order": 60 }
      ]
    }
  ],
  "i18n": ["en", "es", "ca", "it", "fr", "de", "pt", "gl", "eu"],
  "scopes": ["finance:read", "finance:read_write"],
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
      "name": "ledger_list_accounts",
      "kind": "read",
      "description": "List the shared accounts and bank accounts the caller can see.",
      "scopes": ["finance:read"],
      "audience": "user",
      "exposure": "default",
      "examples": ["Which shared accounts can I see?", "What bank accounts do we have?"]
    },
    {
      "name": "ledger_list_movements",
      "kind": "read",
      "description": "List confirmed movements for an account, filtered by date range, category, attributes and envelope, paginated by cursor.",
      "scopes": ["finance:read"],
      "audience": "user",
      "exposure": "default",
      "examples": ["How much did we spend on fuel this year?", "Show the supermarket movements from last month."]
    },
    {
      "name": "ledger_report",
      "kind": "read",
      "description": "Totals by category, envelope or beneficiary for a period; the personal total excludes internal transfers and work spending, which is reported separately.",
      "scopes": ["finance:read"],
      "audience": "user",
      "exposure": "default",
      "examples": ["What does the car cost us per year?", "How much did we spend per envelope last year?", "How much went to the children this year?"]
    }
  ],
  "admin_pages": [
    { "route": "overview", "label": "Finance overview", "icon": "wallet", "group": "module", "role": "admin" },
    { "route": "members", "label": "Members", "icon": "users", "group": "module", "role": "admin" },
    { "route": "statements", "label": "Statements", "icon": "box", "group": "module", "role": "admin" },
    { "route": "review", "label": "Review", "icon": "check", "group": "module", "role": "admin" },
    { "route": "rules", "label": "Rules", "icon": "tag", "group": "module", "role": "admin" },
    { "route": "report", "label": "Report", "icon": "chart", "group": "module", "role": "admin" }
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

Las tres `mcp_tools` son `read`, llevan el prefijo del slug público (`ledger_`) y comparten
`finance:read` (D2, §16): ninguna exige un scope de escritura ni toca datos. El manifest declara
**dos scopes** (`finance:read`, `finance:read_write`) y **ningún `admin_screens`**: la
administración vive en el panel (sprint 22) y la app solo usa la pantalla del módulo. `version` es
**1.2.0**, la última migración, para que el manifest no quede por debajo de su propio DDL.
`contract: 1` y los `digest`/`down_digest` se rellenan al implementar. `finance.default_currency` es
el valor inicial de una cuenta nueva, no una conversión. Cada `admin_pages` necesita su componente
presentacional en `packages/finance/admin/<route>/page.tsx` y un **envoltorio** en `apps/admin` que
inyecta las acciones y se registra en `apps/admin/src/lib/module-pages.ts`
(`MODULE_PAGES["finance/<route>"]`), o la ruta no se sirve. `demo` (`seed_fn`/`clear_fn`) se añade en
la tarea de cierre si el módulo entra en la demo.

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
| Catálogo | 13 grupos × 56 hojas × 9 locales: la semilla, los `locales/*.json` y el test que cuenta coinciden |
| Miembros | Alta por email sin filtrar existencia, cambio de rol, baja, último owner, cuenta huérfana y asignación por super_admin |
| Parser | Fixtures anonimizados de CSV (`,`/`;`, decimal, BOM, débito/crédito), XLSX y PDF con capa de texto |
| IA | JSON grabado válido e inválido; sin llamadas reales en CI; una prueba manual con extracto redactado; clave que no descifra falla cerrada; el host del proveedor es fijo (sin SSRF) |
| Coste/tope | Dobles de proveedor: 402 cae al respaldo; la cota superior bloquea antes de llamar; sin bucles |
| Importación | Reclamo de subida, transacción única sin importación parcial, descarte y re-subida del mismo fichero, dedupe estable tras subir el normalizador |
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
10. El manifest declara **dos scopes** (`finance:read`, `finance:read_write`) y **tres tools MCP
    `read`** con `finance:read`; ninguna tool exige un scope de escritura y el snapshot del catálogo
    pasa.
11. El catálogo siembra **13 grupos y 56 hojas**; el informe personal excluye `trabajo.*` y se puede
    agrupar por `beneficiary`; el grupo `otros` (`varios` y `donaciones`) no se confunde con «sin
    clasificar».
12. Un miembro puede entrar por email, cambiar de rol y salir; nunca se queda una cuenta sin owner
    efectivo por la API, y una huérfana se ve y se reasigna.
13. Un extracto descartado se puede volver a subir y no deja movimientos ni claves bloqueadas; un
    checksum `null` exige acuse igual que uno `false`.

## 15. Desglose de tareas

Cada tarea es pequeña, ordenada y con su aceptación. La columna «Superficies» dice qué toca de
panel / app / PWA; `—` es «no cambia», nunca silencio.

| # | Tarea | Depende de | Superficies (panel / app / PWA) | Aceptación |
|---|---|---|---|---|
| 01 | Core: `ai_connectors` + `ai_usage` (0051), RLS cerrada y revoke, cifrado, `key_status`, API de administración (§11.3), auditoría en `admin_actions` y runbook de rotación | — | Panel: Ajustes → IA · App/PWA: — | Alta/edición/probar/archivar; clave cifrada y `last4`; `revoke all` + RLS sin política; cada escritura deja `admin_actions`; sin `base_url` ni proveedor genérico; rotación en `docs/infrastructure.md` |
| 02 | Core: gateway de IA, hosts fijos, fallback, 401/402/429, clave que no descifra y tope con cota superior | 01 | — | Con dos conectores falsos, 402 cae al segundo y se registra; clave nula = `ai_key_unavailable`; el tope se comprueba con `estimated_micros` y no se rebasa |
| 03 | Manifest (1.2.0, dos scopes, sin `admin_screens`), paquete, migración 1.0.0 (`category_groups`, `categories`, miembros, `member_events`, cuentas, cuentas bancarias, sobres), API de miembros, RLS habilitada, `MODULE_PAGES` y locales | 01 | Panel: resumen · App: pantalla del módulo · PWA: `/app/finance` | Instalar/activar/desinstalar limpio; RLS en todas las tablas y aislamiento entre cuentas; 13 grupos/56 hojas × 9 idiomas; alta por email sin filtrar existencia y último owner protegido |
| 04 | Importación determinista y máquina de estados (1.1.0): reclamo, transacción única, descarte y re-subida, idempotencia | 03 | Las tres: subida | Reimportar el mismo mes = 0 nuevos y `skipped_movements`; CSV corrupto = `failed`; descartar y volver a subir funciona; ninguna importación parcial |
| 05 | PDF: capa de texto, OCR, extracción IA, esquema zod, `statement_extractions`, dependencias con licencia y retención | 02, 04 | Las tres: subida | Fixture extrae; categoría desconocida deja `null`; el job purga la extracción; la dependencia elegida está justificada en el PR |
| 06 | Motor de reglas: normalización, prioridad, excepciones por cuenta e importe (1.2.0) y dedupe estable | 05 | — | Tabla de prioridad en verde; subir `NORMALIZATION_VERSION` no duplica un solapado; la segunda importación no llama a la IA |
| 07 | Confirmación, override, cambio de categoría, `beneficiario`/`reembolsable`, `reopen` y auditoría | 06 | Panel/app/PWA: bandeja | Confirmar crea regla idempotente con los cinco atributos; «solo este» no la toca; reabrir un descartado deja decisión |
| 08 | Bandeja de revisión del panel: confirmar en bloque, checksum `false`/`null` con acuse y descarte | 07 | Panel | 20 propuestas en una acción; sin acuse no se confirma un checksum no verificado; el descarte no crea regla |
| 09 | Panel: cuentas, miembros, extractos, reglas, ajustes del módulo con selector de conectores, almacenamiento por cuenta y widget | 08 | Panel | Cada ruta abre con sesión; altas/roles/bajas; el picker guarda ids válidos; `store_statements` por cuenta solo con permiso de instancia |
| 10 | Informe por sobre, categoría, beneficiario y año, bloque de trabajo y CSV | 09 | Panel; app y PWA consumo | Cuadra con confirmados; excluye internos y trabajo del total personal; CSV con las mismas cifras |
| 11 | API `/api/v1/ledger` (dos scopes, miembros, categorías localizadas, filtros, idempotencia) y OpenAPI | 10 | App y PWA lo consumen | `check:openapi` verde; toda escritura exige `Idempotency-Key`; un scope por recurso no existe; el catálogo llega traducido |
| 12 | App Android: módulo, miembros (owner), subida, revisión, informe, widget, catálogo localizado y kind de notificación | 11 | App | APK con changelog; subir un PDF deja el extracto en `review`; el owner echa y cambia roles; `finance.statement` aparece en Notificaciones |
| 13 | PWA: subida, revisión, informe y miembros (owner) | 11 | PWA | Mismo flujo que la app sin widgets ni FCM; categorías en el idioma de la petición |
| 14 | MCP de solo lectura: `ledger_list_accounts`, `ledger_list_movements` y `ledger_report` + `docs/mcp.md` + catálogo | 11 | — (MCP) | Las tres empiezan por `ledger_`, responden con `finance:read`, ninguna es `write` y el snapshot pasa |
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
| **D9** | Proveedores de v1 | OpenAI, Gemini y OpenCode Console, cada uno con host fijo; el último como recomendado por retención cero. Un proveedor nuevo (incluido un compatible genérico) es un adaptador **y** una allowlist de hosts con guard SSRF, no una migración |
| **D10** | Moneda del tope | La moneda de facturación del conector, sin conversión en v1; el panel avisa si dos conectores facturan en monedas distintas |
| **D11** | Perfil de columnas por banco | Guardado por cuenta bancaria (`import_profile`), confirmado una vez; editable sin reinterpretar el pasado |
| **D12** | PDF con contraseña | Rechazo en v1 con `pdf_encrypted` y la instrucción de exportarlo sin contraseña |
| **D13** | Guardar el PDF | Por defecto **no** (decisión 10). Exige dos síes: `finance.allow_statement_storage` (admin) y `accounts.store_statements` (owner), con bucket privado y caducidad |
| **D14** | Alcance del demo | Sembrar dos extractos ficticios y sus movimientos en la demo de la instancia, como OweNo, en la tarea de cierre |
