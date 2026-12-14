# Spec — Sprint 28: módulo de documentos y renovaciones

**Fecha:** 2026-12-14
**Estado:** Borrador para aprobación del propietario. Nada de este documento está implementado.
**Sprint:** [`sprint-28-documentos`](README.md) · **Rama:** `sprint/28-documentos`
**Base de la rama:** `origin/sprint/26-finanzas` (PR #381, **draft**, base `staging`). El sprint 26
no está mergeado: esta spec no lo da por hecho ni toca sus ficheros.
**Base documental:** [sistema de módulos](../../ai/module-system.md) · [spec de diseño](../../superpowers/specs/2026-10-24-027apps-design.md) ·
[paridad de clientes](../../conventions/client-parity.md) · [DoD](../../conventions/definition-of-done.md) ·
ADR [0004](../../adr/0004-bordes-y-capa-de-aplicacion.md), [0007](../../adr/0007-manejo-de-errores.md),
[0008](../../adr/0008-fechas-y-moneda.md)
**Precedentes:** OweNo (`packages/owe-no`) para el módulo de dinero y el dato personal truncado ·
NotNow (`packages/todo`) para jobs, canales y avisos · `packages/core/src/api/admin-actions.ts` para
la forma de un puerto del Core.

> **Nota de lectura.** La `key` técnica del módulo, su nombre público y su slug de API son la
> **decisión abierta D1** (§17) y no los elige este documento. Donde aparecen, se escriben como
> `<key>` (clave técnica), `<Name>` (nombre público) y `/<slug>` (slug de API). Todo lo demás está
> fijado aquí y ninguna tarea puede contradecirlo sin una decisión nueva escrita.

---

## 1. Problema

En una casa hay documentos que caducan y nadie lleva la cuenta: el DNI, el pasaporte, el carnet de
conducir, la ITV del coche, el seguro, un visado. La fecha no está en ningún sitio; está en la
cabeza de quien la tramitó, en un cajón y en un correo que nadie encuentra. El fallo no es olvidar
la fecha una vez: es descubrir el día que hacía falta que caducó hace dos semanas.

El producto ya tiene todo lo que este módulo necesita para avisar sin abrir nada: instalador de
módulos con DDL y RLS, jobs con despachador e idempotencia, outbox de eventos con push, catálogo de
tipos de notificación que cada dispositivo puede silenciar, e i18n en nueve idiomas. Lo que no
existe es el dato ni el aviso.

Y hay una segunda pieza que el propietario ha pedido explícitamente: **el calendario**. Una
renovación no es un aviso suelto, es una fecha en el calendario de la casa. El módulo de eventos
(sprint 27) es ese calendario. Este sprint no lo construye ni lo requiere: le deja un puente.

## 2. Objetivo y alcance

**Objetivo.** Que la familia registre **una vez** cada documento con su titular, su número, su
emisor y sus fechas, vea de un vistazo qué caduca y cuándo, reciba **tres avisos** (60, 30 y 7
días antes) sin abrir la app, y pueda convertir esa renovación en un **evento del módulo de
eventos** cuando ese módulo esté instalado, activo y el usuario tenga acceso.

**Dentro de v1**

- Titulares propios del módulo (nombre y `user_id` opcional), **sin tocar el perfil del Core** y
  **sin fecha de nacimiento**.
- Documentos con tipo cerrado (DNI, pasaporte, carnet de conducir, ITV, seguro, visado, otro),
  titular, número, emisor, asunto libre corto («Coche», «Vivienda»), fecha de emisión y caducidad.
- Número de documento guardado en **tabla aparte**, mostrado enmascarado en listados, revelado
  solo por una ruta explícita.
- Estado de renovación con tres valores (`pending`, `in_progress`, `renewed`) e historial de ciclos.
- Avisos propios a **60, 30 y 7 días**, uno por ventana y por caducidad, a la persona que puede
  actuar.
- Puente con el módulo de eventos: pregunta al crear o editar un documento con caducidad, evento
  con la fecha de caducidad como proyección y recordatorios de 60/30/7 días, y **supresión de los
  avisos propios** mientras el vínculo esté vivo.
- Panel, app Android y PWA; cadenas en los nueve idiomas.
- Sin `requires` a ningún módulo, en ningún caso (§7.2).

**Fuera de v1**

- **Ficheros adjuntos (foto o PDF del documento).** La plataforma **no tiene storage hoy**: cero
  buckets, cero uso de `supabase.storage`. El sprint 26 crea el primer bucket
  (`finance-statements`) y solo si el propietario enciende `finance.store_statements`. La variante
  con adjunto no se diseña aquí; se declara su dependencia y qué la desbloquea (§2.1).
- Escaneo, OCR o lectura del número desde una foto.
- Avisos por correo; solo push (la plataforma no manda correo de módulos hoy).
- Renovación automática, cita previa, tasas, formularios o enlaces a la administración.
- Validación por país del formato del número (máscara del DNI español, MRZ del pasaporte).
- Compartir un documento fuera de la instancia, enlace público o exportación.
- MCP de escritura.
- Mover un documento de titular en masa, ni duplicar plantillas de documentos.
- Cuarta ventana de aviso (al caducar o después): este sprint avisa 60, 30 y 7 días y nada más
  (§6.1).

### 2.1 La variante con adjunto y su dependencia (no se diseña aquí)

El propietario querrá, antes o después, la foto del DNI. No entra en v1 y el motivo es de
plataforma, no de producto:

| Pieza | Estado hoy | Qué la desbloquea |
|---|---|---|
| API de Storage (`supabase.storage`) | No se usa en ninguna migración | Un bucket y una política de acceso privada |
| Bucket por módulo | Cero buckets | El primero lo crea el sprint 26 (`finance-statements`), condicionado a que el propietario active el guardado de PDF |
| Borrado de binarios | No existe | Un job o un caso de uso con la API de Storage: **el SQL de un módulo no alcanza `storage`** |
| URLs firmadas y caducidad | No existe | Decisión de caducidad (60 s en el precedente del 26) y su prueba |
| Retención del binario | No existe | Una constante y su job, como la extracción cruda del 26 |

Cuando esas cinco piezas existan, el adjunto es un cambio aditivo: una tabla
`document_files` con `document_id`, ruta, MIME, tamaño y hash, un bucket privado
`<key>-documents` y una ruta `GET /documents/{id}/file` que firma. **Este sprint no lo escribe, no
crea el bucket y no reserva su nombre**: reservar un bucket que no se crea es deuda disfrazada de
diseño.

## 3. Decisiones del propietario (cerradas, no se reabren)

1. **La idea del enganche, literal:**
   > «mi idea es que el modulo de documentos te pregunte si quieres generar un evento en el modulo
   > de eventos y los eventos podrán tener recordatorios X horas o días antes»
2. **Solo metadatos en v1.** Sin fichero adjunto; la dependencia de storage se declara y no se
   diseña (§2.1).
3. **Sin `requires`.** El módulo de documentos no exige el de eventos ni al revés. La dependencia
   es **opcional y se degrada**: si eventos no está, el documento funciona con sus avisos.
4. **El puente es un puerto del Core**, implementado por el módulo de eventos y encendido en el
   sprint 27. Su forma es común a los dos sprints y está fijada en §7.1. Este módulo **no importa**
   `packages/events`: consume el puerto.
5. **Un solo escritor de la fecha: documentos.** El evento guarda una **proyección** de la
   caducidad y la referencia de origen; documentos empuja crear, actualizar y borrar (§7.3).
6. **Nunca notificar dos veces por el mismo hecho.** Un documento con evento vinculado **no emite**
   sus avisos de 60/30/7: avisa el evento (§7.4).
7. **Avisos propios a 60, 30 y 7 días.** Fijos en v1; cambiarlos es una migración con su constante,
   no un ajuste.
8. **Datos personales con el patrón de OweNo.** El número se muestra truncado donde se lista, no
   sale en logs ni en notificaciones, y tiene retención (§8).

## 4. Modelo de datos

### 4.1 Esquema, nombres y migraciones

- **Esquema `module_<key>`**, paquete `packages/<key>`, ajustes `<key>.*`, páginas
  `/panel/<key>/...`. La `key` la fija D1 **antes** de la tarea 02: se escribe en la primera
  migración y no se renombra sin migración nueva (§17).
- **DDL versionado en semver** dentro del manifest y del paquete:
  - `1.0.0` — titulares, documentos, tipos, estados, visibilidad, RLS y números de documento.
  - `1.1.0` — historial de ciclos (`document_renewals`), registro de avisos (`document_notices`) y
    las funciones de los jobs.
  - `1.2.0` — vínculo con eventos (`document_event_links`) y las funciones del barrido.
  Los ficheros son `packages/<key>/sql/001-init.sql` … con su `001-init.down.sql`, `digest` y
  `down_digest` calculados al implementar.
- **Las tablas no llevan prefijo de módulo**: viven en su esquema y se resuelven sin cualificar en
  sus migraciones, como OweNo. Lo que está prohibido es tocar `public` desde el DDL del módulo; el
  instalador lo rechaza (`assertSafeModuleSql`).
- **Ninguna FK cruza de esquema.** El vínculo con eventos guarda la referencia como datos
  (`module_key`, `record_id`, `source_field`) **sin FK**: el esquema del módulo de eventos no es
  alcanzable desde el nuestro, ni el instalador lo permite.
- **Los tipos de documento no son una tabla.** Son siete valores cerrados con `check` y sus
  etiquetas viven en `locales/<locale>.json`, con el texto inglés como clave, como manda el sistema
  de módulos. Una tabla sembrada solo se justifica cuando hay informes o atributos por fila
  (el catálogo de 56 hojas del 26); aquí no los hay.

### 4.2 Tablas del módulo

**`holders`** — el titular del documento, con sus propios datos.

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk, `gen_random_uuid()` |
| `display_name` | text | not null, `length(btrim(display_name)) between 1 and 80` |
| `user_id` | uuid | null, `references public.profiles(id) on delete set null` (D16 del Core) |
| `created_by` | uuid | `references public.profiles(id) on delete set null` |
| `archived_at` | timestamptz | null; archivar no borra |
| `created_at`, `updated_at` | timestamptz | not null, `now()` |

Índice único `holders (lower(btrim(display_name))) where archived_at is null`: dos «Ana» activas
son un error de tecleo, no una familia.

> **Sin `birthdate` y sin tocar el perfil.** El titular es del módulo: nombre y, si esa persona
> tiene cuenta, su `user_id`. No se añaden columnas a `public.profiles` ni se lee su fecha de
> nacimiento. Si algún día hace falta la edad, la pedirá otro diseño con su decisión.

**`documents`** — el documento y el estado de su renovación.

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk |
| `holder_id` | uuid | not null, `references holders on delete restrict` |
| `kind` | text | not null, `check in ('identity_card','passport','driving_licence','vehicle_inspection','insurance','visa','other')` |
| `subject` | text | null, `length(btrim(subject)) between 1 and 60` («Coche», «Vivienda») |
| `issuer` | text | null, 1..80 (DGT, comisaría, aseguradora) |
| `number_last4` | text | null, `length(number_last4) between 1 and 4`; **lo único que se pinta en un listado** |
| `issued_on` | date | null |
| `expires_on` | date | null; `check (issued_on is null or expires_on is null or expires_on >= issued_on)` |
| `state` | text | not null default `'pending'`, `check in ('pending','in_progress','renewed')` |
| `notice_suppressed` | boolean | not null default false; lo enciende el vínculo con eventos (§7.4) |
| `visibility` | text | not null default `'household'`, `check in ('household','private')` |
| `archived_at` | timestamptz | null |
| `renewed_at` | timestamptz | null |
| `created_by`, `updated_by` | uuid | `references public.profiles(id) on delete set null` |
| `created_at`, `updated_at` | timestamptz | not null |

`check (state <> 'renewed' or (expires_on is not null and renewed_at is not null))`.
`check (state <> 'in_progress' or expires_on is not null)`.

**`document_numbers`** — el número completo, aislado a propósito.

| Columna | Tipo | Reglas |
|---|---|---|
| `document_id` | uuid | pk, `references documents on delete cascade` |
| `number` | text | not null, `length(btrim(number)) between 1 and 40`; se guarda en mayúsculas y sin espacios de sobra |
| `created_at`, `updated_at` | timestamptz | not null |

Una fila por documento, en **tabla aparte**: un `select * from documents` no puede filtrar el
número aunque alguien lo intente, y una proyección de listado no tiene de dónde sacarlo. Es el
mismo principio que el `iban_last4` de OweNo, con una diferencia: OweNo no guarda nunca el IBAN
completo porque no lo necesita; aquí el número **sí** se necesita para rellenar un formulario, así
que se guarda aparte, se lee solo por su ruta (§10) y se purga antes (§8.2).

**`document_renewals`** — el historial de ciclos; append-only.

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk |
| `document_id` | uuid | not null, `references documents on delete cascade` |
| `expires_before` | date | null; la caducidad que se estaba renovando |
| `expires_after` | date | null; la nueva, cuando el ciclo se cierra con renovación |
| `started_on` | date | not null; el día en que pasó a `in_progress` |
| `finished_on` | date | null; null mientras el ciclo está abierto |
| `actor_id` | uuid | `references public.profiles(id) on delete set null` |
| `created_at` | timestamptz | not null default `now()` |

`check (finished_on is null or finished_on >= started_on)`.

**`document_notices`** — el registro que hace idempotente el aviso.

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk |
| `document_id` | uuid | not null, `references documents on delete cascade` |
| `window_days` | int | not null, `check (window_days in (60, 30, 7))` |
| `expires_on` | date | not null; **la caducidad a la que se refiere el aviso** |
| `subject_user_id` | uuid | null, `references public.profiles(id) on delete set null` |
| `sent_at` | timestamptz | not null default `now()` |

`unique (document_id, window_days, expires_on)`. Esa clave es la regla entera: la misma ventana,
para la misma caducidad, avisa una vez; una renovación cambia `expires_on` y abre un ciclo de
avisos nuevo.

**`document_event_links`** — el vínculo con el módulo de eventos.

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk |
| `document_id` | uuid | not null, `unique`, `references documents on delete cascade` |
| `source_field` | text | not null default `'expires_on'`, `check in ('expires_on')` |
| `state` | text | not null, `check in ('linked','pending_create','pending_update','pending_remove','unavailable')` |
| `synced_expires_on` | date | null; la última caducidad empujada con éxito |
| `synced_title` | text | null; el último título empujado (para detectar un cambio de idioma o de nombre) |
| `attempts` | int | not null default 0, `between 0 and 5` |
| `last_attempt_at` | timestamptz | null |
| `last_error` | text | null, 1..120, **sin datos personales** (código, no mensaje del proveedor) |
| `created_by` | uuid | `references public.profiles(id) on delete set null` |
| `created_at`, `updated_at` | timestamptz | not null |

`unique (document_id)` = **un solo vínculo vivo por documento**. Un documento no puede tener dos
eventos de renovación: dos avisos para el mismo hecho es exactamente lo que este sprint prohíbe.

### 4.3 Invariantes

1. Todo documento tiene titular; un titular con documentos **no se borra** (`holder_has_documents`),
   se archiva.
2. `state = 'renewed'` implica caducidad nueva y `renewed_at`; un ciclo cerrado con renovación
   implica `expires_after` no nulo y mayor que `expires_before`.
3. El número completo solo existe en `document_numbers`; **ninguna** consulta de listado la toca y
   `number_last4` se calcula al escribir, nunca al leer.
4. Como mucho un vínculo por documento y un solo evento vivo por vínculo (`create` es idempotente
   por `source`, §7.1).
5. `notice_suppressed` y `state = 'linked'` se escriben juntos en la misma transacción: no hay un
   documento que suprima sus avisos sin vínculo, ni un vínculo vivo que deje al documento avisando.
6. Un documento archivado no avisa, no aparece por defecto y no se ofrece para evento.
7. Un documento caducado (`expires_on < hoy`, derivado) no avisa; la lista lo marca `caducado`.
8. Un aviso no contiene el número, ni el emisor, ni el asunto libre: solo el tipo de documento, el
   titular y los días que quedan (§7.4).
9. Un documento `private` solo se puede marcar así si su titular tiene `user_id`
   (`private_requires_holder_user`): sin usuario vinculado, «privado» lo dejaría invisible para toda
   la casa y nadie podría abrirlo ni desarchivarlo desde un cliente.

### 4.4 Índices

| Índice | Para |
|---|---|
| `documents (expires_on) where archived_at is null and expires_on is not null` | barrido de avisos y «qué caduca» |
| `documents (holder_id, kind) where archived_at is null` | detalle del titular y duplicados por tipo |
| `documents (state) where state = 'in_progress'` | «en trámite», el panel y el widget |
| `document_notices (document_id, expires_on desc)` | historial de avisos del documento |
| `document_event_links (state) where state <> 'linked'` | drenaje de pendientes |
| `document_renewals (document_id, started_on desc)` | historial de ciclos |

### 4.5 RLS y audiencia

La instancia es **una familia**: no hay cuentas compartidas como en el 26, hay una casa. La
audiencia se resuelve con dos vistas del esquema que ya filtran por el llamante —una política no
puede consultar la tabla que protege sin recursión— y una columna de visibilidad por documento.

```sql
create view my_holders as
  select h.id
    from holders h
   where h.user_id = public.core_current_user_id();

create view my_documents as
  select d.id, d.holder_id, d.visibility
    from documents d
   where d.visibility = 'household'
      or d.holder_id in (select id from my_holders);
```

| Tabla | `select` para `authenticated` | Escritura |
|---|---|---|
| `holders` | `using (true)`: un titular es el nombre de alguien de la casa | Solo `service_role` (caso de uso) |
| `documents` | `visibility = 'household' or holder_id in (select id from my_holders)` | Solo `service_role` |
| `document_numbers` | `document_id in (select id from my_documents)` | Solo `service_role` |
| `document_renewals` | `document_id in (select id from my_documents)` | Solo `service_role` |
| `document_notices` | `document_id in (select id from my_documents)` | Solo `service_role` |
| `document_event_links` | `document_id in (select id from my_documents)` | Solo `service_role` |

- **El camino de los clientes es la API** (ADR 0004): panel y PWA llaman casos de uso en servidor y
  la app llama `/<slug>`. El pool de servicio escribe tras comprobar módulo activo, concesión,
  scope y visibilidad. RLS es la segunda cerradura y la suite de aislamiento la prueba.
- **`household`** (defecto): lo ve cualquier miembro con acceso al módulo y lo edita cualquiera con
  scope de escritura. **`private`**: lo ve y lo edita solo el usuario vinculado al titular. El panel
  de administración lee todo (servicio) y escribe con su propia traza (§8.4).
- **El panel no reimplementa la regla**: la visibilidad la resuelve el servicio del módulo
  (`packages/<key>/src/service.ts`), que es el mismo que usa la API.
- Sin `security definer`; el instalador no lo permite. Las vistas son del rol instalador y solo
  devuelven filas del llamante, así que no hay escalada.
- Un `viewer` no existe en este módulo: el acceso lo concede el Core (módulo privado con concesión,
  o público) y dentro del módulo quien tiene acceso lee; escribir exige `<key>:write`.

> **Límite conocido y aceptado.** «Cualquier autenticado» es «cualquier miembro de la instancia»,
> porque una instancia es una familia. Una instancia multi-familia necesitaría una pertenencia
> explícita por documento; no se diseña aquí y queda en el backlog (§17, D3).

### 4.6 Fechas y horas (ADR 0008)

- **`issued_on` y `expires_on` son fechas de calendario** (`date`), no instantes: un documento
  caduca «el 3 de marzo», no «a las 00:00 UTC del 3 de marzo». No se desplazan con la zona de quien
  mira.
- **`created_at`, `renewed_at`, `sent_at` son instantes UTC** (`timestamptz`).
- **El día de hoy lo decide la zona de la instancia** al pintar y al barrer: el barrido corre en UTC
  y compara contra la fecha de calendario de la instancia, no contra la fecha UTC del servidor. Un
  documento que caduca «hoy» no está caducado hasta que el día termina en la casa.
- Los clientes formatean; el servidor expone `expires_on` (`YYYY-MM-DD`) y `days_left` (entero,
  calculado en el borde), nunca una cadena ya formateada (ADR 0008 §11).

### 4.7 Ajustes del módulo

| Ajuste | Tipo | Defecto | Qué hace |
|---|---|---|---|
| `<key>.notices_enabled` | bool | `true` | Apaga los avisos propios de toda la instancia sin borrar el registro |
| `<key>.default_visibility` | string | `household` | Visibilidad de un documento nuevo; el usuario la cambia por documento |

Los tres días de aviso **no son un ajuste**: son constantes del módulo
(`NOTICE_WINDOWS_DAYS = (60, 30, 7)`), y cambiarlas es una migración con su constante y su test,
igual que la retención del sprint 26 (§9). Un ajuste que cambia el calendario de todo el mundo sin
dejar rastro es una trampa, no una comodidad.

## 5. Estados y transiciones

### 5.1 Los tres estados

| Estado | Qué significa | Qué permite |
|---|---|---|
| `pending` | Nadie ha empezado la renovación (o es un documento nuevo) | Empezar el trámite; editar; enlazar evento; archivar |
| `in_progress` | La familia está con el papeleo (ciclo abierto en `document_renewals`) | Cerrar con la fecha nueva; cancelar y volver a `pending`; editar |
| `renewed` | El ciclo se cerró con fecha nueva (`renewed_at`) | Leer el historial; el barrido lo devuelve a `pending` cuando llega su primera ventana |

**`caducado` no es un estado.** Es una marca derivada de `expires_on < hoy`: un documento puede
estar `pending` y caducado a la vez, y la lista lo dice («caducado hace 12 días»). Inventar un
cuarto estado obligaría a escribirlo con un job y a decidir qué pasa si el usuario renueva «hacia
atrás»; la fecha ya lo dice todo.

### 5.2 Transiciones válidas

| Desde | Hasta | Quién | Efecto |
|---|---|---|---|
| — | `pending` | alta | Nace con o sin caducidad (§5.3) |
| `pending` | `in_progress` | `start` | Abre ciclo en `document_renewals` (`started_on = hoy`) |
| `in_progress` | `pending` | `cancel` | Cierra el ciclo sin renovación (`finished_on = hoy`, `expires_after = null`) |
| `in_progress` | `renewed` | `finish` con `expires_on` nueva | Cierra el ciclo (`expires_before`, `expires_after`), `renewed_at`, y **empuja `update`** si hay vínculo |
| `renewed` | `in_progress` | `start` | Ciclo nuevo antes de la ventana (se puede renovar con antelación) |
| `renewed` | `pending` | **barrido** | Rearme automático al entrar en la ventana de 60 días (§6.3) |
| cualquiera | cualquiera | archivar / desarchivar | No es un estado: es `archived_at`. Archivar no cambia `state` |

Ninguna otra transición. El caso de uso las implementa con `UPDATE … WHERE state = <esperado>` para
que dos pestañas no se pisen, y con un test de tabla con todas las parejas, válidas e inválidas.

### 5.3 Documentos sin caducidad

Un documento puede no tener `expires_on` (un título que no caduca, o una fecha que nadie recuerda).
Entonces: no avisa, no se ofrece para evento, la lista lo marca «sin caducidad» y se queda en
`pending`. Es un registro, no una renovación; no se le inventa una fecha para que el calendario
tenga algo que pintar.

### 5.4 Renovar y el historial

Renovar **no** borra nada: escribe una fila de `document_renewals` y mueve `expires_on`. La lista
enseña el historial («caducaba el 03/03/2026 · renovado el 18/02/2026 · caduca el 03/03/2036») y el
documento vuelve a `pending` en su siguiente ventana. Si la caducidad nueva es anterior o igual a
la vigente, el caso de uso rechaza con `expiry_not_advanced`: una renovación que no avanza es un
error de tecleo, y un aviso que se dispara en bucle.

## 6. Avisos propios

### 6.1 Calendario

Tres ventanas, fijas: **60, 30 y 7 días antes** de `expires_on`. Se calculan sobre fechas de
calendario en la zona de la instancia. Después de `expires_on`, silencio: el documento está
caducado y la lista lo dice. **(Una cuarta ventana el día de la caducidad está en el backlog, no en
v1: el propietario pidió tres avisos y este sprint no añade un cuarto por su cuenta.)**

### 6.2 La regla: una ventana alcanzada, un aviso, por caducidad

El barrido diario, para cada documento con caducidad, no archivado, con avisos encendidos, sin
supresión y con `expires_on >= hoy`:

1. Calcula las ventanas **alcanzadas**: `w` tal que `expires_on - w <= hoy`, es decir, las que ya
   han empezado porque quedan `w` días o menos.
2. Descarta las que ya tienen fila en `document_notices` para esa `expires_on`.
3. Si queda alguna, elige la **menor** (la más cercana a la caducidad: si hoy ya está a 6 días, no
   manda el aviso de 30, manda el de 7) y emite **un** aviso.
4. Inserta la fila del aviso en la misma transacción. Si otra ejecución del job, u otra pestaña,
   insertó antes, el `unique` la rechaza y no hay segundo aviso.

Consecuencias, que se aceptan y se prueban:

- Un documento creado con 45 días por delante entra ese mismo día en la ventana de 60 y **avisa
  una vez, en el alta**. El texto dice los días reales que quedan («caduca en 45 días»), no «60»,
  así que no miente; la ventana de 30 llegará a su día. Un documento creado a 100 días no avisa
  hasta que faltan 60.
- Un documento cuya caducidad se adelanta dos años avisa de la ventana que toque; las ventanas
  viejas no se repiten porque su `expires_on` ya no es la vigente.
- Una renovación abre un ciclo nuevo: la clave `(documento, ventana, expires_on)` cambia y los tres
  avisos vuelven a estar disponibles.
- Nunca hay dos avisos el mismo día para el mismo documento: el paso 3 elige uno.

### 6.3 Rearme de un documento renovado

Un documento `renewed` vuelve solo a `pending` en el barrido cuando
`expires_on - 60 <= hoy`, es decir, el día en que su primera ventana se abre. Ese mismo barrido,
en la pasada siguiente, emite el aviso de 60. Es la única transición automática del módulo y tiene
su test: renovar hoy un documento que caduca en 2036 lo deja en `renewed` durante años y lo rearma
sin intervención cuando toca. Un documento renovado con caducidad a menos de 60 días se rearma en
la misma pasada.

### 6.4 Quién recibe el aviso

| Caso | Destino |
|---|---|
| El titular tiene `user_id` | Ese usuario (`target: user`, `subject_id`) |
| El titular no tiene usuario | Quien creó el documento (`created_by`) |
| Ni titular ni autor tienen usuario (perfiles borrados, D16) | Nadie: el job no emite y la lista lo sigue mostrando |

Nunca se avisa a toda la casa: un aviso de renovación es para quien puede actuar. El registro
guarda `subject_user_id`, así que el historial dice a quién se avisó.

### 6.5 El job y el outbox

- **`notice_sweep`**, cron `0 7 * * *` (UTC, como todos los jobs de módulo; el despachador evalúa
  el cron en UTC y **no** conoce la zona de la instancia — es una limitación de la plataforma y se
  acepta: el aviso cae por la mañana en Europa y de madrugada en América).
- El SQL del módulo no puede escribir el outbox del Core. Devuelve
  `{ "notices": [{ type, target: "user", subject_id, resource, notify: ["push"] }] }` y el
  despachador los encola en la misma transacción que las marcas
  ([`module-system.md` §jobs](../../ai/module-system.md)).
- `type` = `<key>.document_expiring`, dentro del namespace del módulo.
- `resource` = `{ "document_id", "kind", "holder_name", "days_left", "window_days" }`. **Sin número,
  sin emisor, sin asunto.**
- El tipo de notificación que cada dispositivo silencia es **`<key>.renewal`** (un solo interruptor
  para las tres ventanas): se añade al catálogo del Core
  (`packages/core/src/notifications/catalog.ts`) y a la etiqueta de la app (§11.2).

### 6.6 Textos de notificación

La clave es el texto inglés; las nueve traducciones viven en el catálogo general
(`packages/i18n/`) para la interfaz y en el catálogo de notificaciones del Core para la etiqueta del
interruptor. El cuerpo se compone en el cliente con `{document}` (etiqueta del tipo + titular) y
`{days}` (los días reales que quedan).

| Clave (en) | en | es | ca | it | fr | de | pt | gl | eu |
|---|---|---|---|---|---|---|---|---|---|
| `{document} expires in {days} days` | `{document} expires in {days} days` | `{document} caduca en {days} días` | `{document} caduca en {days} dies` | `{document} scade tra {days} giorni` | `{document} expire dans {days} jours` | `{document} läuft in {days} Tagen ab` | `{document} expira em {days} dias` | `{document} caduca en {days} días` | `{document} {days} egun barru iraungiko da` |
| `Document renewals` | `Document renewals` | `Renovaciones de documentos` | `Renovacions de documents` | `Rinnovi di documenti` | `Renouvellements de documents` | `Dokumentenerneuerungen` | `Renovações de documentos` | `Renovacións de documentos` | `Dokumentuen berritzeak` |
| `Renew: {document} ({holder})` | `Renew: {document} ({holder})` | `Renovar: {document} ({holder})` | `Renovar: {document} ({holder})` | `Rinnovare: {document} ({holder})` | `Renouveler : {document} ({holder})` | `Erneuern: {document} ({holder})` | `Renovar: {document} ({holder})` | `Renovar: {document} ({holder})` | `Berritu: {document} ({holder})` |

La tercera es el **título del evento** cuando se enlaza (§7.8).

### 6.7 Etiquetas de tipo y de estado (los nueve idiomas)

| `kind` | en | es | ca | it | fr | de | pt | gl | eu |
|---|---|---|---|---|---|---|---|---|---|
| `identity_card` | Identity card | DNI | DNI | Carta d'identità | Carte d'identité | Personalausweis | Documento de identificação | DNI | NAN |
| `passport` | Passport | Pasaporte | Passaport | Passaporto | Passeport | Reisepass | Passaporte | Pasaporte | Pasaporte |
| `driving_licence` | Driving licence | Carnet de conducir | Carnet de conduir | Patente di guida | Permis de conduire | Führerschein | Carta de condução | Carnet de conducir | Gidabaimena |
| `vehicle_inspection` | Vehicle inspection | ITV | ITV | Revisione auto | Contrôle technique | Hauptuntersuchung | Inspeção periódica | ITV | ITV |
| `insurance` | Insurance | Seguro | Assegurança | Assicurazione | Assurance | Versicherung | Seguro | Seguro | Asegurua |
| `visa` | Visa | Visado | Visat | Visto | Visa | Visum | Visto | Visado | Bisa |
| `other` | Other | Otro | Altre | Altro | Autre | Sonstiges | Outro | Outro | Beste bat |

| `state` | en | es | ca | it | fr | de | pt | gl | eu |
|---|---|---|---|---|---|---|---|---|---|
| `pending` | Pending | Pendiente | Pendent | In attesa | En attente | Ausstehend | Pendente | Pendente | Zain |
| `in_progress` | In progress | En trámite | En tràmit | In corso | En cours | In Bearbeitung | Em processo | En trámite | Izapidetzen |
| `renewed` | Renewed | Renovado | Renovat | Rinnovato | Renouvelé | Erneuert | Renovado | Renovado | Berrituta |
| `expired` (derivado) | Expired | Caducado | Caducat | Scaduto | Expiré | Abgelaufen | Expirado | Caducado | Iraungita |

## 7. El enganche con el módulo de eventos

### 7.1 El puerto (forma fijada, común a los dos sprints)

Vive en `packages/core` y **lo implementa el módulo de eventos**; se enciende en el sprint 27. Este
módulo lo recibe inyectado y **nunca importa** `packages/events`. El precedente de forma es
`packages/core/src/api/admin-actions.ts`: un puerto con operaciones mínimas y dos implementaciones,
la de Postgres (o la del módulo) y un doble en memoria para tests.

```ts
// packages/core/src/events/link-port.ts

export interface EventLinkInput {
  moduleKey: string;
  recordId: string;
  title: string;
  startsAt: string;
  reminders: { value: number; unit: "hours" | "days" }[];
}

export interface EventLinkSource {
  moduleKey: string;
  recordId: string;
  field: string;
}

export interface EventLinkPort {
  /** ¿Puede este llamante enlazar eventos ahora mismo? Instalado, activo y con acceso. */
  available(): Promise<boolean>;
  create(source: EventLinkSource, input: EventLinkInput): Promise<void>;
  update(source: EventLinkSource, input: EventLinkInput): Promise<void>;
  remove(source: EventLinkSource): Promise<void>;
}
```

Reglas del contrato, que **ambos** sprints cumplen:

- **`source` es la identidad del vínculo**: `{ moduleKey, recordId, field }`. `moduleKey` y
  `recordId` se repiten dentro de `EventLinkInput` porque la forma está fijada; el módulo de eventos
  valida que coincidan y rechaza con `event_link_source_mismatch` si no.
- **`create` es idempotente por `source`**: dos `create` con el mismo `source` dejan **un** evento.
  Es lo que hace segura la reconciliación (§7.6) y el reintento de un alta que ya se aplicó.
- **`update` y `remove` son idempotentes**: actualizar un vínculo que no existe equivale a crearlo;
  borrar uno que no existe es un éxito silencioso. Sin esa tolerancia, un reintento tras un timeout
  se convierte en un error que nadie puede resolver.
- **Sin `security definer`, sin SQL cruzado, sin FK**: el puerto es una llamada de aplicación.
- **Nada de datos personales en el puerto**: viaja un título, una fecha y recordatorios; nunca el
  número ni el emisor.
- El Core registra la implementación al arrancar; si no hay ninguna registrada (módulo de eventos
  no instalado), el Core inyecta una **implementación nula** con `available() === false` y las tres
  operaciones como no-op. Ningún caso de uso pregunta «¿existe el módulo de eventos?»: pregunta al
  puerto.

### 7.2 Sin `requires`, y por qué

`requires` haría que documentos **no se pudiera instalar** sin eventos, y que desinstalar eventos se
**negara** mientras documentos estuviera instalado
([`module-system.md` §2](../../ai/module-system.md)). Las dos cosas son falsas para este producto:
un documento caduca aunque nadie tenga calendario, y la familia que no quiera el módulo de eventos
debe poder prescindir de él. La dependencia aquí es **opcional y se degrada**: el puerto nulo es el
estado normal, no el excepcional, y el módulo entero funciona sin él.

### 7.3 Un solo escritor de la fecha

**Documentos manda.** El evento guarda una proyección de la caducidad y la referencia de origen; no
es una segunda fuente de verdad.

- Alta de documento con evento pedido: `create(source, input)`.
- Cambio de caducidad (edición, renovación, adelanto): `update(source, input)` con el nuevo
  `startsAt`.
- Borrado del documento: `remove(source)` **antes** de borrar la fila.
- Renombrar el documento o cambiar el titular con vínculo: `update` con el título nuevo (el título
  se compone en el idioma de quien edita; el evento guarda el texto que recibe).
- El módulo de eventos **no reinterpreta** ni recalcula la fecha: pinta lo que la proyección dice y
  la identifica como «proyección de Documentos». Este sprint declara esa obligación; su
  implementación y su test son del 27.
- **Ninguna escritura del evento cambia `documents.expires_on`.** Editar la fecha del evento a mano
  no mueve el documento: el puerto no tiene dirección de vuelta.

### 7.4 Nunca notificar dos veces por el mismo hecho

La regla, en una frase: **un documento con un vínculo vivo no emite sus propios avisos de 60, 30 y
7; avisa el evento.**

- `notice_suppressed = true` se escribe **en la misma transacción** que el vínculo pasa a `linked`.
- El barrido de avisos propios filtra `notice_suppressed = false`; no consulta el vínculo ni el
  módulo de eventos (no puede: su SQL no alcanza otro esquema).
- Quitar el vínculo pone `notice_suppressed = false` en la misma transacción y la siguiente pasada
  del barrido emite **un** aviso: el de la ventana alcanzada más cercana (§6.2). Nunca tres de
  golpe: el que llega tarde avisa de lo que queda, no de lo que pasó.
- El evento avisa con sus recordatorios, que al crear el vínculo son 60/30/7 días (los mismos). Si
  el usuario los cambia en eventos, manda el evento: enlazar es aceptar que avise él.
- **Prueba obligatoria:** un documento con vínculo cuyo barrido se ejecuta los días de las tres
  ventanas deja `document_notices` **vacía** y el evento recibe los tres recordatorios; el mismo
  documento sin vínculo deja tres filas y ningún evento.

### 7.5 Disponibilidad: cuándo se ofrece y cuándo no

La opción «generar un evento» se ofrece **solo si las cuatro condiciones se cumplen**:

1. El módulo de eventos está **instalado**.
2. Está **activo**.
3. El usuario **tiene acceso** a él (concesión, o público y activo).
4. El documento tiene `expires_on` y no está archivado.

`available()` responde las tres primeras para el llamante de la sesión; la cuarta la comprueba el
caso de uso de documentos. Si algo falla, **no se enseña la opción** y no se muestra un error: el
documento sigue con sus avisos propios y el formulario no menciona un módulo que el usuario no
tiene. Si el usuario ya tenía un vínculo y el módulo deja de estar disponible, el detalle lo dice
(«enlace sin conexión con Eventos») y ofrece quitar el vínculo o reintentar; **no** se borra nada.

### 7.6 Reconciliación y el límite real de la plataforma

La plataforma **no tiene cron en TypeScript**: los `jobs` del manifest ejecutan funciones SQL del
esquema del módulo, sin usuario, y ese SQL no puede llamar al puerto (el instalador prohíbe
referenciar `public` o el esquema de otro módulo, `assertSafeModuleSql`). Por eso la reconciliación
tiene tres piezas y una consecuencia que se dice en voz alta:

1. **Intención primero.** Toda escritura deja el vínculo en `pending_create`, `pending_update` o
   `pending_remove` **antes** de llamar al puerto, y solo lo cierra en `linked` (o borra la fila)
   cuando el puerto responde. Un fallo deja el intento, `attempts + 1` y `last_error` con el código.
2. **Barrido SQL.** `bridge_sweep`, cada hora (`15 * * * *`), compara `documents.expires_on` con
   `synced_expires_on` y marca `pending_update` lo que derive; reintenta `pending_remove`. No llama
   a nada: deja la intención lista.
3. **Drenaje en sesión.** `reconcileLinks()` corre al abrir el módulo (lista, detalle, panel, API) y
   al guardar: pregunta `available()`, drena los pendientes y actualiza `notice_suppressed`. Es
   barato (unas pocas filas) y hace que el sistema se cure la próxima vez que alguien lo mire. A los
   cinco intentos fallidos deja de reintentar solo: el vínculo se queda en su estado, con
   `last_error`, y el detalle ofrece «reintentar» a mano.

**Consecuencia aceptada:** si el módulo de eventos está caído y nadie abre documentos, un cambio de
caducidad puede tardar en reflejarse en el evento hasta la siguiente apertura. La lista lo dice
(«evento sin sincronizar») y el detalle ofrece «reintentar». Se prefiere una deriva **visible** a un
cron inventado o a una notificación duplicada. Si el propietario quiere reconciliación sin sesión,
hace falta una operación de lectura/empuje en un cron de TypeScript del Core: no existe hoy y este
sprint **no la inventa** (se reporta como hueco de contrato, §17).

### 7.7 Desinstalar y desactivar

| Hecho | Qué pasa en documentos | Qué se prueba |
|---|---|---|
| **Desactivar** eventos | La opción deja de ofrecerse (`available()` false); los documentos y sus vínculos se conservan; el drenaje marca los vínculos `unavailable` y `notice_suppressed = false`, así que los avisos propios vuelven | Desactivar y ejecutar el barrido: llega el aviso propio; al reactivar, el vínculo se re-crea idempotente y la supresión vuelve |
| **Desinstalar** eventos | **Ningún documento se pierde**: el borrado de su esquema no toca el nuestro. Los vínculos quedan `unavailable`; los avisos propios vuelven | Desinstalar, ejecutar el barrido y listar: mismos documentos, mismos titulares, aviso propio emitido |
| **Desinstalar** documentos | Su `down` borra las seis tablas. Las proyecciones del evento quedan huérfanas y **las retira el módulo de eventos**, que para eso guarda `source`: al no encontrar `moduleKey` instalado, borra la proyección | En el 27: desinstalar documentos y comprobar que no queda ningún evento de origen `{moduleKey: <key>}` |

El `down` de documentos **no puede** llamar al puerto: es SQL. Por eso la limpieza de las
proyecciones es del lado de eventos, y por eso este contrato se declara aquí y se implementa allí.

### 7.8 Cómo se rellena el input

| Campo | Valor en este módulo |
|---|---|
| `moduleKey` | La `key` del módulo (D1) |
| `recordId` | `documents.id` |
| `title` | `Renew: {document} ({holder})` compuesto en el idioma de quien crea o edita (§6.6) |
| `startsAt` | **`expires_on` a las 09:00 de la zona de la instancia**, en ISO 8601 UTC |
| `reminders` | `[{ value: 60, unit: "days" }, { value: 30, unit: "days" }, { value: 7, unit: "days" }]`, en ese orden |
| `source.field` | `expires_on` |

La hora (09:00 local) es una constante del módulo, no un ajuste: una renovación es un asunto de día
completo y las 09:00 evitan que un recordatorio de «7 días antes» caiga la noche anterior en una
casa con miembros en husos distintos. Es la única decisión que este sprint toma sobre `startsAt`,
porque `expires_on` es una fecha y el puerto pide un instante.

## 8. Datos personales, retención y borrado

El número de un documento identifica a una persona y abre puertas. Se trata como el dato más
sensible del módulo, junto con el nombre del titular.

### 8.1 Enmascarado por construcción

1. **Listados:** devuelven `number_last4` (`•••• 1234` en la interfaz) y nunca el número. La
   proyección del listado no selecciona `document_numbers`.
2. **Detalle:** tampoco. El número solo sale por `GET /documents/{id}/number` (§10), que es la única
   consulta que toca `document_numbers`.
3. **Revelado explícito:** la respuesta lleva `Cache-Control: no-store`, no se escribe en el log de
   la petición y se limita a 60 por hora y usuario.
4. **Logs:** el caso de uso nunca registra el cuerpo de la petición ni el número; los errores usan
   `code` + mensaje inglés (ADR 0007) y `last_error` de un vínculo guarda códigos, no mensajes.
   Un test busca el número de un fixture en la salida del logger y falla si aparece.
5. **Notificaciones:** `resource` lleva tipo, titular y días; **nunca** el número ni el emisor.
6. **Eventos:** el puerto viaja con el título compuesto (tipo + titular) y la fecha; tampoco el
   número.
7. **Sin exportación en v1.** No hay CSV ni compartición, así que no hay una tercera copia que
   enmascarar; cuando exista, sale enmascarada por la misma proyección.
8. **Textos de ayuda:** el campo `subject` y el formulario avisan de no escribir ahí una matrícula ni
   un número de póliza; para eso está el número, que sí está protegido.

### 8.2 Retención

| Dato | Se conserva | Quién lo purga |
|---|---|---|
| Documento y metadatos | Mientras exista; archivar no borra | El usuario (borrado) |
| Número completo de un documento **archivado** | **30 días** desde `archived_at`, y entonces se borra la fila de `document_numbers`; `number_last4` se queda | `retention`, job diario |
| Número completo de un documento vivo | Mientras el documento no se archive | — |
| `document_notices` | Mientras el documento exista; las filas de más de **24 meses** se podan en cada pasada | `retention`, job diario |
| `document_renewals` | Mientras el documento exista | Cascada del borrado |
| Vínculo con eventos | Mientras el documento exista | Cascada del borrado (tras `remove`) |
| Copias de seguridad | Según [`docs/infrastructure.md`](../../infrastructure.md); no se toca aquí | El ciclo de copias |

Los 30 días y los 24 meses son **constantes**, no ajustes: un job corre sin sesión y no puede leer
`public.settings` (misma razón que la extracción cruda del 26). Cambiarlos es una migración con su
constante y su test.

### 8.3 Borrado

- **Archivar** (`POST /documents/{id}/archive`): sale de la lista por defecto, no avisa, no se ofrece
  para evento y su número completo caduca a los 30 días. Es la salida normal para un documento que
  ya no se usa.
- **Borrar** (`DELETE /documents/{id}`): borrado real, con cascada de números, ciclos, avisos y
  vínculo. Antes de borrar la fila, el caso de uso llama `remove(source)` si hay vínculo y el puente
  está disponible; si el puerto falla, **no se borra** y responde `event_link_sync_failed` para que
  se reintente o se quite el vínculo primero. Si el puente no está disponible, el borrado procede:
  no hay evento alcanzable que quede huérfano y el módulo de eventos retira su proyección por
  `source` (§7.7).
- **Borrar un titular** con documentos: rechazado con `holder_has_documents`. Se archiva el titular,
  no se borra la familia.
- **Borrar un usuario del Core** (D16): `holders.user_id`, `created_by`, `updated_by`, `actor_id` y
  `subject_user_id` pasan a `null`; los documentos sobreviven sin dueño de cuenta. Un documento
  cuyo titular y autor pierden su usuario sigue existiendo y la lista lo muestra; solo deja de
  avisar porque no hay a quién (§6.4).

### 8.4 Traza y auditoría

- `created_by` / `updated_by` en el documento; `actor_id` en cada ciclo; `subject_user_id` en cada
  aviso. Es la traza del módulo, como `movement_decisions` en el 26: **no** se escribe en
  `public.admin_actions`, porque editar el DNI de tu hijo no es una acción de administración.
- Un cambio de estado, una renovación, un archivado y un enlace o desenlace de evento dejan rastro
  con actor y fecha. Los avisos, además, guardan a quién se avisó.

### 8.5 Modelo de amenazas (resumen)

| Amenaza | Control |
|---|---|
| Un miembro lee un documento `private` de otro | RLS por vista de titular + caso de uso; suite de aislamiento |
| Un id adivinado abre otro documento | UUID + comprobación de visibilidad en el servicio; 404 uniforme, nunca 403 que confirme existencia |
| El número se filtra en un listado, un log o un aviso | Tabla aparte, proyección sin número, test del logger y `resource` acotado |
| Un cliente MCP lee números | El MCP no tiene ruta al revelado (§10.2) |
| Una URL revelada queda en caché o en el historial | `no-store`, revelado bajo demanda con un botón (no se pide al abrir la ficha), rate limit |
| Se pierde un aviso porque el módulo de eventos se desinstala | Los avisos propios vuelven (§7.7); test explícito |
| Dos avisos por el mismo hecho (documento + evento) | Supresión transaccional (§7.4); test explícito |
| Copia de seguridad con números | Cifrado en reposo del proveedor y retención de copias ([`docs/infrastructure.md`](../../infrastructure.md)); el número de un archivado se purga también en la copia cuando la política de copias lo permita — límite declarado, no resuelto en v1 |

## 9. Desinstalación limpia

1. **`down` en orden inverso** (`1.2.0 → 1.1.0 → 1.0.0`): borra el vínculo, los avisos, los ciclos,
   los números, los documentos, los titulares y las vistas; el instalador limpia ajustes,
   traducciones y registro.
2. **Nada de `public`:** el módulo no escribe en el Core, así que desinstalar no deja restos fuera
   de su esquema salvo los que el instalador ya limpia.
3. **Proyecciones huérfanas:** las retira el módulo de eventos (§7.7). Este sprint lo declara como
   obligación del puente y lo prueba en la tarea 06 con el doble: un `remove` pendiente no puede
   quedar como evento vivo.
4. **Reinstalar:** el esquema se crea de cero y los datos no vuelven (el `down` los borró). El
   instalador es idempotente en ajustes y traducciones.
5. **Desactivar no desinstala:** el esquema y los datos se conservan; el módulo no se sirve, sus
   jobs no corren y no avisa nadie. Los eventos del módulo de eventos que apuntaban a documentos
   siguen existiendo en su esquema: son suyos, y su diseño decide qué hacer con ellos (§17, D7).

## 10. API v1 y MCP

### 10.1 API

Ruta canónica `/<slug>` (slug de D1), `moduleKey: "<key>"`. **Dos scopes**: `<key>:read` y
`<key>:write`. Envelope de error del ADR 0007; ids en la URL; paginación por cursor en los listados;
escrituras idempotentes con `withIdempotency` (migración 0047).

| Método | Ruta | Scope | Qué hace |
|---|---|---|---|
| GET | `/documents` | `<key>:read` | Listado por titular, tipo, estado y ventana; incluye `days_left` y `number_last4` |
| POST | `/documents` | `<key>:write` | Alta; devuelve el documento y `event_link: offered\|linked\|unavailable` |
| GET | `/documents/{id}` | `<key>:read` | Detalle sin número; estado del vínculo y último aviso |
| PATCH | `/documents/{id}` | `<key>:write` | Edición; si cambia `expires_on`, `update` al evento |
| DELETE | `/documents/{id}` | `<key>:write` | Borrado; `remove` al evento antes (§8.3) |
| GET | `/documents/{id}/number` | `<key>:read` | **Único camino al número completo**; `no-store`; 60/hora |
| POST | `/documents/{id}/renewal` | `<key>:write` | `{ action: "start"\|"finish"\|"cancel", expires_on? }` |
| POST | `/documents/{id}/archive` | `<key>:write` | Archiva (`{ archived: true\|false }`) |
| POST | `/documents/{id}/event` | `<key>:write` | Crea el vínculo; exige `available()`; idempotente por `source` |
| DELETE | `/documents/{id}/event` | `<key>:write` | Quita el vínculo y reanuda avisos propios |
| GET | `/holders` | `<key>:read` | Titulares con recuento de documentos |
| POST | `/holders` | `<key>:write` | Alta de titular |
| PATCH | `/holders/{id}` | `<key>:write` | Nombre, `user_id`; archivar |

- `pnpm check:openapi` es la puerta: toda ruta publicada en `docs/api/openapi.json` y en el DTO de la
  app.
- Rate limits: revelado de número 60/hora por usuario; lectura 120/minuto; escritura 60/minuto
  (heredan el límite de la instancia).
- Códigos nuevos del dominio: `holder_has_documents`, `expiry_not_advanced`,
  `invalid_renewal_transition`, `event_link_unavailable`, `event_link_sync_failed`,
  `document_archived`, `private_requires_holder_user`.

### 10.2 MCP — **decisión abierta (D2)**

El propietario **no ha respondido** si este módulo expone MCP. El spec declara la sección y la forma
recomendada, y **no la da por hecha**; **D2 bloquea la tarea del manifest** (02), porque `mcp_tools`
es parte del manifest y el catálogo congelado (`docs/mcp/catalogue.snapshot.json`) cambia con él.

**Recomendación (a confirmar por el propietario):**

- **Solo lectura.** Dos tools, ambas `kind: read`, `audience: user`, `exposure: default`, scope
  `<key>:read` (nunca uno de escritura: el schema lo rechaza).
- Nunca hay tool de escritura en v1: crear un documento desde un asistente es exactamente la ruta
  que este sprint no abre sin una bandeja de revisión, igual que el 26 con los movimientos.

El nombre de cada tool usa la `key` con guiones bajos (`^[a-z][a-z0-9_]{0,62}$`, el mismo patrón que
exige el manifest).

| Tool | Entrada | Qué responde |
|---|---|---|
| `<key>_list_documents` | `holder_id?`, `kind?`, `state?`, `expiring_within_days?`, `cursor?` | Documentos visibles con tipo, titular, caducidad, días que quedan y si tienen evento. **Sin número.** |
| `<key>_get_document` | `document_id` | Un documento con su estado, historial de ciclos y estado del vínculo. **Sin número, sin ruta al revelado.** |

- `mcp.description`: «Family documents, their holders and when each one expires.»
- `mcp.questions`: «Which documents expire in the next three months?», «When does my passport
  expire?», «What is still pending renewal?».
- `docs/mcp.md` del paquete con su sección por tool, y el snapshot del catálogo regenerado en el
  mismo PR.

Si D2 responde **no**, no hay `mcp`, no hay `mcp_tools`, no hay `docs.mcp` y no hay tarea 12; el
manifest queda más corto y el resto del sprint no cambia.

## 11. Superficies

Regla de [`client-parity.md`](../../conventions/client-parity.md): cada tarea declara las tres.

### 11.1 Panel (`apps/admin`, `/panel`)

| Pantalla | Qué ofrece |
|---|---|
| **Resumen** (`/panel/<key>`) | Qué caduca en 90 días, qué está en trámite, qué está caducado; titular y tipo; aviso de vínculos sin sincronizar |
| **Documentos** (`/panel/<key>/documents`) | Listado con filtros (titular, tipo, estado, ventana), número enmascarado, `days_left`, chip de evento |
| **Detalle** (`/panel/<key>/documents?document=<id>`) | Ficha, botón de revelado del número, cronología de ciclos y avisos, enlace o desenlace de evento, renovar, archivar, borrar |
| **Alta y edición** | Formulario con la pregunta del evento cuando hay caducidad y `available()`; visible que enlazar traspasa los avisos |
| **Titulares** (`/panel/<key>/holders`) | Alta, renombrado, vinculación a un usuario, archivo |
| **Ajustes** (`/panel/modules/<key>`) | Avisos encendidos y visibilidad por defecto; el estado del puente (disponible o no) en solo lectura |
| **Dashboard** | Widget `<key>.metric`: documentos en ventana y en trámite |

El panel es de administración: lee todo y escribe con la traza del módulo (§8.4). La página es
presentacional y recibe las acciones por props, como manda el contrato de páginas de módulo.

### 11.2 App Android (`apps/android`)

| Pantalla | Qué ofrece |
|---|---|
| Módulo (`DocumentsScreen`) | Lista por caducidad, filtros por titular y estado, chip de evento |
| Detalle | Ficha, revelado del número bajo demanda, renovar, archivar, enlace de evento |
| Alta y edición | Formulario con fecha de caducidad y la pregunta del evento |
| Titulares | Selección al crear; alta rápida |
| Widget de portada | `<key>.summary`: la próxima renovación y los días que quedan |

- Aviso push `<key>.document_expiring` con el texto de §6.6 y la etiqueta del interruptor
  `<key>.renewal` en `notificationTypeLabel` (`NotificationModel.kt`).
- El cambio llega al APK: sube `versionName`/`versionCode` y su entrada en `Changelog.kt` (español e
  inglés).
- No lleva en v1: ajustes del módulo ni administración de titulares más allá del alta rápida; eso
  vive en el panel, como dejó la administración el sprint 22.

### 11.3 PWA (`/app`)

| Pantalla | Qué ofrece |
|---|---|
| `/app/<key>` | Lista por caducidad y estado |
| `/app/<key>/document` | Detalle, revelado, renovar, enlace de evento |
| `/app/<key>/new` | Alta y edición |

Sin widgets ni FCM (limitación de la PWA, sprint 22). El push del navegador no entra en v1: el
aviso llega a la app Android; en la PWA se ve la lista y el contador.

## 12. Manifest (borrador)

Todos los `<key>` y `<slug>` los resuelve D1 antes de la tarea 02. `requires` **no aparece**: no hay
dependencia declarada de ningún módulo (§7.2). `mcp` y `mcp_tools` se incluyen **solo si D2 dice
sí** (§10.2):

```jsonc
{
  "key": "<key>",
  "name": "<Name>",
  "branding": {
    "description": "Family documents, their holders and when each one expires.",
    "icon": "assets/icon.svg",
    "color": "amber"
  },
  "version": "1.2.0",
  "contract": 1,
  "is_public": false,
  "migrations": [
    { "version": "1.0.0", "up": "./sql/001-init.sql", "down": "./sql/001-init.down.sql", "digest": "sha256:0000000000000000000000000000000000000000000000000000000000000000", "down_digest": "sha256:0000000000000000000000000000000000000000000000000000000000000000" },
    { "version": "1.1.0", "up": "./sql/002-renewals.sql", "down": "./sql/002-renewals.down.sql", "digest": "sha256:0000000000000000000000000000000000000000000000000000000000000000", "down_digest": "sha256:0000000000000000000000000000000000000000000000000000000000000000" },
    { "version": "1.2.0", "up": "./sql/003-event-links.sql", "down": "./sql/003-event-links.down.sql", "digest": "sha256:0000000000000000000000000000000000000000000000000000000000000000", "down_digest": "sha256:0000000000000000000000000000000000000000000000000000000000000000" }
  ],
  "settings": [
    {
      "category": "<snake_case_key>",
      "label": "<Name>",
      "icon": "file",
      "sort_order": 95,
      "settings": [
        { "key": "notices_enabled", "type": "bool", "default": true, "label": "Renewal reminders", "help": "Send the 60, 30 and 7 day reminders for documents that have no linked event.", "is_public": false, "is_secret": false, "mcp_access": "none", "sort_order": 10 },
        { "key": "default_visibility", "type": "string", "default": "household", "label": "Default visibility", "help": "household or private.", "is_public": false, "is_secret": false, "mcp_access": "none", "sort_order": 20 }
      ]
    }
  ],
  "i18n": ["en", "es", "ca", "it", "fr", "de", "pt", "gl", "eu"],
  "scopes": ["<key>:read", "<key>:write"],
  "events": [
    { "type": "<key>.document_expiring", "target": "user", "notify": ["push"] }
  ],
  "jobs": [
    { "key": "notice_sweep", "schedule": "0 7 * * *", "fn": "job_notice_sweep", "timeout_seconds": 60 },
    { "key": "bridge_sweep", "schedule": "15 * * * *", "fn": "job_bridge_sweep", "timeout_seconds": 60 },
    { "key": "retention", "schedule": "30 3 * * *", "fn": "job_retention", "timeout_seconds": 60 }
  ],
  "admin_pages": [
    { "route": "overview", "label": "Documents overview", "icon": "file", "group": "module", "role": "admin" },
    { "route": "documents", "label": "Documents", "icon": "file", "group": "module", "role": "admin" },
    { "route": "holders", "label": "Holders", "icon": "user", "group": "module", "role": "admin" }
  ],
  "admin_screens": [
    { "key": "documents", "title": "Documents", "api_route": "/api/v1/<slug>/documents" }
  ],
  "dashboard_widgets": [
    { "key": "<key>.summary", "type": "summary", "surface": "app", "title": "Next renewal", "icon": "file", "order": 40, "data_fn": "widget_summary" },
    { "key": "<key>.metric", "type": "metric", "surface": "panel", "title": "Renewals in window", "icon": "file", "order": 95, "data_fn": "widget_metric" }
  ],
  "app_actions": [
    { "key": "new_document", "label": "New document", "icon": "add", "screen": "new_document" }
  ],
  "docs": {
    "readme": "README.md",
    "api": "docs/api.md",
    "settings": "docs/settings.md",
    "events": "docs/events.md"
  }
}
```

- `contract: 1` y los `digest`/`down_digest` se rellenan al implementar.
- `docs.mcp` se añade solo con D2 afirmativa.
- `demo` (`seed_fn`/`clear_fn`) se añade en la tarea de cierre con tres documentos ficticios, como el
  resto de módulos de la instancia.
- `app: { "visible": true }` es el defecto y no se escribe; el módulo tiene pantallas móviles.

## 13. i18n

- **Nueve locales** (`en, es, ca, it, fr, de, pt, gl, eu`); `en` siempre.
- Etiquetas de tipo, estado, avisos y títulos de evento: `packages/<key>/locales/<locale>.json`, con
  el texto inglés como clave; el instalador las copia a `public.translations` con
  `source = 'module:<key>'`.
- Textos de interfaz (formulario, lista, estados del vínculo, errores): catálogo general
  `packages/i18n/catalog.en.json` y sus ocho traducciones; `pnpm i18n:scan` y `pnpm i18n:check` son la
  puerta. Ningún literal inglés en JSX.
- La etiqueta del interruptor de notificaciones (`Document renewals`) va al catálogo de notificaciones
  del Core y a `notificationTypeLabel` de la app: una cadena nueva, nueve idiomas, venga del cliente
  que venga.
- Los errores nuevos usan `code` + mensaje inglés (ADR 0007) y traducción en los nueve.
- Las fechas se formatean con los helpers de ADR 0008 en el idioma de la petición; nunca se sirve una
  fecha ya formateada.

## 14. Pruebas y criterios de aceptación

### 14.1 Pruebas

| Nivel | Qué |
|---|---|
| Dominio (90/80) | Máquina de estados (tabla completa, válidas e inválidas), ventana alcanzada, rearme, cálculo de `days_left` con la zona de la instancia, composición del título |
| Puertas (85/75) | zod del alta y del `PATCH`, autorización por scope, `DELETE` con vínculo, envelope sin fugas |
| RLS | Suite por tabla: un documento `private` no se ve desde otro usuario; las cuatro tablas hijas heredan la visibilidad |
| Números | El listado no selecciona `document_numbers`; el logger no contiene el número del fixture; el aviso no lo lleva; `no-store` en el revelado |
| Avisos | Las tres ventanas avisan una vez; repetir el job no duplica; creado a 45 días avisa una vez; renovado no avisa y rearma a 60; archivado y caducado no avisan; sin destinatario no emite |
| Puente | Doble en memoria del puerto: los seis casos de §7 (matriz de aceptación) y `available()` en falso no ofrece nada ni rompe el alta |
| Migraciones | `up` y `down`, instalación y desinstalación, digests |
| E2E | Alta con caducidad → aviso → renovar → nuevo ciclo; alta con evento → tres recordatorios en el evento y cero avisos propios |

### 14.2 Criterios de aceptación del sprint

1. Un documento con evento vinculado **no** emite avisos de 60/30/7 y el evento sí; sin vínculo, el
   documento emite los tres y el evento no existe.
2. Cambiar la caducidad de un documento vinculado actualiza el evento; borrar el documento borra el
   evento; desinstalar eventos no pierde ningún documento; desactivar eventos deja de ofrecer la
   opción y devuelve los avisos propios.
3. El número completo no aparece en ningún listado, log, notificación ni respuesta de MCP; el
   revelado es la única ruta y no se cachea.
4. Una renovación mueve la caducidad, deja historial y reinicia el calendario de avisos; una
   caducidad que no avanza se rechaza.
5. Panel, app Android y PWA ofrecen alta, detalle, renovación y enlace de evento; las cadenas existen
   en los nueve idiomas.
6. `pnpm lint`, `pnpm tsc`, `pnpm test`, build del admin, `:app:testDebugUnitTest`, `i18n:check`,
   `check:openapi` y `check:ai-docs` en verde, y `scripts/verify-local.sh` ejecutado.
7. Auditoría de seguridad (OWASP) sin hallazgos altos abiertos.
8. El manifest no declara `requires`; el módulo instala, activa y desinstala solo, sin el de eventos.
9. D1 cerrada antes de la tarea 02; D2 cerrada antes de la tarea 02 (bloquea `mcp_tools`).
10. Un documento archivado pierde su número completo a los 30 días y conserva el truncado; `down`
    deja el esquema sin restos.

## 15. Desglose de tareas

Cada tarea es pequeña, ordenada y con su aceptación. La columna «Superficies» dice qué toca de
panel / app / PWA; `—` es «no cambia», nunca silencio.

| # | Tarea | Depende de | Superficies (panel / app / PWA) | Aceptación |
|---|---|---|---|---|
| 01 | Core: puerto `EventLinkPort` y registro nulo | — | — | El doble en memoria pasa la suite del contrato; sin implementación registrada `available()` es `false` y las operaciones son no-op; ningún módulo importa otro módulo |
| 02 | Manifest, paquete y migración 1.0.0 (titulares, documentos, tipos, visibilidad, RLS, locales) | D1, D2, 01 | Panel: resumen y alta · App: pantalla del módulo · PWA: `/app/<key>` | Instalar/activar/desinstalar limpio; aislamiento `private`; 7 tipos y 3 estados × 9 idiomas y el test que cuenta coincide |
| 03 | Números de documento: tabla aparte, `number_last4`, revelado | 02 | Panel, app y PWA: campo y botón de revelado | Un listado nunca devuelve el número; el test del logger no lo encuentra; el revelado es `no-store` y 60/hora |
| 04 | Máquina de estados e historial de ciclos (1.1.0) | 02 | Las tres: renovar, cancelar, archivar | Tabla de transiciones en verde; renovar conserva el ciclo; `expiry_not_advanced` rechaza |
| 05 | Avisos propios: job diario, ventanas 60/30/7, rearme, kind `<key>.renewal` | 04 | Panel: historial · App: etiqueta del interruptor · PWA: — | Una ventana avisa una vez; repetir el tick no duplica; renovado rearma a 60; sin destinatario no emite |
| 06 | Enganche con eventos (1.2.0): vínculo, sonda, supresión, barrido y drenaje | 01, 05 | Las tres: pregunta al alta y en el detalle | Los seis casos de la matriz: caducidad→`update`, borrar→`remove`, desinstalar→nada perdido, desactivar→no se ofrece, vinculado→cero avisos propios, reintento→un evento |
| 07 | Retención, borrado y desinstalación limpia | 03, 06 | Panel: aviso de retención · App/PWA: — | Archivado pierde el número a 30 días y conserva `last4`; borrar deja cero filas y cero proyecciones; poda de avisos a 24 meses |
| 08 | API `/<slug>`, scopes, idempotencia y OpenAPI | 04, 06, 07 | App y PWA lo consumen | `check:openapi` verde; escritura repetida no duplica; envelope ADR 0007; el número solo sale por su ruta |
| 09 | Panel: documentos, detalle, titulares, ajustes y widget | 08 | Panel | Cada ruta abre con sesión; el alta pregunta por el evento solo con `available()`; el widget cuenta la ventana |
| 10 | App Android: módulo, detalle, alta, renovación y enlace | 08 | App | APK con `versionName` y `Changelog.kt`; el alta pregunta por el evento; sin acceso no aparece la opción |
| 11 | PWA: lista, detalle, alta y enlace | 08 | PWA | Mismo flujo que la app sin widgets ni FCM |
| 12 | MCP de solo lectura (solo si D2 dice sí): `<key>_list_documents`, `<key>_get_document`, `docs/mcp.md` y catálogo | D2, 08 | — (MCP) | Las dos responden con `<key>:read`; ninguna `write`; no hay ruta al número; el snapshot del catálogo pasa |
| 13 | Landing, docs del paquete, demo y auditoría de seguridad | todas | Panel: docs del módulo · App/PWA: — · landing pública | La landing solo afirma lo entregado; auditoría sin altos abiertos; `verify-local.sh` |

**Orden y dependencias.** 02 no arranca sin D1 y D2; 12 no existe si D2 es «no». 06 es la tarea
grande del sprint y la única que toca el puerto por los dos lados: si el sprint 27 aterriza el puerto
primero, 01 se reduce a reutilizarlo y solo se añade el lado de documentos (se comprueba al empezar,
no se asume).

## 16. Fuera de alcance y backlog

Al cerrar el sprint, lo que no entre se anota en [`backlog.md`](../backlog.md) (por el
propietario, no por este documento): adjunto con storage (§2.1), cuarta ventana de aviso el día de la
caducidad, validación por país del número, exportación enmascarada, pertenencia multi-familia,
reconciliación del puente sin sesión (§7.6) y adjuntos en MCP.

## 17. Decisiones abiertas y recomendaciones

**D1 y D2 están abiertas. Las dos bloquean la tarea 02** (la `key` se fija en la primera migración;
`mcp_tools` es parte del manifest). Ninguna otra bloquea la aprobación del diseño.

| # | Decisión | Estado | Recomendación |
|---|---|---|---|
| **D1** | `key` técnica, nombre público y slug de API | **Abierta** | La fija el propietario antes de la tarea 02. La `key` no se renombra sin migración: nombra el esquema, el paquete, los ajustes, `/panel/<key>` y el `openModule` de la app. El nombre es solo marca y se traduce |
| **D2** | ¿Expone MCP? | **Abierta** | **Sí, solo lectura**: dos tools con `<key>:read`, `audience: user`, `exposure: default`, sin ruta al número y sin escritura en v1 (§10.2). Si es «no», el manifest queda sin `mcp` ni `mcp_tools` y no hay tarea 12 |
| **D3** | Visibilidad por defecto y audiencia | Recomendación | `household` por defecto, `private` por documento; «cualquier autenticado» = la familia de la instancia. Multi-familia es otro diseño |
| **D4** | Adjunto con fichero | Recomendación | Fuera de v1. Depende de storage (§2.1); no se reserva bucket |
| **D5** | Ventanas de aviso | Recomendación | 60, 30 y 7 días fijos, constantes del módulo; cambiarlas es una migración. Sin cuarta ventana en v1 |
| **D6** | Quién recibe el aviso | Recomendación | El usuario del titular; si no lo tiene, el autor; si no hay ninguno, nadie. Nunca toda la casa |
| **D7** | Qué hace el módulo de eventos con proyecciones de un módulo desinstalado | Recomendación | Las retira él, por `source` (§7.7). Su diseño lo implementa y lo prueba |
| **D8** | Hora del evento de renovación | Recomendación | `expires_on` a las 09:00 de la zona de la instancia (§7.8), constante del módulo |
| **D9** | Alcance del demo | Recomendación | Tres documentos ficticios (DNI, ITV y un seguro) con titulares y una renovación, en la demo de la instancia, en la tarea de cierre |

### 17.1 Huecos de contrato encontrados al escribir este diseño

Se reportan en vez de inventar:

1. **El puerto no tiene lectura.** Sin una operación de consulta no se puede detectar deriva
   *dentro* del módulo de eventos (alguien edita la fecha del evento a mano). Se mitiga con la
   obligación de que el evento trate la fecha proyectada como de solo lectura y con el reempuje de
   nuestra propia intención; si el 27 no puede garantizarlo, hace falta una operación de lectura y es
   una decisión nueva de los dos sprints (§7.6).
2. **No hay cron en TypeScript para módulos.** Los `jobs` son SQL y no alcanzan el puerto, así que la
   reconciliación sin sesión no existe; se sustituye por intención + barrido SQL + drenaje en sesión
   (§7.6).
3. **La desinstalación no puede llamar al puerto.** La limpieza de proyecciones es del lado de
   eventos, por obligación del puente (§7.7).
