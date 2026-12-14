# Spec — Sprint 27: módulo de eventos familiares

**Fecha:** 2026-12-14
**Estado:** Borrador para aprobación del propietario. Nada de este documento está implementado.
**Sprint:** [`sprint-27-eventos`](README.md) · **Rama:** `sprint/27-eventos` (base `sprint/26-finanzas`)
**Base:** [sistema de módulos](../../ai/module-system.md) · [spec de diseño](../../superpowers/specs/2026-10-24-027apps-design.md) ·
[paridad de clientes](../../conventions/client-parity.md) · [DoD](../../conventions/definition-of-done.md) ·
ADR [0004](../../adr/0004-bordes-y-capa-de-aplicacion.md), [0007](../../adr/0007-manejo-de-errores.md),
[0008](../../adr/0008-fechas-y-moneda.md)
**Precedente del puente:** [`packages/core/src/api/admin-actions.ts`](../../../packages/core/src/api/admin-actions.ts)
**Módulos hermanos:** NotNow (`packages/todo`) para jobs idempotentes y notificaciones; OweNo
(`packages/owe-no`) para RLS y esquema de módulo.

---

## 1. Problema

La familia olvida fechas. Un cumpleaños se recuerda el mismo día, un aniversario se descubre tarde y
el vencimiento de un documento aparece cuando ya ha vencido. Nada de eso es un problema de
información: el dato existe, pero no hay un sitio donde vivan juntos el calendario, el aviso previo y
la referencia al documento que lo origina.

El propietario lo ha dicho con dos frases que fijan el producto:

> "mi idea es que el modulo de documentos te pregunte si queires generar un evento en el modulo de
> eventos y los eventos podrán tener recordatorios X horas o días antes"

La primera frase pide un **puente entre módulos**: documentos, dueño de la fecha de un documento,
ofrece crear un evento en eventos sin que ninguno de los dos conozca el esquema del otro. La segunda
pide **recordatorios configurables**, N por evento, que lleguen como notificación. El resto —el
calendario, los cumpleaños, los aniversarios, el widget— es la superficie mínima para que esas dos
piezas tengan sentido.

Hoy no existe nada de esto. El Core no tiene `birthdate` en `profiles` ni una tabla de eventos;
NotNow programa avisos de tareas, no fechas familiares; y ningún módulo puede llamar a otro sin
`requires`, que ataría los dos paquetes y rompería la instalación independiente.

## 2. Objetivo y alcance

**Objetivo.** Que cualquier miembro de la familia cree un cumpleaños, un aniversario o un
recordatorio, lo vea en un calendario compartido y en un widget de próximos, y reciba una
notificación X horas o X días antes, una sola vez. Y que un módulo dueño de una fecha pueda crear,
actualizar y borrar ese evento por un puerto de Core, sin leer el esquema de eventos ni declararlo
como dependencia.

**Dentro de v1**

- Tres tipos de evento propios: `birthday`, `anniversary` (anuales) y `reminder` (una vez).
- Un cuarto tipo, `source`: la proyección de un evento creado por otro módulo por el puente.
- Participantes como texto libre, con `user_id` opcional; el cumpleaños no vive en el perfil.
- Recordatorios `{ value, unit }` con `unit` en `hours` o `days`, N por evento (máximo 5), una
  notificación por recordatorio y ocurrencia, idempotente.
- Calendario de mes y lista de próximos en panel, app Android y PWA.
- Widget de próximos en el panel y en la app.
- Zona `Europe/Madrid` para el calendario y los recordatorios.
- El puerto `EventLinkPort` en Core, implementado por este módulo y probado con un consumidor falso.
- Retención y desinstalación limpias; ni un aviso después de desinstalar.

**Fuera de v1**

- Eventos privados o por subgrupo familiar: el calendario es de toda la instancia (D5).
- Recurrencia semanal, mensual o por intervalo: solo `yearly` para cumpleaños y aniversarios (D8).
- Múltiples destinatarios por recordatorio: el aviso va al dueño del evento (D3).
- Editar el contenido de un documento desde eventos: el puente proyecta una fecha y un título.
- Sincronización con calendarios externos (CalDAV, Google Calendar, ICS).
- Push web en la PWA: la PWA no tiene FCM (precedente del sprint 22); el aviso se ve en la lista de
  la app.
- Avisos de «evento creado» o «fecha cambiada»: v1 solo notifica recordatorios.
- Un `birthdate` en `profiles` o una migración de Core por el cumpleaños (D4).
- Escritura por MCP: D2 está abierta y la recomendación es solo lectura.

## 3. Decisiones del propietario (cerradas, no se reabren)

1. **El puente nace en documentos, no en eventos.** Documentos pregunta «¿quieres generar un evento?»
   y el evento se crea en el módulo de eventos. El 27 entrega el puente y lo prueba con un
   consumidor falso; el 28 conecta documentos.
2. **Recordatorios configurables por evento.** Cada evento puede tener recordatorios a **X horas o X
   días antes**; llegan como notificación. La unidad es `hours` o `days`, el valor es un entero
   positivo, y un evento puede tener varios.
3. **El módulo es independiente.** Eventos no declara `requires` a documentos ni a ningún otro
   módulo, y no lee su esquema. La integración es un puerto de Core ofrecido solo si el módulo está
   instalado, activo y el llamante tiene acceso.

La frase literal del propietario, que manda sobre cualquier interpretación:

> "mi idea es que el modulo de documentos te pregunte si queires generar un evento en el modulo de
> eventos y los eventos podrán tener recordatorios X horas o días antes"

## 4. Glosario y piezas

| Pieza | Qué es |
|---|---|
| **Evento** | Una fecha con título y tipo. `birthday`/`anniversary` son anuales; `reminder` es una vez; `source` es una proyección de otro módulo |
| **Participante** | Persona del evento, como texto libre (`display_name`) con `user_id` opcional. No es una ACL ni un destinatario en v1 |
| **Recordatorio** | Un par `{ value, unit }` unido a una ocurrencia concreta del evento; produce como máximo una notificación |
| **Ocurrencia** | El instante de `starts_at` al que se refiere un recordatorio. Un evento anual tiene una ocurrencia por año |
| **Origen** | La terna `{ moduleKey, recordId, field }` que identifica el dato del que un evento `source` es proyección |
| **Próximos** | Ventana de 30 días desde hoy en `Europe/Madrid`, ordenada por `starts_at`; alimenta la lista y los widgets |
| **Puente** | El puerto `EventLinkPort` de Core que un módulo dueño de una fecha usa para crear, actualizar y borrar la proyección |

## 5. Modelo de datos

### 5.1 Esquema, nombres y migraciones

- La `key` del módulo está **abierta (D1)**. Este documento usa marcadores (`<key>`, `<slug>`,
  `/panel/<key>`, `module_<key>`) y las tablas sin cualificar; **no fija la clave**. La `key` no se
  renombra sin migración (regla del
  [sprint 26 §16 D1](../sprint-26-finanzas/spec.md#16-decisiones-abiertas-para-el-propietario)).
- Dos migraciones semver en el manifest:
  - **`1.0.0`** — `events` (sin columnas de origen), `event_participants`, `event_reminders`,
    ajustes, RLS, locales y los jobs `remind`/`reconcile`.
  - **`1.1.0`** — proyección de origen: columnas `source_*` y de huérfano en `events`, unicidad de
    la terna, `event_link_ops`, y **reemplazo de `job_reconcile`** para podar los huérfanos. Una
    función no puede referenciar una tabla o columna que aún no existe, así que el job que las usa se
    reemplaza en la migración que las crea; el resto del job vive en `1.0.0`. El `down` de `1.1.0`
    restaura la versión `1.0.0` de `job_reconcile` antes de quitar las columnas.
- Las tablas del módulo **no llevan prefijo de módulo** y se resuelven sin cualificar, como OweNo.
  El DDL del módulo **no toca `public`**: el instalador solo admite `public.core_current_user_id()`
  en políticas y `references public.profiles(...)` como destino de FK. Esto condiciona la RLS (§5.5)
  y la reconciliación (§8.5): el módulo no puede leer `module_registry` ni `user_modules`.
- La `1.1.0` es un `alter table` real y no se mezcla con la `1.0.0` porque el puente es un entregable
  aparte (tarea 06) con su propio `digest` y su propio `down`. Una instalación nueva aplica las dos
  en orden; una instancia que ya tiene la `1.0.0` solo aplica la segunda.

### 5.2 Tablas del módulo (`module_<key>`)

**`events`** — el evento y, si es proyección, su origen.

Las columnas `source_*`, `orphaned_at` y `orphan_reason` llegan en la **1.1.0**; se documentan en la
misma tabla para leer el modelo completo. `1.0.0` crea el resto.

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk, `gen_random_uuid()` |
| `title` | text | not null, `length(btrim(title)) between 1 and 120` |
| `kind` | text | not null, `check in ('birthday','anniversary','reminder','source')` |
| `recurrence` | text | not null default `'none'`, `check in ('none','yearly')` |
| `starts_on` | date | null; **la fecha de calendario** del cumpleaños o aniversario (ADR 0008) |
| `starts_at` | timestamptz | not null; la próxima ocurrencia o el instante de un recordatorio/proyección, en UTC |
| `notes` | text | null, 1..2000 |
| `reminder_spec` | jsonb | not null default `'[]'`; `jsonb_typeof = 'array'`, forma `[{value,unit}]` validada por el caso de uso |
| `created_by` | uuid | `references public.profiles(id) on delete set null`; es el dueño y el destinatario del aviso (D3) |
| `archived_at` | timestamptz | null; archivar no borra hasta la poda (§13) |
| `orphaned_at` | timestamptz | null; el módulo de origen desapareció (§8.5) |
| `orphan_reason` | text | null, `check in ('source_deactivated','source_uninstalled')`; va con `orphaned_at` |
| `source_module_key` | text | null; 1..64 |
| `source_record_id` | text | null; 1..128 |
| `source_field` | text | null; 1..64 |
| `created_at`, `updated_at` | timestamptz | not null, `now()` |

Checks e índices:

```sql
-- Una fecha de calendario solo existe donde hay recurrencia anual.
check ((recurrence = 'yearly') = (starts_on is not null))
-- Solo cumpleaños y aniversarios ruedan de año.
check (recurrence = 'none' or kind in ('birthday','anniversary'))
check (kind not in ('birthday','anniversary') or recurrence = 'yearly')
-- Huérfano con motivo y viceversa, y solo una proyección puede quedarse huérfana.
check ((orphaned_at is null) = (orphan_reason is null))
check (orphaned_at is null or kind = 'source')
-- La proyección es del tipo `source` y trae la terna completa.
check (
  (kind = 'source' and source_module_key is not null
   and source_record_id is not null and source_field is not null)
  or (kind <> 'source' and source_module_key is null
      and source_record_id is null and source_field is null)
)
-- Una sola proyección por campo de un registro.
create unique index events_source_unique
  on events (source_module_key, source_record_id, source_field)
  where kind = 'source';
-- Calendario y próximos.
create index events_starts_at on events (starts_at) where archived_at is null;
create index events_yearly on events (starts_at) where recurrence = 'yearly';
```

**`event_participants`** — para quién es el evento, en texto libre (D4).

No hay columna `birthdate` en ninguna parte: la fecha de un cumpleaños es del **evento**
(`starts_on`), no del perfil. El Core no se toca por esto; un participante con `user_id` sigue siendo
texto libre con un identificador opcional.

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk |
| `event_id` | uuid | not null, `references events on delete cascade` |
| `display_name` | text | not null, 1..80 |
| `user_id` | uuid | null, `references public.profiles(id) on delete set null` |
| `sort_order` | int | not null default 0 |
| `created_at` | timestamptz | not null |

Sin `unique (event_id, display_name)`: dos personas pueden llamarse igual y el nombre no identifica
a nadie. Si D4 cambia, un participante con `user_id` sigue sin ser una ACL: no concede visibilidad
(§5.5). Índice `(event_id, sort_order)`.

**`event_reminders`** — la materialización de `reminder_spec` por ocurrencia.

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk |
| `event_id` | uuid | not null, `references events on delete cascade` |
| `value` | int | not null, `between 1 and 365` |
| `unit` | text | not null, `check in ('hours','days')` |
| `occurrence_at` | timestamptz | not null; el `starts_at` de la ocurrencia a la que pertenece |
| `remind_at` | timestamptz | not null, `<= occurrence_at` |
| `state` | text | not null default `'scheduled'`, `check in ('scheduled','sent','cancelled','skipped')` |
| `sent_at` | timestamptz | null; obligatorio si `state = 'sent'` |
| `reason_code` | text | null, `check in ('date_changed','spec_changed','archived','owner_missing','orphaned','late')` |
| `created_at`, `updated_at` | timestamptz | not null |

```sql
-- Una sola fila viva (scheduled o sent) por offset y ocurrencia. Las canceladas
-- no colisionan: si una fecha vuelve a su valor anterior, se puede rearmar.
create unique index event_reminders_once
  on event_reminders (event_id, value, unit, occurrence_at)
  where state <> 'cancelled';
check (state <> 'sent' or sent_at is not null)
create index event_reminders_due
  on event_reminders (remind_at) where state = 'scheduled';
create index event_reminders_event
  on event_reminders (event_id, occurrence_at);
```

La identidad de la fila es la terna `(event_id, value, unit, occurrence_at)`; el índice único parcial
es la garantía de idempotencia en la base: el mismo offset para la misma ocurrencia no puede tener
dos filas vivas. `occurrence_at` forma parte de la identidad porque un evento que cambia de fecha
**es otra ocurrencia**: el recordatorio de la fecha vieja se cancela y el de la nueva nace con su
propio instante, sin reutilizar el sello del anterior. Si la fecha vuelve al valor anterior, la fila
`cancelled` no bloquea el rearme; una `sent` sí, porque ese aviso ya ocurrió.

**`event_link_ops`** — la traza del puente, sobrevive al borrado del evento.

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk |
| `source_module_key` | text | not null |
| `source_record_id` | text | not null |
| `source_field` | text | not null |
| `op` | text | not null, `check in ('create','update','remove','orphan')` |
| `actor_id` | uuid | null, `references public.profiles(id) on delete set null` |
| `outcome` | text | not null, `check in ('ok','refused')` |
| `code` | text | null; el `code` del resultado cuando `outcome = 'refused'` |
| `created_at` | timestamptz | not null default `now()` |

Sin FK a `events`: el `remove` borra la proyección y la traza se queda. Índice
`(source_module_key, source_record_id, created_at desc)`. Retención de 365 días con **poda perezosa
en cada operación del puente**, como `api_idempotency` y `admin_actions`: el puente inserta y, en la
misma transacción, borra lo que pasó la ventana. No depende del cron de reconciliación ni de una
tabla que aún no existe en `1.0.0`.

### 5.3 Invariantes

1. **Una proyección por terna.** `(source_module_key, source_record_id, source_field)` es única entre
   los eventos `source`; el `create` repetido devuelve conflicto con el `eventId` existente.
2. **La fecha de un evento `source` solo la escribe el origen.** El panel, la app, la PWA y la API
   rechazan cualquier cambio de `title` o `starts_at` de un evento `source`; el borrado local también
   se rechaza. Solo el puerto (§8) y el limpiador de ciclo de vida (§8.5) pueden tocarlo.
3. **La recurrencia anual tiene fecha de calendario.** `recurrence = 'yearly'` implica `starts_on` no
   nulo; `starts_at` es la próxima ocurrencia derivada de ella y, tras el cron de reconciliación,
   queda en el futuro.
4. **Un recordatorio pertenece a una ocurrencia.** `occurrence_at` es el `starts_at` del evento en el
   momento de materializarlo; un cambio de fecha cancela lo programado y materializa lo nuevo.
5. **No hay dos avisos por el mismo hecho.** La clave única y el reclamo del job (§7.4) impiden dos
   envíos para la misma `(event_id, value, unit, occurrence_at)`.
6. **Un evento archivado no avisa.** Al archivar se cancelan los recordatorios `scheduled`; los
   `sent` se conservan como historial.
7. **Un evento huérfano no avisa.** Al desaparecer el módulo de origen se cancelan sus recordatorios
   y el evento sale del calendario y de próximos; se conserva como lápida hasta la poda (§13).
8. **Los participantes no conceden acceso.** Son información y, como mucho, un `user_id` para el
   futuro; la audiencia se decide en §5.5.
9. **Un solo aviso por hecho.** Si un evento tiene un documento de origen, el aviso lo emite el
   evento; el origen no emite además el suyo por la misma fecha. Es la regla del propietario y el
   caso de prueba P5 (§8.6).

### 5.4 Índices

| Índice | Para |
|---|---|
| `events (starts_at) where archived_at is null` | calendario del mes y próximos |
| `events (starts_at) where recurrence = 'yearly'` | avance anual del cron de reconciliación |
| `events (source_module_key, source_record_id, source_field) where kind = 'source'` | unicidad y resolución del puerto |
| `events (orphaned_at) where orphaned_at is not null` | poda de huérfanos |
| `event_reminders (remind_at) where state = 'scheduled'` | job de recordatorios |
| `event_reminders (event_id, occurrence_at)` | rearmado y detalle |
| `event_link_ops (source_module_key, source_record_id, created_at desc)` | traza del puente |
| `event_participants (event_id, sort_order)` | detalle del evento |

### 5.5 Audiencia y RLS

**La audiencia de v1 es toda la familia de la instancia.** Los eventos son un calendario compartido:
cualquier usuario con acceso al módulo ve todos los eventos no archivados. No hay eventos privados ni
por subgrupo (D5); los participantes no filtran visibilidad.

Esa audiencia se expresa en la **puerta**, no en una política de fila:

- El módulo se sirve por la API y por las páginas del panel con el **pool de servicio**, tras
  comprobar módulo `active` y acceso (admin, módulo público o concesión activa), como cualquier
  módulo ([module-system §2](../../ai/module-system.md)).
- **RLS activada en todas las tablas, sin política para `authenticated`.** Es denegación total: ni
  lectura ni escritura directa. No es un olvido; es la única política honesta. El público real es
  «quien tiene el módulo» y un módulo **no puede leer `public.user_modules` ni
  `public.module_registry`** (el instalador prohíbe las referencias a `public` salvo
  `core_current_user_id()` y la FK a `profiles`), así que una política por fila no puede expresarlo.
  Una política aproximada (`core_current_user_id() is not null`) dejaría leer a un usuario de la
  instancia sin concesión; la denegación total no deja leer a nadie por debajo de la puerta.
- `service_role` es el único que lee y escribe, siempre después de la comprobación del caso de uso.
  El instalador concede DML a `authenticated`; con RLS y sin política, esas concesiones no devuelven
  ni una fila.
- La suite de aislamiento prueba lo que importa: `authenticated` no lee ni escribe; un usuario sin
  acceso al módulo recibe `403` de la API; uno con acceso ve el calendario y no ve otra instancia
  (no hay otra: la instancia es una familia).

**Lo que esto no cubre.** Si en el futuro la instancia sirve a varias familias, o si aparece un
cliente que hable con Postgres directamente, hará falta una tabla de pertenencia en el módulo o un
helper de Core que exponga el acceso. Ninguna de las dos existe y no se inventa aquí (D5).

### 5.6 Fechas y zona horaria (ADR 0008)

- `starts_at` es un **instante UTC** (`timestamptz`), serializado en ISO 8601 con `Z`, como todo
  instante del producto.
- `starts_on` es una **fecha de calendario** (`date`) para cumpleaños y aniversarios. El día y el mes
  son la identidad; el año es opcional y sirve para enseñar la edad o los años. No se deriva de un
  instante: un cumpleaños no cambia de día según quién lo mire (ADR 0008, punto 3).
- **`Europe/Madrid` es la zona del calendario y de los recordatorios en v1**, por decisión del
  propietario. Es una **constante de la migración**, no un ajuste: un job de módulo corre sin sesión
  y no puede leer `public.settings` (la misma razón por la que el sprint 26 fija la retención de la
  extracción cruda). Cambiarla es una migración con su constante; una zona por evento es una
  decisión nueva.
- Los eventos anuales de todo el día se anclan a las **09:00 locales** (`EVENT_ALL_DAY_TIME`), que es
  el instante desde el que se cuentan sus recordatorios. Un recordatorio «1 día antes» de un
  cumpleaños avisa a las 09:00 del día anterior, no a medianoche.
- La zona de la instancia (`localization.timezone`) solo afecta a la presentación del panel cuando el
  módulo no pinta la fecha; el calendario del módulo usa `Europe/Madrid` de forma explícita.

## 6. Calendario y próximos

### 6.1 Cálculo de la ocurrencia

Para un evento `yearly`:

1. La identidad es `(month, day)` de `starts_on`; el año de `starts_on` es informativo.
2. La próxima ocurrencia es la primera fecha con ese mes y día **que no haya pasado** en
   `Europe/Madrid`, anclada a las 09:00 locales. Si hoy es el día y ya han pasado las 09:00, la
   ocurrencia es la del año siguiente.
3. **29 de febrero**: en un año no bisiesto el cumpleaños se celebra el **28 de febrero**, la última
   fecha válida de su mes. Es una regla del dominio, con su test; no se desplaza a marzo.
4. `starts_at` guarda la ocurrencia calculada. Cuando la ocurrencia pasa, el cron de reconciliación
   (§7.5) calcula la siguiente y actualiza `starts_at`; los recordatorios de la ocurrencia pasada ya
   están `sent` o `cancelled`, y los de la nueva se materializan en el mismo paso. Esto es el módulo
   escribiendo **su propio** evento, no una segunda escritura de una fecha ajena.
5. Un evento `reminder` no recurre: `starts_at` es el instante que fijó el usuario (si solo dio un
   día, las 09:00 locales).
6. Un evento `source` no calcula nada: `starts_at` es exactamente lo que empujó el origen (§8).

### 6.2 Calendario y lista

- **Mes**: rejilla del mes natural en `Europe/Madrid`. Los eventos anuales se pintan en su
  `(month, day)` de `starts_on` **en el año que se está viendo** (así un cumpleaños de 1985 aparece
  también en un mes pasado), y los demás por su `starts_at`. Un evento `source` huérfano no aparece.
- **Próximos**: ventana por defecto de 30 días desde `now()`, ordenada por `starts_at`, con el
  título, el tipo, los participantes y los recordatorios. La ventana es un parámetro de la API
  (`days`, 1..365), no un ajuste.
- **Detalle**: título, tipo, fecha, participantes, recordatorios y notas. Si es `source`, la fecha y
  el título son de solo lectura, se enseña la referencia (`moduleKey`, `recordId` y `field`) y un
  enlace a la **página del módulo de origen** (su `overview`), no al registro exacto: el puerto no
  transporta una URL y el módulo de eventos no conoce rutas ajenas. Si el origen no está disponible,
  se explica y no se ofrece editar.
- **Alta/edición**: tipo, título, fecha (calendario para anuales, fecha y hora opcional para
  recordatorios), participantes y recordatorios. La UI valida el máximo de 5 y los offsets
  repetidos antes de llamar a la API.

### 6.3 Widgets

| Widget | Superficie | `data_fn` | Devuelve |
|---|---|---|---|
| `<key>.upcoming` | panel | `widget_upcoming` | `value` = eventos en los próximos 7 días; `label` = "Upcoming events"; `detail` = "Next: {title}"; `params: { title }` |
| `<key>.next` | app | `widget_next` | `value` = días hasta el siguiente evento; `label` = "Days to next event"; `detail` = "{title}"; `params: { title }` |

- Ambas funciones viven en el esquema del módulo y reciben `user_id`; en v1 el calendario es de toda
  la familia, así que devuelven los mismos eventos para cualquier usuario con acceso. La firma
  respeta el contrato (`(user_id uuid) returns jsonb`) por si D5 cambia.
- Si la función falla, el Core omite el widget y el dashboard sigue (module-system §2).
- Los textos son claves en inglés; el panel y la app los traducen con las locales del módulo y
  sustituyen `params`. No se pluraliza en SQL: el widget devuelve cifras y una clave.

## 7. Recordatorios y máquina de estados

### 7.1 De la especificación a la materialización

- El evento guarda la **especificación deseada** en `reminder_spec` (`[{value,unit}]`), validada por
  zod en el borde y por el caso de uso: `value` entero 1..365, `unit` en `hours|days`, como máximo
  `max_reminders` offsets (5 por defecto, ajustable 1..10) y ninguno repetido. El adaptador del
  puente aplica el mismo máximo y rechaza `refused/invalid_input` si el origen se pasa.
- El job y el rearmado materializan esa especificación en `event_reminders`, **una fila por offset y
  ocurrencia**. La fila es la unidad de envío y de idempotencia; la especificación es la fuente de
  verdad del «qué quiere el usuario».
- **Rearmar** (`armReminders`) es una sola función del dominio que se ejecuta en la misma transacción
  que el cambio del evento:
  1. Cancela (`state = 'cancelled'`) las filas `scheduled` cuya `occurrence_at` ya no es el
     `starts_at` vigente (`reason_code = 'date_changed'`) o cuyo `(value, unit)` ya no está en la
     especificación (`spec_changed`).
  2. Inserta las filas que falten con
     `on conflict (event_id, value, unit, occurrence_at) where state <> 'cancelled' do nothing`.
  3. No toca las filas `sent`.
- Un evento que se archiva o se marca huérfano cancela sus `scheduled` (`archived`/`orphaned`); uno
  que se borra las pierde por `on delete cascade`.

### 7.2 Estados y transiciones

| Estado | Qué significa | Qué permite |
|---|---|---|
| `scheduled` | `remind_at` calculado y en el futuro | El job lo reclama; un cambio de fecha o especificación lo cancela |
| `sent` | Reclamado y aviso encolado en la misma transacción | Nada: es terminal y aporta el historial |
| `cancelled` | Superado por un cambio, un archivo o un huérfano | Nada: terminal |
| `skipped` | Venció sin poder avisar (dueño borrado o demasiado tarde) | Nada: terminal, con `reason_code` `owner_missing` o `late` |

Transiciones válidas: `scheduled → sent`, `scheduled → cancelled`, `scheduled → skipped`. Ninguna
otra. Un cambio de fecha **no reabre** una fila `cancelled`: crea filas nuevas con el
`occurrence_at` nuevo. Así el historial no se reescribe y la clave única no colisiona.

### 7.3 Cálculo del instante

`remind_at = occurrence_at - offset`, con dos reglas distintas a propósito:

- **`unit = 'hours'`**: resta exacta de horas sobre el instante UTC. «6 horas antes» son seis horas
  reales, cruce de cambio de hora incluido.
- **`unit = 'days'`**: resta de **días de calendario en `Europe/Madrid`**, conservando la hora local
  (en SQL, `(occurrence_at at time zone 'Europe/Madrid') - make_interval(days => value)`, y de vuelta
  a `timestamptz` con la misma zona). «2 días antes» de un evento a las 18:00 locales son las 18:00
  locales de dos días antes, aunque en medio haya un cambio de hora (23 o 25 horas reales). Es lo que
  el usuario entiende por «dos días antes» y lo que hace que un cumpleaños a las 09:00 avise a las
  09:00.
- **Nada de avisos tarde.** Si el módulo estuvo inactivo y un `remind_at` quedó más de **1 hora** en el
  pasado, la fila se marca `skipped/late` y no se envía: un recordatorio de hace tres días no es un
  recordatorio. El margen de una hora cubre un tick perdido, no una caída.
- Si un cambio de fecha deja un `remind_at` en el pasado, la fila se **cancela** al rearmar
  (`date_changed`); jamás se envía un aviso «antes» que llega tarde. Crear un evento con un offset ya
  vencido se rechaza en el borde (`validation_failed` en la API, `refused/invalid_input` en el
  puente) y la UI dice qué offsets caben.

### 7.4 Idempotencia y reintento

- **Garantía de base**: el índice único parcial `(event_id, value, unit, occurrence_at)
  where state <> 'cancelled'` (§5.2).
- **Reclamo del job** (una transacción; primero se descartan los que ya no pueden avisar):

  ```sql
  -- 1. Los que ya no pueden avisar: dueño borrado o demasiado tarde.
  update event_reminders r
     set state = 'skipped',
         reason_code = case when e.created_by is null then 'owner_missing' else 'late' end
    from events e
   where e.id = r.event_id
     and r.state = 'scheduled'
     and (e.created_by is null or r.remind_at < now() - interval '1 hour');

  -- 2. El reclamo de los que sí pueden, con su evento vivo.
  with due as (
    select r.id
      from event_reminders r
      join events e on e.id = r.event_id
     where r.state = 'scheduled'
       and r.remind_at <= now()
       and r.remind_at >= now() - interval '1 hour'
       and e.created_by is not null
       and e.archived_at is null
       and e.orphaned_at is null
     order by r.remind_at
     limit 200
       for update of r skip locked
  )
  update event_reminders r
     set state = 'sent', sent_at = now()
    from due
   where r.id = due.id
  returning r.id, r.event_id, r.value, r.unit, r.occurrence_at;
  ```

- El job devuelve un `notice` por fila reclamada con `type = '<key_snake>.reminder'`, `target = 'user'`,
  `subject_id = owner` y `resource = { event_id, title, value, unit, starts_at }`. El despachador los
  encola **en la misma transacción** (contrato de jobs del module-system). Si el encolado falla, la
  transacción revierte, las filas siguen `scheduled` y el siguiente tick las recoge: ni pérdida ni
  duplicado.
- Ejecutar el job dos veces en el mismo minuto no encuentra filas `scheduled` la segunda vez: cero
  avisos nuevos. Es el caso de prueba obligatorio.
- Si el dueño del evento ya no existe (`created_by is null`) o el aviso llega más de una hora tarde,
  la fila pasa a `skipped` con `owner_missing`/`late` y no produce aviso.
- No hay reintento automático de un aviso ya encolado: el outbox del Core es quien reintenta la
  entrega, con su propia identidad. El módulo no duplica ese mecanismo.

### 7.5 Jobs

| Job | Cron (UTC) | Qué hace |
|---|---|---|
| `remind` | `*/5 * * * *` | Reclama hasta 200 recordatorios vencidos y devuelve sus `notices` |
| `reconcile` | `10 0 * * *` | Avanza las ocurrencias anuales vencidas, rearma sus recordatorios, reconcilia el estado derivado y poda la retención (§13) |

- El cron se evalúa en **UTC** (module-system §2). `10 0 * * *` es ya el día siguiente en
  `Europe/Madrid` (UTC+1 o UTC+2), así que el avance anual nunca se adelanta al día del cumpleaños.
- Los jobs de un módulo inactivo no se ejecutan y se borran al desinstalar: un módulo desactivado no
  avisa, y al desinstalarlo no queda ningún reloj vivo.

### 7.6 Textos de notificación

El aviso lo compone el cliente con datos, no el servidor con una frase: el `resource` lleva el
título, el offset y el instante, y la app traduce. El tipo de evento usa el namespace del módulo en
`snake_case` (`<key_snake>.reminder`), como `owe_no.*` para la `key` `owe-no`; el catálogo de tipos y
la pantalla de silencio usan el mismo nombre. Las claves de texto viven en el catálogo general
(`packages/i18n/catalog.<locale>.json`) y en los recursos de la app Android; la etiqueta del tipo,
en la pantalla de silencio de las tres superficies.

**Cuerpo** (`notification.<key_snake>.reminder.body`): `"{title} — {when}"`, con `{when}` calculado a
partir de `value`/`unit` y pluralizado por el cliente.

| Locale | `{when}` (días) | `{when}` (horas) |
|---|---|---|
| `en` | `in {n} days` | `in {n} hours` |
| `es` | `dentro de {n} días` | `dentro de {n} horas` |
| `ca` | `d'aquí a {n} dies` | `d'aquí a {n} hores` |
| `it` | `tra {n} giorni` | `tra {n} ore` |
| `fr` | `dans {n} jours` | `dans {n} heures` |
| `de` | `in {n} Tagen` | `in {n} Stunden` |
| `pt` | `daqui a {n} dias` | `daqui a {n} horas` |
| `gl` | `dentro de {n} días` | `dentro de {n} horas` |
| `eu` | `{n} egun barru` | `{n} ordu barru` |

Con `n = 1` cada cliente usa su forma singular (Android `plurals`, web `Intl.PluralRules`); el
servidor nunca envía una frase ya flexionada. El texto es un borrador de traducción y se revisa en
la tarea 02.

**Etiqueta del tipo** (pantalla de silencio, `notification.<key_snake>.reminder.label`):

| Locale | Etiqueta |
|---|---|
| `en` | Event reminders |
| `es` | Recordatorios de eventos |
| `ca` | Recordatoris d'esdeveniments |
| `it` | Promemoria eventi |
| `fr` | Rappels d'événements |
| `de` | Ereigniserinnerungen |
| `pt` | Lembretes de eventos |
| `gl` | Lembretes de eventos |
| `eu` | Gertaeren oroigarriak |

El título del evento es dato del usuario y **no se traduce**. El aviso no incluye notas, participantes
ni el nombre del documento de origen: solo el título y el offset.

## 8. El puente de Core (contrato con el sprint 28)

### 8.1 Por qué un puerto y no `requires`

`requires` haría que eventos dependiera de documentos (o al revés), ataría las versiones y rompería
la regla del módulo independiente. El puente es lo contrario: **Core define una interfaz**, el módulo
de eventos la implementa y cualquier módulo dueño de una fecha la consume sin saber que eventos
existe. Es el patrón de `packages/core/src/api/admin-actions.ts`: la interfaz y su resolución viven
en Core; la implementación concreta, en quien la ofrece.

### 8.2 Forma exacta (fijada, común al 27 y al 28)

```ts
// packages/core/src/api/event-links.ts
export type EventReminderUnit = "hours" | "days";

export interface EventReminderSpec {
  value: number; // entero 1..365
  unit: EventReminderUnit;
}

export interface EventLinkInput {
  moduleKey: string;
  recordId: string;
  title: string;
  startsAt: string; // ISO 8601 con zona; se guarda en UTC
  reminders: { value: number; unit: "hours" | "days" }[];
}

/** La identidad de la proyección: un campo de fecha de un registro. */
export interface EventLinkSource {
  moduleKey: string;
  recordId: string;
  field: string;
}

export interface EventLinkPort {
  /** true solo si el módulo está instalado, activo y el llamante tiene acceso. */
  available(): Promise<boolean>;
  create(source: EventLinkSource, input: EventLinkInput): Promise<EventLinkResult>;
  update(source: EventLinkSource, input: EventLinkInput): Promise<EventLinkResult>;
  remove(source: EventLinkSource): Promise<EventLinkResult>;
}

export type EventLinkResult =
  | { status: "created" | "updated" | "removed"; eventId?: string }
  | { status: "conflict"; code: "duplicate" | "not_found"; eventId?: string }
  | { status: "refused"; code: "unavailable" | "no_access" | "invalid_input" };

export function resolveEventLinkPort(options: {
  caller: Caller;
  db: QueryClient; // la conexión del llamante: la proyección entra en su transacción
}): Promise<EventLinkPort | null>;
```

- Las tres operaciones actúan **sobre `source`**, como fija el contrato: `source` es la identidad de
  la proyección (`moduleKey`, `recordId`, `field`) y `EventLinkInput` es el contenido que se proyecta.
  Un registro puede tener **más de un campo de fecha** (alta y vencimiento): cada `field` es una
  proyección distinta y la terna lo distingue. `input.moduleKey`/`input.recordId` repiten los de
  `source` porque así está fijada la forma; el adaptador exige que coincidan y rechaza
  `refused/invalid_input` si no.
- El **tipo de entrada no crece**: no hay `description`, `participants`, `kind` ni `audience`. Otro
  campo de fecha del mismo registro es un `field` distinto, no un campo nuevo.
- `EventLinkResult` es la **salida** mínima que el 28 necesita para distinguir «no hay módulo» de
  «conflicto»; no añade operaciones ni campos de entrada.
- `create` con una terna existente devuelve `conflict/duplicate` con el `eventId`; el consumidor
  puede llamar a `update`. `update` es **upsert**: si la proyección no existe (se perdió, se podó o
  se instaló eventos después), la crea. `remove` es **idempotente**: borrar una terna inexistente
  devuelve `removed` sin error, para que un reintento sea seguro.
- `create`/`update` escriben `title`, `starts_at` y `reminder_spec` con el contenido de `input`, y
  rearman; el `reminders` del origen es la **lista completa** y sustituye a la anterior. Un `source`
  no admite recordatorios locales: su editor en eventos es de solo lectura.
- `startsAt` es un instante ISO 8601. Si el campo del origen es una fecha sin hora, el consumidor
  envía ese día a las **09:00 `Europe/Madrid`**, la misma convención que los eventos anuales.
- El adaptador valida con zod la misma forma que la API: título 1..120, `startsAt` ISO, offsets
  1..365, máximo `max_reminders` y ningún `remind_at` ya vencido. Cualquier fallo devuelve
  `refused/invalid_input`, no escribe la proyección y deja la traza `refused` en `event_link_ops`.

### 8.3 Resolución y disponibilidad

- `resolveEventLinkPort` es la única puerta que ve un consumidor. Lee `public.module_registry` y la
  concesión del llamante (Core puede; un módulo no) y devuelve:
  - **`null`** si el módulo de eventos no está instalado, no está `active` o el llamante no tiene
    acceso. La interfaz del consumidor **no enseña la opción**.
  - Un puerto cerrado sobre el llamante y su `db` si las tres cosas se cumplen.
- El llamante debe ser una **persona con sesión**: es el `created_by` del evento y el destinatario del
  recordatorio (D3). Un llamante de servicio no tiene a quién avisar y el puerto responde
  `refused/no_access`.
- `available()` es la **sonda de último momento**: el consumidor la llama antes de ofrecer el botón
  y otra vez antes de enviar el formulario, porque el acceso o el estado del módulo pueden cambiar
  entre pintar y guardar. Devuelve el mismo predicado que la resolución; no lanza.
- El módulo implementa **`create`/`update`/`remove`** en su propio paquete
  (`packages/<key>/src/port.ts`, adaptador sobre su servicio). El adaptador **no abre transacción**:
  usa la conexión que recibe, para entrar en la del llamante. `available()` lo aporta **Core** en el
  envoltorio que devuelve `resolveEventLinkPort`, porque el módulo no puede leer `module_registry`; el
  consumidor ve un solo objeto con la sonda y las tres operaciones. El host registra la fábrica del
  adaptador en un mapa `moduleKey → factory` (`apps/admin/src/lib/module-ports.ts`) y Core resuelve
  por ahí. El paquete de documentos importa **solo el tipo** de Core, nunca el de eventos.
- Los scopes de la API de eventos (`events:read`, `events:write`) **no** son el permiso del puente:
  el puente es una llamada de servidor entre módulos y su permiso es el acceso del llamante al
  módulo de eventos. El consumidor no necesita una clave ni un scope de eventos para ofrecer el
  botón a un usuario que ya tiene acceso.

### 8.4 Un solo escritor: transacción y reglas

1. **El dueño de la fecha es el único que la escribe.** Documentos (en el 28) guarda la fecha en su
   tabla y, en la **misma transacción**, llama a `create`/`update`/`remove`. La proyección de
   eventos se escribe con el `db` del llamante, así que las dos escrituras confirman o revierten
   juntas. Es la garantía fuerte: no hay ventana en la que la fecha del documento y la del evento
   discrepen.
2. **Eventos nunca escribe en el origen.** Ni el puerto ni el cron ni el panel de eventos tocan el
   esquema del consumidor. No hay una segunda fuente de verdad que reconciliar.
3. **La UI de eventos no edita la fecha de un evento `source`.** La enseña bloqueada, con la
   referencia y un enlace; intentar cambiarla por la API devuelve `409 source_managed`.
4. **La reconciliación no es un segundo escritor.** El cron del módulo repara su **estado derivado**
   (recordatorios que faltan, ocurrencias anuales, huérfanos, poda) y nunca recalcula la fecha desde
   el origen, porque no puede leerlo ni debe. Si una llamada al puente se pierde, la transacción del
   dueño también se perdió y el dueño reintenta; `update` como upsert cura una proyección ausente en
   el siguiente guardado.

### 8.5 Reconciliación y ciclo de vida

- **Cron de reconciliación (job `reconcile`):**
  1. Avanza las ocurrencias anuales vencidas y rearma.
  2. Reconcilia `reminder_spec` contra `event_reminders` para los eventos futuros: materializa lo que
     falte, cancela lo que sobre. Es una reparación de su propio estado, idempotente.
  3. Marca `skipped` los recordatorios cuyo dueño ya no existe.
  4. Poda la retención (§13): eventos archivados, huérfanos antiguos e historial de recordatorios.
     Las trazas del puente se podan en cada operación del puente, no aquí.
- **Limpieza de ciclo de vida (Core → módulo):** cuando un módulo deja de estar `active` o se
  desinstala, el Core invoca un **limpiador interno** del módulo de eventos (no es una operación del
  puerto y no la ve el consumidor) con el `moduleKey` que desapareció. El limpiador marca
  `orphaned_at`/`orphan_reason` en las proyecciones de ese origen y cancela sus `scheduled`. El Core
  lo hace porque es el único que ve `module_registry`; el módulo sigue sin leer `public`. Se engancha
  en `ModulesDeps` como un hook opcional (`onModuleStateChanged?`), se ejecuta **después del commit**
  del cambio de estado (como los efectos externos del ciclo de vida) y se prueba con un doble en Core.
- **Huérfanos:** un evento `source` huérfano no aparece en calendario ni próximos, no avisa y se
  conserva como lápida con su título hasta la poda (30 días). Si el módulo de origen vuelve y el
  consumidor llama a `update`, la proyección revive (`orphaned_at = null`) y se rearma.
- **La reconciliación entre módulos no lee el origen.** No puede y no debe. La consistencia la
  garantiza la transacción del dueño y el `update` como upsert; el cron solo repara lo derivado. Por
  eso el cron no es un segundo escritor y no hay una ventana que cerrar con una lectura cruzada.
- **Desinstalación del módulo de eventos:** el `down` revierte `1.1.0` y `1.0.0`, el Core borra el
  esquema y los jobs, y `resolveEventLinkPort` devuelve `null`. Documentos conserva su fecha; su
  interfaz deja de ofrecer el botón. No hay filas huérfanas en ningún sitio y no se puede notificar
  nada después. Reinstalar empieza vacío: el consumidor vuelve a ofrecer el enlace y `update`
  recrea las proyecciones que el usuario pida.

### 8.6 Casos de prueba obligatorios

El consumidor falso es `packages/fixture` (o un módulo de prueba equivalente, `027apps.devOnly`):
simula un registro con dos campos de fecha y usa el puerto como lo hará documentos. **No se importa
nada de documentos.**

| # | Caso | Qué se observa |
|---|---|---|
| P1 | **Cambio de fecha** | El consumidor actualiza su registro y llama a `update` en la misma transacción: `starts_at` cambia, las filas `scheduled` viejas quedan `cancelled/date_changed`, las nuevas se materializan con el `occurrence_at` nuevo y el cron de reconciliación no cambia nada |
| P2 | **Borrado del origen** | El consumidor borra su registro y llama a `remove` en la misma transacción: el evento y sus recordatorios desaparecen, `event_link_ops` guarda `remove/ok`, no se emite ningún aviso y el job no lo resucita |
| P3 | **Desinstalación del módulo de eventos** | Se desinstala: `resolveEventLinkPort` devuelve `null`, así que no hay puerto que consultar y la UI del consumidor no ofrece la opción; documentos conserva su dato y no queda ninguna fila ni recordatorio |
| P4 | **Desactivación/desinstalación del origen** (extra) | El Core invoca el limpiador con el `moduleKey` del consumidor: las proyecciones quedan huérfanas, sus `scheduled` se cancelan, el calendario no las muestra y la poda las borra a los 30 días |
| P5 | **Nunca dos avisos** | Un evento enlazado con un recordatorio produce **un** `<key_snake>.reminder` en su instante; el consumidor falso no emite ninguno; ejecutar el job otra vez produce cero; el mismo aviso no se repite para la misma ocurrencia |
| P6 | **Transacción única** | Si el consumidor revierte su transacción después de llamar a `create`, el evento no existe. La proyección nunca sobrevive a su origen |

P1–P3 son los que el encargo exige; P4–P6 cierran las fugas que harían falso el «un solo escritor».

### 8.7 Lo que el sprint 28 hereda

El 28 no reabre el puerto. Para conectar documentos:

1. Importar **solo** `EventLinkPort`, `EventLinkInput` y `EventLinkSource` de
   `@027apps/core/api/event-links.js`.
2. En el caso de uso que guarda el documento, resolver el puerto con el `caller` y la conexión
   **de la transacción en curso**; si es `null`, no pintar la opción.
3. Si el usuario acepta, llamar a `create(source, input)` (o `update`) con `source` de documentos
   (`moduleKey`, `recordId`, `field`), el título, la fecha ISO y los recordatorios que documentos
   ofrezca; `input.moduleKey`/`recordId` repetirán los de `source`.
4. Al cambiar la fecha, `update(source, input)`; al borrar el documento, `remove(source)`. Nunca
   emitir un aviso propio por una fecha delegada: el aviso lo emite eventos (P5).
5. Al desinstalar o desactivar documentos, el Core limpia por el hook; documentos no hace nada más.

## 9. API v1 y MCP

### 9.1 API

Ruta canónica `/api/v1/<slug>` (el slug se decide con el nombre en D1; el diseño no lo fija).
`moduleKey` es la `key` de D1. **Dos scopes**: `events:read` y `events:write`. Envelope del ADR 0007;
ids en la URL; paginación por cursor en las listas.

| Método | Ruta | Scope | Qué hace |
|---|---|---|---|
| GET | `/events?from&to&kind` | `events:read` | Eventos del rango (fechas locales en `Europe/Madrid`), con tipo y participantes |
| GET | `/events/upcoming?days` | `events:read` | Próximos (`days` 1..365, por defecto 30) |
| GET | `/events/{id}` | `events:read` | Detalle con recordatorios y origen |
| POST | `/events` | `events:write` | Alta; `Idempotency-Key`; valida offsets y fechas |
| PATCH | `/events/{id}` | `events:write` | Edición local; rechaza `starts_at`/`title` si es `source` |
| DELETE | `/events/{id}` | `events:write` | Archiva un evento local; rechaza un `source` |

- `pnpm check:openapi` es la puerta: toda ruta publicada en `docs/api/openapi.json` y en el DTO de la
  app.
- El rango de `GET /events` incluye los eventos anuales por su `(month, day)` de `starts_on`
  proyectado al año pedido, no solo por `starts_at`; el detalle devuelve ambas cosas.
- Escrituras idempotentes con `withIdempotency` (0047). Crear un evento con la misma clave no
  duplica.
- Rate limits: lectura 120/minuto; escritura 60/minuto (heredan el límite de la instancia).
- Un `source` no se crea por la API: nace del puente. `PATCH`/`DELETE` sobre un `source` devuelven
  `409 source_managed`. Los recordatorios de un `source` también son de solo lectura local.

### 9.2 MCP — decisión abierta (D2)

**El propietario no ha respondido.** Este documento no elige; recomienda, para que la respuesta sea
una confirmación o una corrección:

- **Solo lectura en v1**, dos tools `kind: read`, `audience: user`, `exposure: default`, scope
  `events:read`, `mcp_exposed = read`:
  - `events_list_upcoming` — «What is coming up in the family calendar?».
  - `events_get` — «When is the next birthday?».
- Ninguna tool de escritura: un evento familiar se crea en el calendario, no por un asistente.
- `mcp.description`: «Family calendar: birthdays, anniversaries and upcoming reminders.»
- `mcp.questions`: «What is coming up this month?», «When is the next birthday?», «Which reminders do
  I have in the next week?».

**Bloqueante:** D2 condiciona el bloque `mcp`/`mcp_tools` del manifest (tarea 03) y la tarea 13. Si
el propietario responde «sin MCP», el manifest no declara tools, se borra `docs/mcp.md` del paquete y
la tarea 13 se cierra como no aplica. Si responde «lectura», se implementan las dos tools y el
snapshot del catálogo. No se escribe ninguna tool antes de la respuesta.

## 10. Manifest (borrador)

Los marcadores `<key — D1>` y `<public name — D1>` **no son una elección**: los fija D1 antes de la
primera migración. El bloque `mcp`/`mcp_tools` se añade solo cuando D2 responda.

```jsonc
{
  "key": "<key — D1>",
  "name": "<public name — D1>",
  "branding": {
    "description": "Family calendar with birthdays, anniversaries and reminders.",
    "icon": "assets/icon.svg",
    "color": "rose"
  },
  "version": "1.0.0",
  "contract": 1,
  "is_public": false,
  "app": { "visible": true },
  "migrations": [
    { "version": "1.0.0", "up": "./sql/001-init.sql", "down": "./sql/001-init.down.sql", "digest": "sha256:0000000000000000000000000000000000000000000000000000000000000000", "down_digest": "sha256:0000000000000000000000000000000000000000000000000000000000000000" },
    { "version": "1.1.0", "up": "./sql/002-source.sql", "down": "./sql/002-source.down.sql", "digest": "sha256:0000000000000000000000000000000000000000000000000000000000000000", "down_digest": "sha256:0000000000000000000000000000000000000000000000000000000000000000" }
  ],
  "settings": [
    {
      "category": "<snake_case(key)>",
      "label": "<public name — D1>",
      "icon": "calendar",
      "sort_order": 100,
      "settings": [
        { "key": "default_reminder_value", "type": "int", "min": 1, "max": 365, "default": 1, "label": "Default reminder value", "is_public": false, "is_secret": false, "mcp_access": "read", "sort_order": 10 },
        { "key": "default_reminder_unit", "type": "string", "default": "days", "label": "Default reminder unit", "help": "hours or days", "is_public": false, "is_secret": false, "mcp_access": "read", "sort_order": 20 },
        { "key": "max_reminders", "type": "int", "min": 1, "max": 10, "default": 5, "label": "Maximum reminders per event", "is_public": false, "is_secret": false, "mcp_access": "read", "sort_order": 30 }
      ]
    }
  ],
  "i18n": ["en", "es", "ca", "it", "fr", "de", "pt", "gl", "eu"],
  "scopes": ["events:read", "events:write"],
  "events": [
    { "type": "<key_snake>.reminder", "target": "user", "notify": ["push"] }
  ],
  "jobs": [
    { "key": "remind", "schedule": "*/5 * * * *", "fn": "job_remind", "timeout_seconds": 60 },
    { "key": "reconcile", "schedule": "10 0 * * *", "fn": "job_reconcile", "timeout_seconds": 120 }
  ],
  "dashboard_widgets": [
    { "key": "<key>.upcoming", "type": "summary", "surface": "panel", "title": "Upcoming events", "icon": "calendar", "order": 20, "data_fn": "widget_upcoming" },
    { "key": "<key>.next", "type": "summary", "surface": "app", "title": "Days to next event", "icon": "calendar", "order": 20, "data_fn": "widget_next" }
  ],
  "admin_pages": [
    { "route": "overview", "label": "Calendar", "icon": "calendar", "group": "module", "role": "admin" },
    { "route": "upcoming", "label": "Upcoming", "icon": "calendar", "group": "module", "role": "admin" }
  ],
  "admin_screens": [
    { "key": "calendar", "title": "Calendar", "api_route": "/api/v1/<slug>/events" }
  ],
  "app_actions": [
    { "key": "new_event", "label": "New event", "icon": "add", "screen": "new_event" }
  ],
  "docs": {
    "readme": "README.md",
    "api": "docs/api.md",
    "settings": "docs/settings.md",
    "events": "docs/events.md"
  }
}
```

- `settings[].category` es `snake_case(key)`: con D1 abierta se escribe el marcador; el test del
  manifest exige que coincida.
- **No hay ajuste de hora para los eventos de todo el día.** Las 09:00 locales son una constante de
  la migración porque el job que materializa los recordatorios no puede leer `public.settings`
  (module-system §2); un ajuste que el job no lee sería una promesa falsa. Cambiar la hora o la zona
  es una migración (D6).
- `docs.mcp` se añade solo con D2. `demo` se añade en la tarea 14 si el módulo entra en la demo.
- **Secuencia del manifest:** el borrador es el estado **final**. La tarea 03 declara solo lo que ya
  existe (1.0.0, scopes, settings, i18n, evento y jobs); la migración `1.1.0` entra en la 06, las
  `admin_pages`/`admin_screens` en la 09, los `dashboard_widgets` en la 10, las `app_actions` en la
  11 y el bloque `mcp` en la 13. Un manifest no declara un fichero, una página ni una tool que aún no
  existen: el instalador y el CI lo rechazan.
- `contract: 1` y los `digest` se rellenan al implementar.

## 11. i18n

- **Nueve locales** (`en, es, ca, it, fr, de, pt, gl, eu`), `en` siempre.
- Las etiquetas del módulo (tipos, estados, páginas de admin, títulos de widget) van a
  `packages/<key>/locales/<locale>.json`, con el texto inglés como clave; el instalador las copia a
  `public.translations` con `source = 'module:<key>'`.
- Los textos de interfaz del panel, la app y la PWA (calendario, formularios, errores, etiqueta del
  tipo de notificación, cuerpo del aviso) van al catálogo general
  `packages/i18n/catalog.<locale>.json` y a los recursos de Android. `pnpm i18n:scan` y
  `pnpm i18n:check` son la puerta.
- Los mensajes de error nuevos usan `code` + mensaje inglés por defecto (ADR 0007) y traducción en
  los nueve. La tabla de §7.6 es el borrador de los dos textos de notificación y se revisa en la
  tarea 02.
- Las fechas se formatean con los helpers del ADR 0008 en el idioma de la petición; el servidor no
  manda frases formateadas.

## 12. Superficies

Regla de [`client-parity.md`](../../conventions/client-parity.md): cada tarea declara las tres.

### 12.1 Panel (`apps/admin`, `/panel`)

| Pantalla | Qué ofrece |
|---|---|
| **Calendario** (`/panel/<key>`) | Mes natural, navegación de mes, alta rápida, leyenda por tipo, badges de participantes y recordatorios |
| **Próximos** (`/panel/<key>/upcoming`) | Lista de 30 días, filtro por tipo, edición y archivo |
| **Detalle** (`?event=<id>`) | Título, fecha, participantes, recordatorios, notas; si es `source`, fecha bloqueada, referencia y enlace al origen o aviso de origen no disponible |
| **Ajustes** (`/panel/modules/<key>`) | Recordatorio por defecto y máximo de recordatorios; concesiones y demo, como todo módulo. La hora de los eventos de todo el día es una constante de la migración (D6), no un ajuste |
| **Dashboard** | Widget `upcoming`: eventos de los próximos 7 días y el siguiente |

La administración (concesiones, ajustes) vive en la ficha del módulo, como en el resto del panel; el
calendario es la página del módulo.

### 12.2 App Android (`apps/android`)

| Pantalla | Qué ofrece |
|---|---|
| Módulo (`EventsScreen`) | Próximos y calendario de mes, con los mismos datos que el panel |
| Detalle | Evento, participantes, recordatorios, notas; `source` de solo lectura con enlace |
| Alta/edición | Tipo, título, fecha, participantes y recordatorios (máximo y offsets validados) |
| Widget de portada | `<key>.next`: días hasta el siguiente y su título |
| Push | `<key_snake>.reminder` abre el evento; el tipo se puede silenciar en Ajustes → Notificaciones |

El cambio llega al APK: sube `versionName`/`versionCode` y añade su entrada en `Changelog.kt`
(español e inglés).

No lleva en v1: administración de concesiones ni ajustes del módulo (en el panel, como el resto).

### 12.3 PWA (`/app`)

| Pantalla | Qué ofrece |
|---|---|
| `/app/<key>` | Próximos y calendario del mes |
| `/app/<key>/event` | Detalle, alta y edición con recordatorios |
| Avisos | El recordatorio aparece en la lista de avisos de la app cuando se abre; sin push web |

Sin widgets ni FCM (limitación de la PWA, sprint 22). La administración enlaza al panel; no se
duplica. La PWA **no** promete notificación en segundo plano y la interfaz no lo insinúa.

## 13. Privacidad, retención y desinstalación

- **Datos**: títulos, fechas, participantes y notas son datos familiares. No hay documentos ni
  adjuntos. El aviso push lleva título y offset, nunca notas ni participantes (§7.6).
- **Acceso**: módulo activo + concesión en la puerta; RLS en denegación total para `authenticated`
  (§5.5); el pool de servicio es el único lector y escritor.
- **Auditoría del puente**: `event_link_ops` guarda la terna, la operación, el actor y el resultado;
  no guarda títulos ni fechas. 365 días.
- **Retención** (constantes de la migración, no ajustes; cambiarlas es una migración):

  | Dato | Retención |
  |---|---|
  | Evento archivado y sus recordatorios | 30 días, luego poda |
  | Evento huérfano y sus recordatorios | 30 días desde `orphaned_at`, luego poda |
  | Recordatorios `sent`/`cancelled`/`skipped` | 365 días, luego poda |
  | `event_link_ops` | 365 días, con poda perezosa en cada operación del puente (no en el job) |

- **Borrado de usuario**: `created_by`, `participants.user_id` y `event_link_ops.actor_id` pasan a
  `null` con `on delete set null` (D16 del Core). El evento sobrevive sin dueño y sus recordatorios
  pendientes se marcan `skipped/owner_missing` en el siguiente tick; no se avisa a nadie.
- **Desinstalación**: `down` de `1.1.0` y `1.0.0`, esquema borrado, jobs y ajustes limpiados; no hay
  bucket ni objeto externo. Lo que el módulo proyectaba de otro desaparece con él; el origen conserva
  su dato. No queda ningún reloj ni ninguna fila en `public` salvo lo que el Core limpia siempre
  (settings, translations, registry).
- **MCP (si D2 lo abre)**: solo lectura, filtra por acceso al módulo y no devuelve notas ni
  participantes. Desconectar la concesión corta el acceso en la siguiente petición.

## 14. Pruebas y criterios de aceptación

### 14.1 Pruebas

| Nivel | Qué |
|---|---|
| Dominio (90/80) | Ocurrencia anual, 29/02, offsets `hours`/`days` con cambio de hora, `armReminders`, estados, validación de `reminder_spec`, título y notas |
| Puertas (85/75) | zod de alta/edición, autorización por scope, envelope sin fugas, `409 source_managed`, idempotencia |
| Puente | Los seis casos P1–P6 de §8.6 con `packages/fixture`; forma exacta del tipo (test de tipos) |
| Jobs | Doble ejecución = un aviso; rollback deja `scheduled`; dueño borrado = `skipped/owner_missing`; aviso de más de una hora = `skipped/late`; avance anual |
| RLS / aislamiento | `authenticated` no lee ni escribe; API sin acceso = `403`; con acceso ve el calendario |
| Notificaciones | Tipo en el catálogo, etiqueta en las tres superficies, silencio efectivo, sin clave cruda |
| i18n | Las nueve locales con las mismas claves; `i18n:check` y `i18n:scan` |
| Migraciones | `up` y `down` de `1.0.0` y `1.1.0`, digests, instalación/desinstalación |
| E2E | Crear cumpleaños con «1 día antes» → un aviso; enlazar un documento falso, cambiar la fecha → el recordatorio se mueve; desinstalar → sin avisos |

### 14.2 Criterios de aceptación del sprint

1. Crear un cumpleaños con «1 día antes» produce exactamente **un** aviso en el instante calculado en
   `Europe/Madrid`; ejecutar el job otra vez no produce ninguno.
2. Un evento anual avanza de año sin intervención; el 29 de febrero se celebra el 28 en año no
   bisiesto; «2 días antes» mantiene la hora local en el cambio de hora.
3. El puente tiene **exactamente** la forma de §8.2 y los seis casos P1–P6 están en verde con un
   consumidor falso; ni una línea de documentos.
4. Cambiar la fecha del origen mueve la proyección y sus recordatorios en la misma transacción;
   borrar el origen borra el evento; desinstalar eventos hace desaparecer la opción del consumidor.
5. Un evento con documento de origen **no** produce dos avisos: el evento emite, el origen no.
6. El módulo no declara `requires` ni lee otro esquema; el instalador acepta su DDL sin excepciones.
7. Panel, app y PWA ofrecen calendario, alta y detalle; las tres cadenas existen en los nueve
   idiomas; el APK sube versión y changelog.
8. `pnpm lint`, `pnpm tsc`, `pnpm test`, build del admin, `:app:testDebugUnitTest`, `i18n:check`,
   `check:openapi` y `check:ai-docs` en verde, y `scripts/verify-local.sh` ejecutado.
9. Auditoría de seguridad (OWASP) sin hallazgos altos abiertos.
10. La desinstalación es limpia: ni filas huérfanas, ni jobs, ni avisos posteriores; reinstalar
    empieza vacío y vuelve a ofrecer el enlace.
11. D1 y D2 resueltas antes de cerrar las tareas 02 y 03; el manifest cuenta la misma historia que
    `docs/mcp.md` y el snapshot (o no declara MCP, si D2 dice que no).

## 15. Desglose de tareas

Cada tarea es pequeña, ordenada y con su aceptación. La columna «Superficies» dice qué toca de panel
/ app / PWA; `—` es «no cambia», nunca silencio. La columna «Depende de» usa los números de esta
tabla.

| # | Tarea | Depende de | Superficies (panel / app / PWA) | Aceptación |
|---|---|---|---|---|
| 01 | Core: puerto `EventLinkPort`, resolución, doble en memoria y hook de ciclo de vida | — | — | La forma es §8.2; sin módulo/activación/concesión la resolución es `null`; pruebas de tipos y del consumidor falso; el hook `onModuleStateChanged` se prueba con un doble |
| 02 | Core: notificación `<key_snake>.reminder` y sus etiquetas | D1 | Panel: silencio · App: silencio · PWA: silencio | El tipo aparece, silencia y no enseña la clave cruda; nueve idiomas; catálogo en verde |
| 03 | Manifest, paquete y migración 1.0.0 (tablas, RLS, locales, jobs base) | 01, 02, D1, D2 | — (sin UI en esta tarea) | Instalar/activar/desinstalar limpio; `up`/`down` y digests; FK a `profiles`; nueve locales. **Sin D1/D2 no cierra** |
| 04 | Dominio temporal: ocurrencia anual y offsets | 03 | — | Tabla de casos: año, 29/02, horas/días con DST; `armReminders` |
| 05 | Jobs `remind` y `reconcile` | 04 | — | Dos ejecuciones = un aviso; rollback; inactivo no ejecuta; avance anual; poda |
| 06 | Migración 1.1.0: proyección, unicidad, `event_link_ops` y `job_reconcile` ampliado | 03 | — | Terna única; `down` limpio; la traza sobrevive al borrado; el job reemplazado poda huérfanos |
| 07 | Adaptador `create`/`update`/`remove`, upsert, limpiador de ciclo de vida y registro del host | 01, 04, 06 | — | P1–P6 en verde con `packages/fixture`; el host resuelve la fábrica; `409 source_managed` |
| 08 | API `/api/v1/<slug>/events`, scopes, zod e idempotencia | 05, 07 | — (API; app y PWA la consumen) | `check:openapi` verde; doble alta no duplica; `source` no se crea por API |
| 09 | Panel: calendario, próximos, detalle y ajustes | 08 | Panel | Cada ruta abre con sesión; `source` bloqueado con enlace; ajustes guardados |
| 10 | Widgets `upcoming` (panel) y `next` (app) | 09 | Panel; App | Cuentan lo que el calendario enseña; un fallo de la función no rompe el dashboard |
| 11 | App Android: pantalla, calendario, detalle, alta, widget y push | 10 | App | APK con changelog; el push abre el evento; el tipo se silencia |
| 12 | PWA (`/app`): calendario, lista, alta y recordatorios | 10 | PWA | Mismo flujo sin widgets ni FCM; el aviso se ve en la lista de la PWA al abrirla |
| 13 | MCP de solo lectura (condicional a D2) | 08, D2 | — (MCP) | Solo si D2 dice sí; tools con `events:read`; `docs/mcp.md` y snapshot |
| 14 | Landing, docs del paquete, demo y auditoría | todas | Panel: docs · App/PWA: — · landing | La landing solo afirma lo entregado; auditoría sin altos; `verify-local.sh` |

## 16. Decisiones abiertas para el propietario

**D1 bloquea las tareas 02 y 03; D2 bloquea la 03 y la 13.** D1 fija la `key` en la primera
migración y en el nombre del tipo de notificación (`<key_snake>.reminder`); D2 decide si el manifest declara
`mcp_tools`. Ninguna otra decisión impide aprobar el diseño. La columna «Recomendación» es una
propuesta, no una decisión tomada.

| # | Decisión | Recomendación |
|---|---|---|
| **D1** | `key`, nombre público y slug de API del módulo | **No se elige aquí.** La `key` es técnica y estable, no se renombra sin migración; el nombre es marca y se decide con él el slug. Se fija antes de las tareas 02 y 03, con la misma regla que el sprint 26 §16 D1 |
| **D2** | ¿MCP en v1? ¿Solo lectura? | Solo lectura, dos tools (`events_list_upcoming`, `events_get`) con `events:read`, `audience: user`, `exposure: default`; sin escritura. Hasta la respuesta, el manifest no declara MCP |
| **D3** | ¿Quién recibe el recordatorio? | El **dueño** del evento (`created_by`), uno por recordatorio. Un módulo no puede enumerar a los usuarios con acceso (`user_modules` está en `public`), así que «toda la familia» exigiría una operación nueva del Core. Multidestinatario, fuera de v1 |
| **D4** | ¿Cómo se guarda una persona (cumpleaños)? | Participantes como texto libre (`display_name`) con `user_id` opcional; **sin `birthdate` en `profiles`** ni migración de Core. El cumpleaños es un evento, no un atributo del perfil |
| **D5** | ¿Hay eventos privados o por subgrupo? | No en v1: calendario compartido de toda la instancia. RLS en denegación total; la audiencia la expresa la puerta. Privado/subgrupo es una columna de visibilidad y su política, con su propia decisión |
| **D6** | Zona y hora de los eventos de todo el día | `Europe/Madrid` y 09:00 locales, constantes de la migración. Una zona por evento o un ajuste que el job pueda leer es una decisión nueva (el job no lee `public.settings`) |
| **D7** | Retención | Archivados y huérfanos 30 días; historial de recordatorios y trazas 365. Constantes, no ajustes; cambiarlas es migración |
| **D8** | Recurrencia | Solo `yearly` para cumpleaños y aniversarios. Semanal/mensual o «cada N» es otra decisión y otro modelo |

## 17. Riesgos y lo que se descarta

- **Dos escritores por accidente.** Si el 28 llama al puerto **fuera** de su transacción, la
  proyección puede discrepar y el cron no puede repararla (no lee el origen). Mitigación: la
  resolución entrega el `db` del llamante, el contrato lo exige y P6 lo prueba; el revisor del 28
  debe mirar que la llamada esté dentro de `withTx`.
- **Duplicado por reintento.** Si el job sellara fuera de la transacción del aviso, un fallo
  posterior duplicaría. Mitigación: `state = 'sent'` y el `notice` en la misma transacción; la clave
  única es la segunda cerradura.
- **Una notificación que llega tarde.** Un evento creado con un offset ya vencido no se envía: la API
  lo rechaza y la UI explica qué offsets caben. No hay avisos «antes» con retraso.
- **El 29 de febrero.** Se celebra el 28 en año no bisiesto; está en el dominio y en los tests, no en
  la cabeza de nadie.
- **La RLS no expresa la audiencia.** Se acepta la denegación total y se documenta; el día que haya
  varias familias o acceso directo a la base, esto se reabre (D5).
- **El puente acopla los sprints.** El 27 no puede esperar al 28 ni al revés: la forma está fijada y
  el consumidor falso la prueba hoy. Cambiarla después es una versión nueva del puerto, no un ajuste
  silencioso.
