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
recordatorio, lo vea en su calendario y en un widget de próximos, y reciba una notificación X horas
o X días antes, una sola vez. El evento es de quien lo crea y se comparte añadiendo personas. Y que
un módulo dueño de una fecha pueda crear, leer, actualizar y borrar ese evento por un puerto de Core,
sin leer el esquema de eventos ni declararlo como dependencia.

**Dentro de v1**

- Tres tipos de evento propios: `birthday`, `anniversary` (anuales) y `reminder` (una vez).
- Un cuarto tipo, `source`: la proyección de un evento creado por otro módulo por el puente.
- **Tres formas de tiempo** para cualquier evento: **de todo el día** (`allDay: true` + `startsOn`,
  con `endsOn` opcional para un rango de días), **a una hora concreta** (`allDay: false`,
  `startsAt` y sin `endsAt`) o **un rango con hora** (`allDay: false`, `startsAt` y `endsAt`
  posterior, en el mismo día o en otro).
- **Propiedad compartida**: `created_by` es el creador; se añaden participantes con `user_id` o
  nombre libre. La audiencia es el creador y los participantes con `user_id`, y **no es de lectura**:
  cualquiera dentro del evento puede editarlo, eliminarlo y salirse; el creador añade participantes,
  puede eliminarlo y **no puede salirse**. Al salir se borra la fila del participante.
- Recordatorios `{ value, unit }` con `unit` en `hours` o `days`, N por evento (máximo 5), una
  notificación por recordatorio y destinatario, idempotente. El módulo de eventos es su único dueño.
- Calendario de mes y lista de próximos del llamante (sus eventos y los compartidos con él) en panel,
  app Android y PWA.
- Widget de próximos en el panel y en la app, filtrado por el usuario.
- Zona de la instancia en el momento de crear, guardada por evento (`tz`) para el calendario y los
  recordatorios.
- El puerto `EventLinkPort` en Core, implementado por este módulo y probado con un consumidor falso;
  borrar una proyección deja un descarte que impide que el origen la recree.
- Autoría de la última edición en el evento (persona y fecha), sin historial completo.
- MCP con lectura y escritura: `events_list_upcoming` (read) y `events_create`/`events_update`/
  `events_delete` (write), con `events:read`/`events:read_write` y las mismas reglas que la interfaz.
- Retención y desinstalación limpias; ni un aviso después de desinstalar.

**Fuera de v1**

- Un calendario de toda la instancia: cada usuario ve sus eventos y los que le comparten.
- Recurrencia semanal, mensual o por intervalo: solo `yearly` para cumpleaños y aniversarios (D8).
- Editar el contenido de un documento desde eventos: el puente proyecta la fecha; el título es del
  evento desde que se crea.
- Editar la fecha de un evento `source` desde eventos: es del origen; el título y los recordatorios
  son del evento y se editan aquí.
- Que un módulo que no sea eventos tenga motor de avisos o emita una notificación por una fecha
  delegada.
- Sincronización con calendarios externos (CalDAV, Google Calendar, ICS).
- Push web en la PWA: la PWA no tiene FCM (precedente del sprint 22); el aviso se ve en la lista de
  la app.
- Avisos de «evento creado» o «fecha cambiada»: v1 solo notifica recordatorios.
- Recordatorios relativos al fin de un evento o de un rango: en v1 todos los recordatorios son
  relativos al inicio (`starts_at`); un rango no genera avisos de fin.
- Un `birthdate` en `profiles` o una migración de Core por el cumpleaños: el modelo de participantes
  es el de §5.2.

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
4. **El módulo de eventos es el único dueño de los recordatorios y de las notificaciones.** Ningún
   otro módulo tiene motor de avisos. Documentos puede tener un evento asociado y generar uno, pero
   el aviso lo emite el evento; documentos no emite el suyo.
5. **El evento es de quien lo crea y se comparte añadiendo personas, con escritura para todos.**
   `created_by` es el creador; los participantes se añaden con `user_id` o nombre libre. La RLS y la
   audiencia se declaran sobre el creador y los participantes, y **la audiencia no es de lectura**:
   cualquiera dentro del evento —creador incluido— puede editarlo y eliminarlo; un participante puede
   salirse. El creador añade participantes y **no puede salirse** (la API y la UI lo rechazan con un
   error de dominio, no un no-op); sí puede eliminarlo, y el evento desaparece para todos.
6. **Al salirse un participante**: se borra su fila de participante, deja de ver el evento, dejan de
   encolarse sus recordatorios y no se le notifica el cambio. La RLS y el job lo reflejan.
7. **Borrar una proyección no la resucita.** Si alguien borra un evento con origen, el evento
   recuerda el descarte por `source` y no lo vuelve a crear aunque el origen llame a `create` o
   `update`: ese `create` es un éxito idempotente que no crea nada. El usuario puede volver a
   generarlo desde el módulo de origen si quiere.
8. **La última edición se registra** (persona y fecha) en el evento; no hay historial completo.
9. **La fecha es del origen; el título se fija al crear y desde entonces es del evento; los
   recordatorios son del evento.** El origen escribe la fecha en cada `update`; el evento escribe el
   título y sus recordatorios, y es el único que notifica. La fecha no la escribe nadie más; el
   título se edita en eventos sin que el origen lo pise.

**Decisión de producto cerrada (propietario, 2026-12-14):** un evento tiene **tres formas de
tiempo**: de **todo el día** (`all_day = true`, con `starts_on` y `ends_on` opcional para un rango de
días), a **una hora concreta** (`all_day = false`, `starts_at` y sin `ends_at`) o un **rango con
hora** (`all_day = false`, `ends_at` posterior a `starts_at`). Una fecha sin hora nunca se finge con
las 09:00: es un evento de todo el día y las 09:00 de su `tz` son solo un ancla derivada para ordenar
y recordar. Los anuales (`recurrence = 'yearly'`) son siempre de todo el día. La API, el MCP y la
interfaz validan las mismas reglas; nunca se acepta `startsAt` con `allDay: true`.

**Decisión de producto cerrada (coordinador, 2026-12-14):** un participante debe tener **acceso al
módulo de eventos**. El selector solo ofrece personas con acceso; añadir a alguien sin acceso se
rechaza y no se emite un recordatorio para quien no puede abrir el evento. La entrega de Core (tarea
02b) descarta además a quien perdió el acceso después de ser añadido.

Las frases literales del propietario, que mandan sobre cualquier interpretación:

> "mi idea es que el modulo de documentos te pregunte si queires generar un evento en el modulo de
> eventos y los eventos podrán tener recordatorios X horas o días antes"

> "Mi idea es que el de los recordatorios sea el modulo de eventos. El de documentos puede tener
> asociado un evento (y generar un evento asociado) y este tendrá notificaciones. Estaría bien que
> los eventos sea de la persona que lo crea y luego puedas añadir personas tambien"

## 4. Glosario y piezas

| Pieza | Qué es |
|---|---|
| **Evento** | Una fecha con título y tipo. `birthday`/`anniversary` son anuales y de todo el día; `reminder` es una vez; `source` es una proyección de otro módulo. Tiene una de tres formas de tiempo: todo el día, hora concreta o rango con hora |
| **Todo el día** | Evento con `all_day = true`, `starts_on` obligatorio y `ends_on` opcional (`>= starts_on`); sin `ends_at`. Un solo día si no hay `ends_on`; un rango de días si lo hay. `starts_at` es solo su ancla derivada (09:00 de `tz`) |
| **Hora concreta** | Evento con `all_day = false`, `starts_at` obligatorio y sin `ends_at`; `starts_on` nulo |
| **Rango con hora** | Evento con `all_day = false`, `starts_at` y `ends_at > starts_at`; puede acabar el mismo día o en otro |
| **Creador** | El usuario de `created_by`: crea, añade participantes, edita, borra; **no puede salirse** |
| **Participante** | Persona añadida al evento, como texto libre (`display_name`) con `user_id` opcional. Con `user_id` es audiencia: ve, edita, borra y puede salirse; sin él es solo información |
| **Recordatorio** | Un par `{ value, unit }` unido a una ocurrencia concreta del evento; produce como máximo una notificación por destinatario. Lo edita cualquier audiencia del evento, no el origen. En v1 es siempre relativo al inicio: un rango no genera recordatorio de fin |
| **Ocurrencia** | El instante de `starts_at` al que se refiere un recordatorio. Un evento anual tiene una ocurrencia por año; un evento de todo el día se ancla a las 09:00 de su `tz` |
| **Origen** | La terna `{ moduleKey, recordId, field }` que identifica el dato del que un evento `source` es proyección. Su dueño escribe la fecha; el título se fija al crear y luego es del evento |
| **Próximos** | Ventana de 30 días desde ahora, ordenada por el inicio (`starts_at`); muestra la hora de inicio de un evento con hora o «todo el día». La zona `tz` de cada evento sitúa su día y alimenta la lista y los widgets del llamante |
| **Puente** | El puerto `EventLinkPort` de Core que un módulo dueño de una fecha usa para crear, leer, actualizar y borrar la proyección, sin tocar los recordatorios |

## 5. Modelo de datos

### 5.1 Esquema, nombres y migraciones

- **D1 cerrada por el coordinador: `key: "events"`.** La clave se fija en la primera migración y
  arrastra el esquema `module_events`, el paquete `packages/events`, los ajustes `events.*`, los
  scopes `events:read`/`events:read_write`, el panel `/panel/events` y el tipo de aviso
  `events.reminder`. Renombrarla después es una migración; por eso la decide el coordinador y no el
  branding. El sprint 28 fija del mismo modo `key: "documents"`.
- **El nombre público es provisional: `name: "Events"`.** El color, el icono y el nombre público
  los fija el trabajo de branding del sprint (tarea 14); la API canónica es `/api/v1/events` desde el
  principio y el branding puede añadir alias, no un marcador. La instancia puede renombrar el módulo
  con `module_registry.public_names` sin tocar el paquete; la `key` no cambia.
- La `key` no se renombra sin migración (regla del
  [sprint 26 §16 D1](../sprint-26-finanzas/spec.md#16-decisiones-abiertas-para-el-propietario)).
- Dos migraciones semver en el manifest:
  - **`1.0.0`** — `events` (sin columnas de origen) con las columnas base de las tres formas de
    tiempo (`all_day`, `starts_on`, `ends_on`, `starts_at`, `ends_at`) y sus checks,
    `event_participants`, `event_reminders`, ajustes, RLS, locales y los jobs `remind`/`reconcile`.
    Las columnas y checks de las formas de tiempo entran aquí, **no** en la `1.1.0`.
  - **`1.1.0`** — proyección de origen: columnas `source_*` en `events`, unicidad de la terna y
    `event_link_ops`. No toca las columnas de tiempo, ni los jobs: el job de reconciliación de
    `1.0.0` no necesita las columnas de origen y no se reemplaza. El `down` borra las proyecciones
    `source` (y sus recordatorios) y después quita la tabla y las columnas; el origen conserva su
    dato.
- Las tablas del módulo **no llevan prefijo de módulo** y se resuelven sin cualificar, como OweNo.
  El DDL del módulo **no toca `public`**: el instalador solo admite `public.core_current_user_id()`
  en políticas y `references public.profiles(...)` como destino de FK. Esto condiciona la RLS (§5.5)
  y la red de seguridad del puente (§8.5): el módulo no puede leer `module_registry` ni
  `user_modules`.
- La `1.1.0` es un `alter table` real y no se mezcla con la `1.0.0` porque el puente es un entregable
  aparte (tarea 06) con su propio `digest` y su propio `down`. Una instalación nueva aplica las dos
  en orden; una instancia que ya tiene la `1.0.0` solo aplica la segunda.

### 5.2 Tablas del módulo (`module_events`)

**`events`** — el evento y, si es proyección, su origen.

Las columnas `source_*` llegan en la **1.1.0**; se documentan en la misma tabla para leer el modelo
completo. `1.0.0` crea el resto.

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk, `gen_random_uuid()` |
| `title` | text | not null, `length(btrim(title)) between 1 and 120` |
| `kind` | text | not null, `check in ('birthday','anniversary','reminder','source')` |
| `recurrence` | text | not null default `'none'`, `check in ('none','yearly')` |
| `all_day` | boolean | not null default `false`; `true` es un evento de todo el día (una de las tres formas de tiempo) |
| `starts_on` | date | null; **la fecha de calendario** de un evento de todo el día (anual o no). Obligatoria si `all_day`; nula si no lo es. El día y el mes son la identidad de un anual; el año es informativo (ADR 0008) |
| `ends_on` | date | null; último día (incluido) de un evento de todo el día con rango; solo con `all_day` y `ends_on >= starts_on`. Sin `ends_on` es un solo día |
| `starts_at` | timestamptz | not null; el inicio elegido de un evento con hora, o el **ancla derivada** de un evento de todo el día (09:00 de su `tz` en `starts_on`), en UTC. Ordena, sitúa la ocurrencia y alimenta el motor de recordatorios; en un evento de todo el día no es una hora elegida por el usuario y se recalcula al cambiar la fecha |
| `ends_at` | timestamptz | null; fin de un rango con hora, estrictamente posterior a `starts_at`; solo sin `all_day`. Nulo en una hora concreta y en todo el día |
| `tz` | text | not null; la zona IANA de la instancia en el momento de crear (`localization.timezone`, por defecto `UTC`); 1..64 |
| `notes` | text | null, 1..2000 |
| `reminder_spec` | jsonb | not null default `'[]'`; `jsonb_typeof = 'array'`, forma `[{value,unit}]` validada por el caso de uso |
| `created_by` | uuid | `references public.profiles(id) on delete set null`; **es el creador**: añade participantes, edita, borra y **no puede salirse**. Es la raíz de la audiencia |
| `last_edited_by` | uuid | null, `references public.profiles(id) on delete set null`; quién hizo la última edición (persona) |
| `last_edited_at` | timestamptz | null; cuándo fue la última edición; se fija al crear y en cada edición/participante/salida |
| `archived_at` | timestamptz | null; borrado/archivo local; no borra hasta la poda (§13) |
| `dismissed_at` | timestamptz | null; una proyección `source` borrada por el usuario; no se purga por tiempo (§13) |
| `dismissed_by` | uuid | null, `references public.profiles(id) on delete set null`; quién descartó la proyección |
| `source_module_key` | text | null; 1..64 |
| `source_record_id` | text | null; 1..128 |
| `source_field` | text | null; 1..64 |
| `created_at`, `updated_at` | timestamptz | not null, `now()` |

Checks e índices:

```sql
-- all_day y starts_on se dan juntos: un evento de todo el día tiene fecha de calendario y
-- uno con hora no la tiene.
check (all_day = (starts_on is not null))
-- Un rango de días solo existe en todo el día y termina el mismo día o después.
check (ends_on is null or (all_day and ends_on >= starts_on))
-- Un rango con hora solo existe sin all_day y termina estrictamente después del inicio.
check (ends_at is null or (not all_day and ends_at > starts_at))
-- Un anual es siempre de todo el día.
check (recurrence = 'none' or all_day)
-- Solo cumpleaños y aniversarios ruedan de año.
check (recurrence = 'none' or kind in ('birthday','anniversary'))
check (kind not in ('birthday','anniversary') or recurrence = 'yearly')
-- La proyección es del tipo `source` y trae la terna completa.
check (
  (kind = 'source' and source_module_key is not null
   and source_record_id is not null and source_field is not null)
  or (kind <> 'source' and source_module_key is null
      and source_record_id is null and source_field is null)
)
-- El descarte de una proyección va con su autor y solo existe en `source`.
check (dismissed_at is null or kind = 'source')
check ((dismissed_at is null) = (dismissed_by is null))
-- Una sola proyección por campo de un registro; el descarte no libera la terna.
create unique index events_source_unique
  on events (source_module_key, source_record_id, source_field)
  where kind = 'source';
-- Calendario y próximos por creador.
create index events_owner on events (created_by, starts_at) where archived_at is null;
create index events_owner_days on events (created_by, starts_on)
  where all_day and archived_at is null;
create index events_starts_at on events (starts_at) where archived_at is null;
create index events_yearly on events (starts_at) where recurrence = 'yearly';
```

**`event_participants`** — para quién es el evento, en texto libre con `user_id` opcional (decisión
del propietario).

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
a nadie. Un participante **con `user_id`** es audiencia y destinatario: ve el evento y recibe sus
recordatorios. Uno **sin `user_id`** es solo información y no concede visibilidad (§5.5). El caso de
uso exige que un participante con `user_id` **tenga acceso al módulo de eventos**; el selector solo
ofrece personas con acceso y no se añade a quien no puede abrir el evento. La entrega de Core (tarea
02b) filtra además los accesos revocados. El creador es siempre audiencia, aunque no esté en esta
tabla. Índice `(event_id, sort_order)` y `(user_id) where user_id is not null`.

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
| `reason_code` | text | null, `check in ('date_changed','spec_changed','archived','dismissed','no_recipients','late')` |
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

**Reparto por migración (C4).** En `1.0.0`: `events` con `tz`, `last_edited_by`/`last_edited_at`,
las columnas base de las tres formas de tiempo (`all_day`, `starts_on`, `ends_on`, `starts_at`,
`ends_at`) y sus checks, y sin `source_*`; checks de recurrencia y `kind`; índices `events_owner`,
`events_owner_days`, `events_starts_at` y `events_yearly`; índices de participantes y recordatorios; la vista
`events_my_events` y sus políticas. En `1.1.0`: columnas `source_*`, `dismissed_at`/`dismissed_by`;
el check de la terna y del descarte; el índice único `events_source_unique`; la tabla e índice
`event_link_ops`. Los checks o índices de `source_*` y del descarte **no** pueden estar en la
`1.0.0`; las columnas y checks de las formas de tiempo **no** pueden estar en la `1.1.0`.

**`event_link_ops`** — la traza del puente, sobrevive al borrado del evento.

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk |
| `source_module_key` | text | not null |
| `source_record_id` | text | not null |
| `source_field` | text | not null |
| `op` | text | not null, `check in ('create','update','remove')` |
| `actor_id` | uuid | null, `references public.profiles(id) on delete set null` |
| `outcome` | text | not null, `check in ('ok','refused')` |
| `code` | text | null; el `code` del `EventLinkError` cuando `outcome = 'refused'` |
| `created_at` | timestamptz | not null default `now()` |

Sin FK a `events`: el `remove` borra la proyección y la traza se queda. Índice
`(source_module_key, source_record_id, created_at desc)`. Retención de 365 días con **poda perezosa
en cada operación del puente**, como `api_idempotency` y `admin_actions`: el puente inserta y, en la
misma transacción, borra lo que pasó la ventana. No depende del cron de reconciliación ni de una
tabla que aún no existe en `1.0.0`.

### 5.3 Invariantes

1. **Una proyección por terna.** `(source_module_key, source_record_id, source_field)` es única entre
   los eventos `source`; `create` es idempotente: repetirlo con la misma terna no duplica ni falla.
2. **La fecha es del origen; el título y los recordatorios son del evento.** El origen escribe
   **solo** la fecha: una fecha sin hora se guarda como `all_day = true` + `starts_on` (con su
   `starts_at` ancla derivado), y un instante con hora como `all_day = false` + `starts_at` (y
   `ends_at` si el origen lo enviara, aunque el puente v1 no transporta rangos). El módulo de eventos
   escribe el **título** (fijado en `create` y editable después) y los **recordatorios**. El panel, la
   app, la PWA, la API y el MCP rechazan cualquier cambio local de la fecha de un evento `source`
   (`409 source_managed`): `all_day`, `starts_on`, `ends_on`, `starts_at` y `ends_at`. Cualquier
   audiencia puede borrarlo (descarte; el puerto lo permite a cualquier llamante con acceso al
   módulo); el descarte no lo resucita y `remove` sigue siendo idempotente. El título y los
   recordatorios se editan desde eventos sin que el origen los pise.
3. **La recurrencia anual tiene fecha de calendario.** `recurrence = 'yearly'` implica `all_day =
   true` y `starts_on` no nulo; `starts_at` es la próxima ocurrencia derivada de ella (a las 09:00 de
   `tz`) y, tras el cron de reconciliación, queda en el futuro.
3bis. **Las tres formas de tiempo son excluyentes y coherentes.** `all_day = true` exige
   `starts_on` y prohíbe `ends_at`; `ends_on` solo existe con `all_day` y es `>= starts_on`;
   `all_day = false` prohíbe `starts_on`/`ends_on` y exige `starts_at`, con `ends_at` nulo (hora
   concreta) o estrictamente posterior (rango con hora). Un evento de todo el día deriva su
   `starts_at` a las 09:00 de `tz` de `starts_on` y lo recalcula al cambiar su fecha; nunca se acepta
   `startsAt` con `allDay: true`.
4. **Un recordatorio pertenece a una ocurrencia.** `occurrence_at` es el `starts_at` del evento en el
   momento de materializarlo (en un evento de todo el día, el ancla derivada de las 09:00 de `tz`);
   un cambio de fecha o de forma de tiempo del origen cancela lo programado y materializa los
   **mismos offsets** en la ocurrencia nueva. El origen no cambia la especificación. En v1 un rango
   no genera recordatorios de fin: todos se cuentan desde el inicio.
5. **No hay dos avisos por el mismo hecho.** La clave única y el reclamo del job (§7.4) impiden dos
   envíos para la misma `(event_id, value, unit, occurrence_at)`; cada destinatario recibe como
   máximo uno.
6. **Un evento archivado o descartado no avisa.** Al archivar (local) o descartar (proyección) se
   cancelan los recordatorios `scheduled`; los `sent` se conservan como historial.
7. **La audiencia es el creador y los participantes con `user_id`, y escribe.** Cualquiera dentro del
   evento puede editarlo, eliminarlo y salirse; el creador añade participantes, puede eliminarlo y
   **no puede salirse** (error de dominio). Un participante sin `user_id` es solo información y no
   concede acceso (§5.5).
8. **Un solo notificador.** Si un evento tiene un documento de origen, el aviso lo emite el evento;
   el origen no emite además el suyo por la misma fecha. Es la regla del propietario y el caso de
   prueba P5 (§8.6).
9. **Desactivar o desinstalar el origen no borra proyecciones.** El esquema del origen se va con su
   desinstalación; el módulo de eventos no recibe un hook de Core (no existe) ni las marca como
   huérfanas. Si el origen borra un dato con el puente caído, **él** apunta la baja pendiente y la
   drena cuando `available()` vuelve; solo él sabe que su fila desapareció. La UI ofrece borrar la
   proyección a quien puede verla; la API/puerto, a cualquier llamante con acceso al módulo; `remove`
   sigue siendo idempotente. Si el origen se reinstala, `create` idempotente vuelve a sembrar el
   vínculo salvo que esté descartado.
10. **Borrar una proyección la descarta, no la resucita.** El evento queda con `dismissed_at/by`; no
    se ve, no avisa, y `create`/`update` del origen son éxitos idempotentes que no lo reviven. `get`
    devuelve `null`. `remove(source)` borra la proyección entera —la fila, descarte incluido— y deja
    la terna libre; es la **única** forma de retirar el descarte, y después un `create` vuelve a
    crear el evento (regenerar desde el origen).
11. **Salirse borra la fila de participante.** El que sale deja de ver el evento, sus recordatorios
    dejan de encolarse y no recibe notificación del cambio; la RLS y el job lo reflejan. El
    recordatorio es del evento, no de la persona: la fila de participante desaparece y el job deja de
    incluir al que salió entre los destinatarios, así que no se encola ningún aviso para él.
12. **La última edición se registra** en `last_edited_by`/`last_edited_at` en cada edición,
    cambio de participantes o salida; no hay historial completo.

### 5.4 Índices

| Índice | Para |
|---|---|
| `events (created_by, starts_at) where archived_at is null` | calendario y próximos del creador por instante de inicio (incluye el ancla de todo el día) |
| `events (created_by, starts_on) where all_day and archived_at is null` | calendario por días de los eventos de todo el día y sus rangos `starts_on..ends_on` |
| `events (starts_at) where archived_at is null` | próximos y calendario |
| `events (starts_at) where recurrence = 'yearly'` | avance anual del cron de reconciliación |
| `events (source_module_key, source_record_id, source_field) where kind = 'source'` | unicidad, descarte y resolución del puerto |
| `event_participants (event_id, sort_order)` | detalle del evento |
| `event_participants (user_id) where user_id is not null` | «los eventos que comparten conmigo» |
| `event_reminders (remind_at) where state = 'scheduled'` | job de recordatorios |
| `event_reminders (event_id, occurrence_at)` | rearmado y detalle |
| `event_link_ops (source_module_key, source_record_id, created_at desc)` | traza del puente |

### 5.5 Audiencia y RLS

**La audiencia es el creador y los participantes con `user_id`.** El evento es de quien lo crea y se
comparte añadiendo personas (decisión del propietario); **la audiencia no es de lectura**: cualquiera
dentro puede editar, eliminar y salirse, y el creador añade participantes y no puede salirse. Un
participante con `user_id` ve el evento y recibe sus recordatorios; uno con solo nombre no concede
acceso. Solo se añaden participantes con **acceso al módulo de eventos** (decisión cerrada): el
selector solo los ofrece y el caso de uso lo valida. El creador es siempre audiencia, aunque no esté
en `event_participants`. La RLS **no** consulta `user_modules` (como OweNo): el acceso al módulo se
comprueba en la puerta y la entrega de avisos de Core (tarea 02b) descarta a los destinatarios que ya
no lo tienen. Es una **propiedad de toda la plataforma** (OweNo y NotNow tampoco consultan las
concesiones en sus políticas), no un defecto del módulo: la política no puede leer `public` y quien
controla el acceso al módulo es la puerta de la API. No se intenta arreglar desde la política y no se
repite como defecto.

La RLS lo expresa con el patrón de vista de OweNo: la política no puede consultar la tabla que
protege sin recursión, así que una **vista del esquema, propiedad del instalador** (no sujeta a RLS),
filtra por el llamante. La vista se define en `1.0.0`:

```sql
create view events_my_events as
  select e.id as event_id
    from events e
   where e.created_by = public.core_current_user_id()
     and e.archived_at is null and e.dismissed_at is null
  union
  select p.event_id
    from event_participants p
    join events e on e.id = p.event_id
   where p.user_id = public.core_current_user_id()
     and e.archived_at is null and e.dismissed_at is null;
```

La vista nace en `1.0.0` con `archived_at`; la `1.1.0` la reemplaza añadiendo `dismissed_at` (C4).

| Tabla | `select` para `authenticated` | Escritura |
|---|---|---|
| `events` | `id in (select event_id from events_my_events)` | Solo `service_role`; el caso de uso exige audiencia (creador o participante) |
| `event_participants` | `event_id in (select event_id from events_my_events)` | Solo `service_role`; el creador añade y quita; la salida (caso de uso) borra la fila del propio participante |
| `event_reminders` | `event_id in (select event_id from events_my_events)` | Solo `service_role`; cualquier audiencia edita |
| `event_link_ops` | Nadie (sin política) | Solo `service_role` |

- El módulo se sirve por la API y por las páginas del panel con el **pool de servicio**, tras
  comprobar módulo `active` y acceso (admin, módulo público o concesión activa) y, además, la
  audiencia del evento. La RLS es la segunda cerradura y la suite de aislamiento la prueba.
- **El panel no es una ventana a los eventos de otros.** Aunque la sesión sea `admin`, la página del
  módulo lee con el llamante y ve lo suyo y lo compartido con él; la propiedad del evento manda sobre
  la lectura de administración.
- `event_link_ops` no se expone a `authenticated`: es traza del servicio.
- **Sin escritura directa.** No hay políticas de `insert`/`update`/`delete` para `authenticated`; el
  instalador concede DML, pero con RLS y sin política esas concesiones no escriben.
- La suite de aislamiento prueba: el creador ve su evento; el participante con `user_id` lo ve y
  puede editarlo, borrarlo y salir; el creador no puede salir; tras salir, el participante deja de
  verlo y sus recordatorios dejan de encolarse; otro usuario no lo ve; un usuario sin acceso al
  módulo recibe `403` de la API; `authenticated` no escribe.

### 5.6 Fechas, tres formas de tiempo y zona horaria (ADR 0008)

- **Tres formas de tiempo, excluyentes.** Un evento es de **todo el día** (`all_day = true`,
  `starts_on` y `ends_on` opcional), de **una hora concreta** (`all_day = false`, `starts_at` y
  `ends_at` nulo) o un **rango con hora** (`all_day = false`, `starts_at` y `ends_at > starts_at`,
  que puede acabar el mismo día o en otro). La API y el MCP usan `allDay`, `startsOn`, `endsOn`,
  `startsAt` y `endsAt`; la interfaz ofrece el mismo selector y la misma validación. Un día sin hora
  es `allDay: true` + `startsOn`; **nunca** se acepta `startsAt` con `allDay: true`, ni `endsOn` sin
  `allDay`, ni `endsAt` con `allDay`, ni `endsAt <= startsAt`. Las mismas reglas valen al crear y al
  editar, y al cambiar de una forma a otra (los campos de la forma anterior se limpian o se rechaza
  la petición incoherente).
- `starts_at` es un **instante UTC** (`timestamptz`), serializado en ISO 8601 con `Z`, como todo
  instante del producto. En un evento con hora es el inicio elegido por el usuario. En un evento de
  todo el día es un **ancla derivada**: las **09:00 de `tz`** del día `starts_on`, para ordenar y
  para el motor de recordatorios. No es una hora elegida por el usuario y se recalcula al cambiar
  `starts_on` (o al convertir el evento a todo el día). Un evento de todo el día no guarda una hora
  de fin: `ends_on` es su último día incluido.
- `starts_on` y `ends_on` son **fechas de calendario** (`date`) para los eventos de todo el día, sean
  anuales o no. En un anual, el día y el mes son la identidad y el año es informativo y sirve para
  enseñar la edad o los años. No se derivan de un instante: un cumpleaños no cambia de día según
  quién lo mire (ADR 0008, punto 3). `ends_on >= starts_on`; sin `ends_on` el evento ocupa un solo
  día.
- `ends_at` solo existe en un rango con hora y es estrictamente posterior a `starts_at`. Un rango no
  genera recordatorios de fin en v1: todos los recordatorios se cuentan desde el inicio.
- **La zona es la de la instancia en el momento de crear**, `localization.timezone`
  (`packages/core/src/settings/catalog.ts`, por defecto `UTC`). No hay constante `Europe/Madrid`: el
  evento guarda su zona en `tz` y el SQL del job y del calendario la usa con `at time zone e.tz`.
  Cambiar la zona de la instancia después no mueve los eventos ya creados ni su ancla derivada.
- Los eventos anuales son siempre de todo el día (`all_day = true`) y se anclan a las **09:00 de
  `tz`**; un recordatorio «1 día antes» de un cumpleaños avisa a las 09:00 de esa zona del día
  anterior, no a medianoche.
- Una **fecha sin hora** que llega por el puente (`YYYY-MM-DD`) la reconoce el adaptador y se guarda
  como `all_day = true` + `starts_on`, con `tz` igual a la zona de la instancia en ese momento y el
  `starts_at` ancla derivado a las 09:00 de esa `tz`. El origen no envía hora: no se finge un
  `startsAt` a las 09:00 en el puerto.
- La presentación del panel usa la zona del evento (`tz`) para situar su día; la lista de próximos
  ordena por `starts_at` y enseña la hora del inicio o «todo el día».

## 6. Calendario y próximos

### 6.1 Cálculo de la ocurrencia

Para un evento `yearly`:

1. La identidad es `(month, day)` de `starts_on`; el año de `starts_on` es informativo. Un evento
   anual es siempre de todo el día (`all_day = true`).
2. La próxima ocurrencia es la primera fecha con ese mes y día **que no haya pasado** en la zona
   `tz` del evento, anclada a las 09:00 de esa zona. Si hoy es el día y ya han pasado las 09:00, la
   ocurrencia es la del año siguiente.
3. **29 de febrero**: en un año no bisiesto el cumpleaños se celebra el **28 de febrero**, la última
   fecha válida de su mes. Es una regla del dominio, con su test; no se desplaza a marzo.
4. `starts_at` guarda la ocurrencia calculada. Cuando la ocurrencia pasa, el cron de reconciliación
   (§7.5) calcula la siguiente y actualiza `starts_at`; los recordatorios de la ocurrencia pasada ya
   están `sent` o `cancelled`, y los de la nueva se materializan en el mismo paso. Esto es el módulo
   escribiendo **su propio** evento, no una segunda escritura de una fecha ajena.
5. Un evento `reminder` no recurre. Si es de **todo el día**, `starts_on` es el día (o el inicio del
   rango) y `starts_at` es su ancla derivada a las 09:00 de `tz`; si tiene **hora concreta**,
   `starts_at` es el instante que fijó el usuario; si es un **rango con hora**, `starts_at` y
   `ends_at` son el inicio y el fin elegidos. Cambiar `starts_on` recalcula `starts_at`.
6. Un evento `source` no calcula nada: respeta la fecha que empujó el origen (§8), guardada como
   todo el día (`all_day = true` + `starts_on`, con su `starts_at` ancla derivado) si el origen envió
   una fecha sin hora, o como instante con hora si envió un instante ISO.

### 6.2 Calendario y lista

El calendario es **del llamante**: sus eventos (creador) y los que le comparten (participante con
`user_id`). No es una vista de toda la instancia.

- **Mes**: rejilla del mes natural. Un evento de **todo el día** ocupa **todos sus días**: uno solo
  si no tiene `ends_on`, o cada día de `starts_on` a `ends_on` incluido si es un rango de días. Un
  evento **con hora** se sitúa en los días que pisa su intervalo `[starts_at, ends_at]` en su zona
  `tz`: un rango con hora se pinta **de inicio a fin** (también si cruza la medianoche). Un anual se
  proyecta por su `(month, day)` de `starts_on` en su zona `tz` (así un cumpleaños de 1985 aparece
  también en un mes pasado) y ocupa un día. Las proyecciones se muestran como cualquier evento; no
  hay un estado especial.
- **Próximos**: ventana por defecto de 30 días desde `now()`, ordenada por el **inicio**
  (`starts_at`; en todo el día, su ancla derivada), con el título, el tipo, los participantes y los
  recordatorios. Cada fila muestra la **hora de inicio** de un evento con hora o la etiqueta «todo el
  día»; el fin de un rango se enseña como parte de la fecha si lo tiene. La ventana es un parámetro
  de la API (`days`, 1..365), no un ajuste.
- **Detalle**: título, tipo, **forma de tiempo** (fecha de todo el día y fin opcional si es rango de
  días, o inicio y fin con hora si es rango), participantes, recordatorios, notas y **última edición**
  (persona y fecha). Si es `source`, la **fecha** (todos sus campos de tiempo: forma, `all_day`,
  `starts_on`, `ends_on`, `starts_at`, `ends_at`) es de solo lectura («gestionado por Documentos»), se
  enseña la referencia (`moduleKey`, `recordId` y `field`) y un enlace a la **página del módulo de
  origen** (su `overview`), no al registro exacto: el puerto no transporta una URL y el módulo de
  eventos no conoce rutas ajenas. El título y los recordatorios se editan aquí sin asteriscos: desde
  la creación son del evento. Cualquiera de la audiencia puede editarlo, borrarlo y salirse; el
  creador no puede salirse (la UI lo deshabilita con el error de dominio) y sí puede borrarlo.
- **Alta/edición**: tipo, título, **forma de tiempo** —todo el día (`startsOn` y `endsOn` opcional),
  hora concreta (`startsAt` sin `endsAt`) o rango con hora (`startsAt` y `endsAt` posterior)—,
  participantes y recordatorios. La UI ofrece las tres formas con la misma validación que la API y el
  MCP: un día sin hora es `allDay: true` + `startsOn`; nunca envía `startsAt` con `allDay: true`; al
  cambiar de forma limpia los campos de la anterior y envía la forma nueva coherente (y si la API
  recibe campos mezclados, devuelve `validation_failed`). El creador añade participantes; el
  selector solo ofrece personas con acceso al módulo y la API lo valida. La UI valida el máximo de 5
  y los offsets repetidos antes de llamar a la API. Cualquier audiencia edita; la última edición se
  muestra.

### 6.3 Widgets

| Widget | Superficie | `data_fn` | Devuelve |
|---|---|---|---|
| `events.upcoming` | panel | `widget_upcoming` | `value` = eventos del llamante en los próximos 7 días; `label` = "Upcoming events"; `detail` = "Next: {title}"; `params: { title }` |
| `events.next` | app | `widget_next` | `value` = días hasta el siguiente evento del llamante; `label` = "Days to next event"; `detail` = "{title}"; `params: { title }` |

- Ambas funciones viven en el esquema del módulo y reciben `user_id`; filtran por **creador o
  participante con `user_id`**, excluyen archivados y descartados, y usan el mismo predicado que la
  API. La firma respeta el contrato (`(user_id uuid) returns jsonb`).
- **Límite explícito**: el módulo de eventos no consulta `public.module_registry` desde el SQL del
  widget ni mantiene un estado especial. El widget muestra los eventos del llamante en su ventana;
  si el origen borra un dato con el puente caído, es el origen quien apunta la baja pendiente y la
  drena al volver.
- Si la función falla, el Core omite el widget y el dashboard sigue (module-system §2).
- Los textos son claves en inglés; el panel y la app los traducen con las locales del módulo y
  sustituyen `params`. No se pluraliza en SQL: el widget devuelve cifras y una clave.

## 7. Recordatorios y máquina de estados

### 7.1 De la especificación a la materialización

- El evento guarda la **especificación deseada** en `reminder_spec` (`[{value,unit}]`), validada por
  zod en el borde y por el caso de uso: `value` entero 1..365, `unit` en `hours|days`, como máximo
  `max_reminders` offsets (5 por defecto, ajustable 1..10) y ninguno repetido. El adaptador del
  puente aplica el mismo máximo al **`create`** y lanza `EventLinkError("invalid_input")` si el origen
  se pasa; en `update` no se usa, porque los recordatorios no son del origen (§8.2).
- El job y el rearmado materializan esa especificación en `event_reminders`, **una fila por offset y
  ocurrencia**. La fila es la unidad de envío y de idempotencia; la especificación es la fuente de
  verdad del «qué quiere el usuario» y la edita cualquier audiencia del evento.
- **Rearmar** (`armReminders`) es una sola función del dominio que se ejecuta en la misma transacción
  que el cambio del evento:
  1. Cancela (`state = 'cancelled'`) las filas `scheduled` cuya `occurrence_at` ya no es el
     `starts_at` vigente (`reason_code = 'date_changed'`), cuyo `(value, unit)` ya no está en la
     especificación (`spec_changed`), o cuyo `remind_at` con la ocurrencia nueva queda en el pasado
     (`date_changed`). No se dejan `skipped` ni se envían tarde.
  2. Inserta las filas que falten con
     `on conflict (event_id, value, unit, occurrence_at) where state <> 'cancelled' do nothing`.
  3. No toca las filas `sent`.
  Un `update` del origen (o una edición de la fecha o de la forma de tiempo por la interfaz, la API
  o el MCP) cambia `starts_at` —en un evento de todo el día, su ancla derivada de las 09:00 de `tz`—
  y dispara el paso 1 con los **mismos offsets**: la especificación no cambia, la ocurrencia sí. Al
  convertir un evento entre todo el día, hora concreta y rango con hora se recalcula `starts_at` y se
  rearma igual; en v1 un rango no añade ningún recordatorio relativo a `ends_at`.
- Un evento que se archiva (local) o se descarta (proyección) cancela sus `scheduled`
  (`archived`/`dismissed`); uno que se borra de verdad las pierde por `on delete cascade`.

### 7.2 Estados y transiciones

| Estado | Qué significa | Qué permite |
|---|---|---|
| `scheduled` | `remind_at` calculado y en el futuro | El job lo reclama; un cambio de fecha o especificación lo cancela |
| `sent` | Reclamado y aviso encolado en la misma transacción | Nada: es terminal y aporta el historial |
| `cancelled` | Superado por un cambio, un archivo o un descarte | Nada: terminal |
| `skipped` | Venció sin poder avisar (sin destinatarios o demasiado tarde) | Nada: terminal, con `reason_code` `no_recipients` o `late` |

Transiciones válidas: `scheduled → sent`, `scheduled → cancelled`, `scheduled → skipped`. Ninguna
otra. Un cambio de fecha **no reabre** una fila `cancelled`: crea filas nuevas con el
`occurrence_at` nuevo. Así el historial no se reescribe y la clave única no colisiona.

### 7.3 Cálculo del instante

`remind_at = occurrence_at - offset`, con dos reglas distintas a propósito:

- **`unit = 'hours'`**: resta exacta de horas sobre el instante UTC. «6 horas antes» son seis horas
  reales, cruce de cambio de hora incluido.
- **`unit = 'days'`**: resta de **días de calendario en la zona `tz` del evento**, conservando la
  hora local (en SQL, `(occurrence_at at time zone e.tz) - make_interval(days => value)`, y de vuelta
  a `timestamptz` con `at time zone e.tz`). «2 días antes» de un evento a las 18:00 locales son las
  18:00 locales de dos días antes, aunque en medio haya un cambio de hora (23 o 25 horas reales). Es
  lo que el usuario entiende por «dos días antes» y lo que hace que un cumpleaños a las 09:00 avise a
  las 09:00.
- **Siempre desde el inicio.** `occurrence_at` es el `starts_at` del evento (en un evento de todo el
  día, su ancla derivada de las 09:00 de `tz`). Un rango con hora o de días no genera recordatorios de
  fin en v1: no hay `ends_at`/`ends_on` en el cálculo de `remind_at`.
- **Nada de avisos tarde.** Si el módulo estuvo inactivo y un `remind_at` quedó más de **1 hora** en el
  pasado, la fila se marca `skipped/late` y no se envía: un recordatorio de hace tres días no es un
  recordatorio. El margen de una hora cubre un tick perdido, no una caída.
- Si un cambio de fecha deja un `remind_at` en el pasado, la fila se **cancela** al rearmar
  (`date_changed`); jamás se envía un aviso «antes» que llega tarde. Crear un evento con un offset ya
  vencido se rechaza en el borde (`validation_failed` en la API, `EventLinkError("invalid_input")` en
  el puente) y la UI dice qué offsets caben.

### 7.4 Idempotencia, destinatarios y reintento

- **Garantía de base**: el índice único parcial `(event_id, value, unit, occurrence_at)
  where state <> 'cancelled'` (§5.2).
- **Destinatarios**: el creador y los participantes con `user_id`, deduplicados. El caso de uso exige
  acceso al módulo al añadirlos y **la entrega de Core (tarea 02b) descarta a quien ya no tiene
  acceso**, así que no hay aviso para quien no puede abrir el evento. Si un participante sale, su
  fila se borra y deja de entrar en la audiencia: como el recordatorio es del evento y los
  destinatarios se calculan al reclamar, el job deja de incluirlo y no se encola ningún aviso para
  él; tampoco recibe notificación del cambio. Un participante con solo nombre no recibe nada. Un evento archivado o
  descartado no entra en el job. Si no hay ningún destinatario, el recordatorio no se envía.
- **Tope de avisos**: `MAX_NOTICES = 500` en el despachador; el job corta el lote a
  `EVENT_NOTICE_BATCH = 400` **contando destinatarios**, no solo filas. Las filas que no caben se
  quedan `scheduled` para el siguiente tick; un recordatorio se reclama entero con todos sus
  destinatarios. Un lote de 200 filas × 3 participantes no revierte el job.
- **Reclamo del job** (una transacción; primero se descartan los que ya no pueden avisar):

  ```sql
  -- 1. Sin destinatarios o demasiado tarde.
  update event_reminders r
     set state = 'skipped',
         reason_code = case
           when r.remind_at < now() - interval '1 hour' then 'late'
           else 'no_recipients'
         end
   where r.state = 'scheduled'
     and (
       r.remind_at < now() - interval '1 hour'
       or (
         r.remind_at <= now()
         and not exists (
           select 1
             from events e
            where e.id = r.event_id
              and e.archived_at is null
              and e.dismissed_at is null
              and (
                e.created_by is not null
                or exists (
                  select 1 from event_participants p
                   where p.event_id = e.id and p.user_id is not null
                )
              )
         )
       )
     );

  -- 2. El reclamo de los que sí tienen a quién avisar.
  with due as (
    select r.id
      from event_reminders r
      join events e on e.id = r.event_id
     where r.state = 'scheduled'
       and r.remind_at <= now()
       and r.remind_at >= now() - interval '1 hour'
       and e.archived_at is null
       and e.dismissed_at is null
       and (
         e.created_by is not null
         or exists (
           select 1 from event_participants p
            where p.event_id = e.id and p.user_id is not null
         )
       )
     order by r.remind_at
     limit 200
       for update of r skip locked
     -- El lote real corta por suma acumulada de destinatarios <= 400 (EVENT_NOTICE_BATCH);
     -- las filas que no caben siguen scheduled para el siguiente tick.
  )
  update event_reminders r
     set state = 'sent', sent_at = now()
    from due
   where r.id = due.id
  returning r.id, r.event_id, r.value, r.unit, r.occurrence_at;
  ```

- **Un aviso por destinatario, todos en la misma transacción.** Para cada fila reclamada, el job
  construye la audiencia (`created_by` ∪ participantes con `user_id`) y devuelve un `notice` por
  persona, con `type = 'events.reminder'`, `target = 'user'`, `subject_id = <persona>`,
  `notify: ['push']` y `resource = { event_id, title, value, unit, starts_at }`. La función SQL
  devuelve `jsonb_build_object('notices', notices)` y el **despachador las encola en la misma
  transacción** (module-system §2, `jobs`). No hay tabla de intenciones ni un cron en TypeScript.
  Sin `notify: ['push']` el aviso no se envía: el despachador no lo inventa.
- **Data del push (tarea 02b).** `publishPending` construye el `data` con una lista fija de claves;
  la rama `events.*` mapea `resource_id` ← `event_id`, `title`, `value`, `unit` y `starts_at`. Sin
  esa rama el push llega sin id ni texto y no puede abrir el evento.
- Si el encolado falla, la transacción revierte, las filas siguen `scheduled` y el siguiente tick las
  recoge: ni pérdida ni duplicado. Ejecutar el job dos veces en el mismo minuto no encuentra filas
  `scheduled` la segunda vez: cero avisos nuevos.
- Un destinatario añadido **después** de que el recordatorio se haya sellado no recibe ese aviso
  retroactivamente; el recordatorio ya ocurrió para su audiencia de entonces.
- No hay reintento automático de un aviso ya encolado: el outbox del Core es quien reintenta la
  entrega, con su propia identidad. El módulo no duplica ese mecanismo.

### 7.5 Jobs

| Job | Cron (UTC) | Qué hace |
|---|---|---|
| `remind` | `*/5 * * * *` | Reclama hasta 200 recordatorios, con un tope de 400 avisos contando destinatarios, y devuelve sus `notices` |
| `reconcile` | `10 0 * * *` | Avanza las ocurrencias anuales vencidas, rearma sus recordatorios, reconcilia el estado derivado y poda la retención (§13) |

- El cron se evalúa en **UTC** (module-system §2). El job `reconcile` usa la zona `tz` de cada evento
  para decidir el día y el avance anual; no asume una zona fija.
- Los jobs de un módulo inactivo no se ejecutan y se borran al desinstalar: un módulo desactivado no
  avisa, y al desinstalarlo no queda ningún reloj vivo.

### 7.6 Textos de notificación

El aviso lo compone el cliente con datos, no el servidor con una frase: el `resource` lleva el
título, el offset y el instante, y la app traduce. El tipo de evento usa el namespace del módulo en
`snake_case` (`events.reminder`), como `owe_no.*` para la `key` `owe-no`; el catálogo de tipos y
la pantalla de silencio usan el mismo nombre. Las claves de texto son el **texto inglés literal**
(`"Event reminders"`, `"in {n} days"`), como en `notification-label.ts`; viven en
`packages/i18n/catalog.en.json` y `packages/i18n/locales/<locale>.json`, y en los recursos de la app
Android. La etiqueta del tipo se ve en las tres superficies: panel, app y PWA
(`/app/settings/notifications`).

**Cuerpo**: el cliente compone `"{title} — {when}"`, con `{when}` a partir de las claves literales
`"in {n} days"` / `"in {n} hours"` y pluralizado por el cliente. No hay claves con puntos.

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

**Etiqueta del tipo** (clave literal `"Event reminders"` en las tres pantallas de silencio: panel,
app y `/app/settings/notifications`):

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
ni el nombre del documento de origen: solo el título y el offset. El **título de un evento `source`
no lleva el nombre del titular** ni datos personales (C12): el push viaja con el título y no debe
revelarse en la pantalla de bloqueo; el 28 ajusta su plantilla.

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

export interface EventReminderSpec { value: number; unit: EventReminderUnit }

export interface EventLinkSource { moduleKey: string; recordId: string; field: string }

export interface EventLinkInput {
  moduleKey: string;
  recordId: string;
  title: string;
  startsAt: string;
  reminders: EventReminderSpec[];
}

export interface EventLinkView {
  eventId: string;
  startsAt: string;
  title: string;
  reminders: EventReminderSpec[];
}

export type EventLinkErrorCode = "unavailable" | "no_access" | "invalid_input" | "source_mismatch";

export class EventLinkError extends Error {
  readonly code: EventLinkErrorCode;
  constructor(code: EventLinkErrorCode) {
    super(code);
    this.name = "EventLinkError";
    this.code = code;
  }
}

export interface EventLinkPort {
  available(): Promise<boolean>;
  create(source: EventLinkSource, input: EventLinkInput): Promise<void>;
  update(source: EventLinkSource, input: EventLinkInput): Promise<void>;
  get(source: EventLinkSource): Promise<EventLinkView | null>;
  remove(source: EventLinkSource): Promise<void>;
}

export function resolveEventLinkPort(options: { caller: Caller; db: QueryClient }): Promise<EventLinkPort>;
```

Reglas, idénticas en las dos specs:

1. `resolveEventLinkPort` **nunca** devuelve `null`. Si el módulo no está instalado, no está activo o
   el llamante no tiene acceso **al módulo**, devuelve la **implementación nula**: `available() ===
   false` y **todas** las operaciones, incluida `get`, rechazan con
   `EventLinkError("unavailable")`. No hay resultado-unión ni códigos `conflict`.
2. `create` es **idempotente por `source`**: con la terna ya existente no duplica y no es un error.
   Si la terna existe **descartada**, `create` es un éxito idempotente que **no crea nada**.
3. `create` aplica `title`, `startsAt` y `input.reminders` como valores iniciales **solo si la terna
   no existe**. Una fecha sin hora en `startsAt` crea un evento de todo el día (`all_day = true` +
   `starts_on`); un instante con hora crea un evento con hora (`all_day = false` + `starts_at`).
4. `update` reescribe **solo `startsAt`** e **ignora `title` y `reminders` por completo**. Una fecha
   sin hora deja el evento de todo el día en ese día (`starts_on` y `starts_at` ancla recalculados);
   un instante con hora deja el evento con hora en ese instante. Si la terna
   está descartada, `update` es un éxito que **no revive** el evento. El título se fija al crear y
   desde entonces es del módulo de eventos, que lo edita en su interfaz; los recordatorios también.
   La **fecha** es la única de solo lectura (con la nota «gestionado por Documentos»).
5. `remove` es **idempotente**: borrar una terna inexistente es éxito. Sobre una terna descartada
   borra la proyección entera, descarte incluido, y libera la terna; después `create` puede volver a
   crearla (regenerar desde el origen). Es la única forma de retirar el descarte.
6. `get` no crea, no corrige y no avisa. Devuelve `null` **solo** cuando el módulo está disponible y
   el evento ya no existe **o está descartado**. El puerto autoriza por **acceso al módulo**, no por
   audiencia del evento.
7. `input.moduleKey` y `recordId` deben coincidir con `source`, o `EventLinkError("source_mismatch")`.
8. Errores tipados `EventLinkError` con código `unavailable | no_access | invalid_input |
   source_mismatch`. Sin uniones de resultado. En v1 el puerto **no devuelve `no_access`**: queda
   reservado en el tipo.
9. `startsAt` es ISO 8601 y admite **dos formas**: un instante con hora y zona (`Z`), o una **fecha
   sin hora** (`YYYY-MM-DD`). El adaptador **reconoce la fecha sin hora** y guarda el evento como
   **de todo el día**: `all_day = true`, `starts_on` = esa fecha, `tz` = la zona de la instancia en
   ese momento (`localization.timezone`) y `starts_at` = el ancla derivada a las **09:00 de esa
   `tz`** (no es una hora enviada por el origen). Un instante con hora guarda `all_day = false`,
   `starts_at` = ese instante y `starts_on`/`ends_on` nulos. En la vista, un evento de todo el día
   devuelve `startsAt` como la fecha calendario `YYYY-MM-DD` de `starts_on`; así `update` compara el
   día y, si cambia, recalcula `starts_at`. Un `startsAt` que no sea una de las dos formas es
   `invalid_input`.
10. La implementación real vive en el paquete del módulo; la fábrica se registra en
    `apps/admin/src/lib/module-ports.ts`; `available()` lo aporta Core, porque el módulo no puede leer
    `module_registry`.
11. **Descarte:** borrar una proyección desde la API/UI/MCP no la borra físicamente: deja
    `dismissed_at/by` e impide recrearla. `create`/`update` no la reviven; `get` devuelve `null`.
    `remove(source)` borra la proyección entera, descarte incluido, y es la única forma de retirar el
    descarte; el siguiente `create` crea un evento nuevo.

### 8.3 Resolución y disponibilidad

- `resolveEventLinkPort` es la única puerta que ve un consumidor. **Nunca devuelve `null`**: lee
  `public.module_registry` y la concesión del llamante (Core puede; un módulo no) y devuelve la
  implementación real si el módulo está instalado, `active` y el llamante tiene acceso **al módulo**;
  en cualquier otro caso devuelve la **implementación nula** (`available() === false` y **todas** las
  operaciones, incluida `get`, lanzan `EventLinkError("unavailable")`). La interfaz del consumidor
  **no enseña la opción** cuando `available()` es `false`.
- **Códigos de acceso.** `unavailable` es la implementación nula (no instalado, no activo o sin
  acceso al módulo). `no_access` queda **reservado en el tipo y no lo devuelve el puerto en v1**.
  `get` devuelve `null` **solo** si el módulo está disponible y el evento ya no existe.
- **El puerto autoriza por acceso al módulo, no por audiencia del evento.** `create`, `update`, `get`
  y `remove` se permiten a cualquier llamante con acceso al módulo de eventos: el puerto sincroniza un
  espejo y el dueño del dato es quien manda. Un familiar con acceso a documentos que no es creador ni
  participante del evento puede actualizar y borrar la proyección. La UI de eventos sigue siendo
  creador-only para sus campos locales; el borrado de una proyección lo ofrece a quien puede verla
  (creador o participante), y la API/puerto lo permiten a cualquier llamante con acceso al módulo
  (la fecha es de solo lectura; el evento no es intocable).
- El llamante de `create` es una **persona con sesión**: es el `created_by` del evento. El resolver
  se usa en una petición de usuario; un llamante de servicio no es un caso del puerto v1.
- `available()` es la **sonda de último momento**: el consumidor la llama antes de ofrecer el botón
  y otra vez antes de enviar el formulario, porque el acceso o el estado del módulo pueden cambiar
  entre pintar y guardar. No lanza. Si el estado cambia después de resolver, `available()` lo refleja
  y el envoltorio se comporta como la implementación nula.
- El módulo implementa **`create`/`update`/`get`/`remove`** en su propio paquete
  (`packages/events/src/port.ts`, adaptador sobre su servicio). El adaptador **abre un
  `SAVEPOINT`** dentro de la transacción del llamante (K4 §8.4), no una transacción propia.
  `available()` lo aporta **Core** en el envoltorio que devuelve `resolveEventLinkPort`, porque el
  módulo no puede leer `module_registry`; el consumidor ve un solo objeto con la sonda y las cuatro
  operaciones. El host registra la fábrica del adaptador en un mapa `moduleKey → factory`
  (`apps/admin/src/lib/module-ports.ts`) y Core resuelve por ahí. El paquete de documentos importa
  **solo el tipo** de Core, nunca el de eventos.
- Los scopes de la API de eventos (`events:read`, `events:read_write`) **no** son el permiso del puente:
  el puente es una llamada de servidor entre módulos y su permiso es el acceso del llamante al
  módulo de eventos. El consumidor no necesita una clave ni un scope de eventos para ofrecer el
  botón a un usuario que ya tiene acceso.

### 8.4 Dos dueños, cada uno de su campo

1. **La fecha es del origen; el título se fija al crear.** Documentos (en el 28) guarda la fecha en
   su tabla y, en la **misma transacción**, llama a `create`/`update`/`remove`. El adaptador abre un
   **`SAVEPOINT`** en esa transacción: si la proyección falla, vuelve al savepoint y lanza
   `EventLinkError`; el documento del consumidor **se guarda igual** con su `last_error` y reconcilia
   después. No hay una transacción propia del puente ni una promesa de «sin ventana»: hay una
   escritura best-effort con recuperación explícita.
2. **El título y los recordatorios son del evento.** El origen los fija en el `create` y **nunca** los
   escribe después; su `update` no los toca y `input.title`/`input.reminders` se ignoran. La
   audiencia del evento los edita desde eventos y el módulo los materializa y los dispara. `get` deja
   que el origen los lea, no que los cambie.
3. **Eventos nunca escribe en el origen.** Ni el puerto, ni el cron, ni el panel de eventos tocan el
   esquema del consumidor. No hay una segunda fuente de verdad que reconciliar.
4. **La UI de eventos no edita la fecha de un evento `source`.** La enseña bloqueada («gestionado por
   Documentos»), con la referencia y un enlace; intentar cambiarla por la API devuelve `409
   source_managed`. El título y los recordatorios sí se editan, sin que el origen los pise. Cualquier
   audiencia puede borrar la proyección: la UI lo ofrece a quien ve el evento y la API/puerto a
   cualquier llamante con acceso al módulo. El borrado de una proyección es un **descarte** que no
   revive. La fecha no es el evento entero.
5. **La reconciliación no es un segundo escritor.** El cron del módulo repara su **estado derivado**
   (recordatorios que faltan, ocurrencias anuales, poda) y nunca recalcula la fecha desde el origen,
   porque no puede leerlo ni debe. Si una llamada al puente falla, el consumidor guarda su documento
   con `last_error` y reintenta `create`/`update` después; el `create` idempotente y el `update`
   curan la proyección salvo que esté descartada.
6. **Desactivar o desinstalar el origen no borra proyecciones.** El esquema del origen se va con su
   desinstalación, pero el módulo de eventos **no** recibe un hook de Core (no existe) ni las marca
   como huérfanas. Si el origen borra un dato con el puente caído, **él** apunta la baja pendiente y
   la drena cuando `available()` vuelve. La UI ofrece borrar la proyección a quien puede verla; la
   API/puerto, a cualquier llamante con acceso al módulo. `remove` es idempotente. Si el origen se
   reinstala, `create` idempotente vuelve a sembrar el vínculo **salvo que esté descartado**: el
   descarte se respeta hasta que el origen haga `remove` (regenerar) o se desinstale el módulo.

Reglas de uso que acompañan al puerto (no cambian su forma):

- **`invalid_input`**: zod del título, `startsAt` (instante ISO 8601 o fecha `YYYY-MM-DD`, nunca una
  mezcla), offsets o máximo; un `remind_at` ya vencido en `create`; y `update` sobre una terna que no
  existe (el consumidor usa `get` y `create`).
- **Offsets vencidos**: el consumidor **filtra** los que ya han pasado antes de llamar (el 28
  propondrá 60/30/7 días para un documento que caduca en 40 y debe descartar el de 60); `create`
  sigue rechazando uno vencido con `invalid_input`, no lo ignora.
- La terna identifica una proyección **por campo de fecha**: un registro puede tener varias (alta y
  vencimiento) y cada `field` es una proyección distinta.
- El **tipo de entrada no crece**: no hay `description`, `participants`, `kind` ni `audience`; las
  personas se añaden en la UI de eventos y el `create` deja el evento con su creador.

### 8.5 Reconciliación, limpieza y red de seguridad

- **Cron de reconciliación (job `reconcile`):**
  1. Avanza las ocurrencias anuales vencidas y rearma.
  2. Reconcilia `reminder_spec` contra `event_reminders` para los eventos futuros: materializa lo que
     falte, cancela lo que sobre. Es una reparación de su propio estado, idempotente; no toca
     archivados ni descartados.
  3. Poda la retención (§13): eventos archivados e historial de recordatorios; los descartes no se
     podan por tiempo. Las trazas del puente se podan en cada operación del puente, no aquí. Los
     recordatorios sin audiencia los marca el job `remind` cuando vencen, no este.
- **Descarte de una proyección.** Si un usuario borra un evento `source`, la fila queda con
  `dismissed_at/by`: no se ve, no avisa, `get` devuelve `null` y `create`/`update` del origen son
  éxitos idempotentes que **no la reviven**. El descarte se respeta hasta que el origen llame a
  `remove` —que borra la proyección entera, descarte incluido, y deja la terna libre para que el
  `create` siguiente regenere el evento— o se desinstale el módulo. `remove` es la única forma de
  retirar el descarte.
- **Desactivar o desinstalar el origen no limpia proyecciones.** No hay hook de Core después del
  commit (no existe) y el 27 no inventa uno: el esquema del origen se va con su desinstalación, pero
  las filas de eventos se quedan. **No hay estado especial**: si el origen borra un dato con el
  puente caído, es él quien apunta la baja pendiente y la drena cuando `available()` vuelve, porque
  solo él sabe que su fila desapareció. El módulo de eventos no detecta orígenes muertos ni marca
  huérfanas. La UI ofrece borrar la proyección a quien puede verla (creador o participante); la
  API/puerto lo permiten a cualquier llamante con acceso al módulo; `remove` sigue siendo idempotente.
  Si el origen se reinstala, el `create` idempotente vuelve a sembrar el vínculo, sin duplicarlo.
- **La reconciliación entre módulos no lee el origen.** No puede y no debe. La consistencia la
  garantizan el `SAVEPOINT` del adaptador, el `last_error` del consumidor y el `create`/`update`
  posteriores; el cron solo repara lo derivado. Por eso no es un segundo escritor.
- **Desinstalación del módulo de eventos:** el `down` revierte `1.1.0` y `1.0.0`, el Core borra el
  esquema y los jobs, y `resolveEventLinkPort` devuelve la **implementación nula** (`available() ===
  false`; todas las operaciones, incluida `get`, lanzan `unavailable`). Documentos conserva su fecha;
  su interfaz deja de ofrecer el botón. No queda ninguna fila y no se puede notificar nada después.
  Reinstalar empieza vacío: el consumidor vuelve a ofrecer el enlace y `create` vuelve a sembrar la
  proyección.

### 8.6 Casos de prueba obligatorios

El consumidor falso es `packages/fixture` (o un módulo de prueba equivalente, `027apps.devOnly`):
simula un registro con dos campos de fecha y usa el puerto como lo hará documentos. **No se importa
nada de documentos.**

| # | Caso | Qué se observa |
|---|---|---|
| P1 | **Cambio de fecha** | El consumidor (que envía su fecha como `YYYY-MM-DD`, sin hora) actualiza su registro y llama a `update` en la misma transacción: el evento queda **de todo el día** (`all_day = true`, `starts_on` = la fecha nueva, `starts_at` ancla a las 09:00 de `tz` recalculado), **solo** la fecha cambia (el título no), la **especificación de recordatorios no cambia**, las filas `scheduled` viejas quedan `cancelled/date_changed`, las nuevas se materializan con el mismo offset y el `occurrence_at` nuevo, los offsets que quedarían en el pasado se cancelan (no se envían ni quedan `skipped`), y `get` devuelve `startsAt` como la fecha calendario nueva con el título y los recordatorios intactos |
| P2 | **Borrado del origen** | El consumidor borra su registro y llama a `remove` en la misma transacción: el evento y sus recordatorios desaparecen, `event_link_ops` guarda `remove/ok`, no se emite ningún aviso, `get` devuelve `null` y el job no lo resucita; un segundo `remove` de la misma terna es éxito |
| P3 | **Desinstalación del módulo de eventos** | Se desinstala: `resolveEventLinkPort` devuelve la **implementación nula**, `available() === false` y `create`/`update`/`get`/`remove` lanzan `EventLinkError("unavailable")`; la UI del consumidor no ofrece la opción y documentos conserva su dato sin filas ni recordatorios |
| P4 | **Desinstalación del origen / puente caído** | El consumidor desinstalado **no** llama a `remove` y las proyecciones se quedan; no hay estado especial. Si el origen borra un dato con el puente caído, apunta la baja pendiente y la drena cuando `available()` vuelve. La UI ofrece borrar la proyección a quien puede verla; la API/puerto, a cualquier llamante con acceso al módulo; al reinstalar el origen, `create` idempotente vuelve a sembrar el vínculo sin duplicarlo **salvo que esté descartado** |
| P5 | **Nunca dos avisos** | Un evento enlazado con un recordatorio produce **un** `events.reminder` por destinatario (creador + participantes con `user_id`) en su instante, con `notify: ["push"]`; el consumidor falso no emite ninguno; ejecutar el job otra vez produce cero; el mismo aviso no se repite para la misma ocurrencia ni persona |
| P6 | **Transacción, idempotencia, validación, acceso y descarte** | Si el documento revierte su transacción, el evento no existe; si el puerto falla, el documento se guarda con `last_error` y un reintento posterior crea/actualiza la proyección; `create` dos veces con la misma terna no duplica ni falla; `get` de una terna inexistente con el módulo disponible devuelve `null` sin crear ni corregir; un miembro con acceso al módulo que **no** es creador ni participante actualiza y borra la proyección (el puerto no comprueba audiencia); si el usuario borra la proyección, `create`/`update` del origen no la reviven y `get` es `null`; `remove` borra la proyección entera, descarte incluido, libera la terna y es la única forma de retirar el descarte, de modo que un `create` posterior vuelve a crear el evento; un `create` con offset vencido es `invalid_input`; `startsAt` como fecha `YYYY-MM-DD` crea un evento `all_day = true` + `starts_on` con ancla 09:00 de `tz`, y un instante ISO crea `all_day = false` + `starts_at`; un `startsAt` inválido o una mezcla incoherente es `invalid_input`; `remove` dos veces es éxito |

P1–P3 son los que el encargo exige; P4–P6 cierran las fugas de la limpieza, la idempotencia y la
validación. `get` se cubre en P1, P2, P3 y P6.

### 8.7 Lo que el sprint 28 hereda

El 28 no reabre el puerto. Para conectar documentos:

1. Importar **solo** `EventLinkPort`, `EventLinkInput`, `EventLinkSource`, `EventLinkView` y
   `EventLinkError` de `@027apps/core/api/event-links.js`.
2. En el caso de uso que guarda el documento, resolver el puerto con el `caller` y la conexión
   **de la transacción en curso**; si `available()` es `false`, no pintar la opción.
3. Si el usuario acepta, llamar a `create(source, input)` con `source` de documentos (`moduleKey`,
   `recordId`, `field`), el título, la fecha como día ISO `YYYY-MM-DD` (sin hora; el adaptador la
   guarda como evento de todo el día) y los recordatorios **iniciales**; `input.moduleKey`/
   `recordId` repetirán los de `source`. El título no lleva el nombre del titular ni datos personales
   (C12): el aviso viaja con el título y no debe revelarse en la pantalla de bloqueo. Desde ese
   momento el título y los recordatorios son del evento.
4. Al cambiar la fecha, `update(source, input)`; **no** toca el título ni los recordatorios (se
   ignoran). Si `get(source)` devuelve `null`, llama a `create`; si lanza `unavailable`, no es que el
   evento haya desaparecido, es que el módulo está apagado. Si el usuario borró la proyección,
   `create`/`update` son éxitos idempotentes que **no la reviven**; solo `remove(source)` borra la
   proyección entera, descarte incluido, y el `create` siguiente la regenera. Si el puerto lanza `EventLinkError`, el documento se
   guarda con `last_error` y se reintenta después; no se bloquea el guardado. Para leer los
   recordatorios o el título actuales, `get(source)`; para editarlos, la UI de eventos.
5. Al borrar el documento, `remove(source)`. Nunca emitas un aviso propio por una fecha delegada: el
   aviso lo emite eventos (P5). Si el usuario quiere regenerar un evento que descartó, llama a
   `remove(source)` y después a `create(source, input)`.
6. Al desinstalar o desactivar documentos, **no** llames a `remove`: las proyecciones se quedan y no
   hay un estado especial. Si borras un documento con el puente caído, apunta la baja pendiente y
   drena cuando `available()` vuelva; solo tú sabes que tu fila desapareció. La UI ofrece borrar la
   proyección a quien puede verla; la API/puerto, a cualquier llamante con acceso al módulo. Si el
   origen se reinstala, `create` idempotente vuelve a sembrar el vínculo salvo que esté descartado.

## 9. API v1 y MCP

### 9.1 API

Ruta canónica `/api/v1/events` (la `key` es `events`; el branding puede añadir alias, no un
marcador). `moduleKey: "events"`. **Dos scopes**: `events:read` y `events:read_write`. Envelope del ADR
0007; ids en la URL; paginación por cursor en las listas.

| Método | Ruta | Scope | Qué hace |
|---|---|---|---|
| GET | `/api/v1/events?from&to&kind` | `events:read` | Eventos del rango del llamante (creador o participante), con tipo y participantes |
| GET | `/api/v1/events/upcoming?days` | `events:read` | Próximos del llamante (`days` 1..365, por defecto 30) |
| GET | `/api/v1/events/participant-candidates` | `events:read` | Candidatos del selector: usuarios con acceso al módulo, leídos en TS de las concesiones (no `GET /users` ni `listModuleGrants` de administración) |
| GET | `/api/v1/events/{id}` | `events:read` | Detalle con recordatorios y origen, si el llamante es audiencia |
| POST | `/api/v1/events` | `events:read_write` | Alta; `Idempotency-Key`; el llamante es el creador; acepta `allDay`, `startsOn`, `endsOn`, `startsAt`, `endsAt` y valida offsets y las tres formas de tiempo |
| PATCH | `/api/v1/events/{id}` | `events:read_write` | Edición de cualquier audiencia; rechaza los campos de fecha si es `source`; título, forma de tiempo y recordatorios sí; registra `last_edited_by/at` |
| DELETE | `/api/v1/events/{id}` | `events:read_write` | Elimina el evento para todos: local → `archived_at`; `source` → `dismissed_at/by` (no se resucita); cualquier audiencia |
| POST | `/api/v1/events/{id}/leave` | `events:read_write` | El participante sale: borra su fila de participante; `409 owner_cannot_leave` si es el creador; `404` si no es participante |

- `pnpm check:openapi` es la puerta: toda ruta publicada en `docs/api/openapi.json` y en el DTO de la
  app.
- El rango de `GET /api/v1/events` incluye los eventos anuales por su `(month, day)` de `starts_on`
  proyectado al año pedido, no solo por `starts_at`; incluye un evento de todo el día si alguno de
  sus días `starts_on..ends_on` cae en el rango pedido, y un rango con hora si su intervalo
  `[starts_at, ends_at]` lo solapa; el detalle devuelve `allDay`, `startsOn`, `endsOn`, `startsAt` y
  `endsAt` (con `startsAt` como ancla derivada de un evento de todo el día).
- **Toda lectura filtra por la audiencia** (creador o participante con `user_id`); la API no expone
  eventos de otros. **La audiencia escribe**: cualquier miembro puede `PATCH`, `DELETE` y `leave`
  (el creador no puede `leave`; añade participantes); un usuario fuera del evento no lo ve ni lo
  toca. El recurso del evento incluye `tz`, `last_edited_by` y `last_edited_at`.
- **Tres formas de tiempo en la API.** `POST` y `PATCH` reciben `allDay` (boolean, por defecto
  `false`), `startsOn`, `endsOn`, `startsAt` y `endsAt`: un día sin hora es `allDay: true` +
  `startsOn` y nunca acepta `startsAt`; una hora concreta es `allDay: false` + `startsAt` sin
  `endsAt`; un rango con hora es `allDay: false` + `startsAt` + `endsAt > startsAt`. `endsOn` solo
  con `allDay` y `>= startsOn`; `recurrence = 'yearly'` exige `allDay: true`. Un cambio de forma en
  el `PATCH` envía la forma nueva completa y coherente; la validación (zod en el borde y el caso de
  uso) es **la misma** que la de la interfaz y las tools.
- **Errores de dominio**: `owner_cannot_leave` (409) cuando el creador intenta salir — la UI
  deshabilita la acción y muestra el mismo error; `404` si un no participante intenta salir;
  `409 source_managed` si alguien intenta cambiar la fecha de un `source` (`allDay`, `startsOn`,
  `endsOn`, `startsAt` o `endsAt`); `validation_failed` (422) si la combinación de tiempo es
  incoherente (por ejemplo `startsAt` con `allDay: true`, `endsAt <= startsAt`, `endsOn < startsOn`,
  `endsOn`/`endsAt` en la forma que no les toca).
- Escrituras idempotentes con `withIdempotency` (0047). Crear un evento con la misma clave no
  duplica.
- Rate limits: lectura 120/minuto; escritura 60/minuto (heredan el límite de la instancia).
- Un `source` no se crea por la API: nace del puente. Un `PATCH` que intente cambiar la fecha
  (cualquiera de `allDay`, `startsOn`, `endsOn`, `startsAt`, `endsAt`) devuelve `409 source_managed`;
  el **título** y los recordatorios se editan por la API. Un `DELETE`
  de un `source` lo descarta (no lo borra físicamente) y no lo resucita; `remove` del puente sigue
  siendo idempotente.

### 9.2 MCP — decidido por el propietario

**El propietario respondió el 2026-12-14: sí, MCP, con tools de lectura y de escritura.** Todas son
`audience: user`; `exposure: default` salvo `events_delete`, que es `optional` para no estar en el
contexto curado del modelo.

| Tool | Kind | Scope | Argumentos | Qué hace |
|---|---|---|---|---|
| `events_list_upcoming` | read | `events:read` | `days?` (1..365, por defecto 30) | Lista los próximos eventos del llamante; responde «qué hay este mes», «cuándo es el próximo cumpleaños que comparto» y «qué recordatorios tengo esta semana» |
| `events_create` | write | `events:read_write` | `title`, `kind`, `allDay?`, `startsOn?`, `endsOn?`, `startsAt?`, `endsAt?`, `timezone?`, `reminders?` | Crea un evento propio del llamante con una de las tres formas de tiempo; un día sin hora es `allDay: true` + `startsOn` y nunca mezcla `startsAt` con `allDay: true` |
| `events_update` | write | `events:read_write` | `event_id`, `title?`, `allDay?`, `startsOn?`, `endsOn?`, `startsAt?`, `endsAt?`, `reminders?` | Cambia título, forma de tiempo/fecha o recordatorios con la **misma validación** que la API y la interfaz, incluido el cambio de una forma a otra; **sobre un evento `source`, cualquier campo de fecha se rechaza** con el mismo error de dominio que la interfaz (`source_managed`): la fecha la escribe el módulo de origen |
| `events_delete` | write | `events:read_write` | `event_id` | Borra un evento; `exposure: optional` |

- **`events_get` no entra**: la lista de próximos ya responde «cuándo es el próximo cumpleaños»; si
  más adelante hace falta el detalle, es aditivo.
- **Las `write` exigen `events:read_write`.** El Core las oculta y bloquea cuando la instancia está
  expuesta como `mcp_exposed = read`; con `read_write` se publican. Pasan por los **mismos casos de
  uso que la API**, con su validación y su auditoría; ninguna tool escribe un dato que la interfaz no
  permita escribir (la fecha de un `source` sigue siendo del origen). Las tools validan las tres
  formas de tiempo con las mismas reglas: un día sin hora es `allDay: true` + `startsOn`; nunca se
  acepta `startsAt` con `allDay: true`; `endsOn` solo con `allDay` y `>= startsOn`; `endsAt` solo sin
  `allDay` y `> startsAt`; un cambio de forma envía la forma nueva coherente.
- `mcp.description`: «Personal and shared family events: birthdays, anniversaries and upcoming
  reminders.»
- `mcp.questions`: «What is coming up this month?», «When is the next birthday I share?», «Which
  reminders do I have in the next week?».
- `docs/mcp.md` del paquete documenta **cuatro** secciones, una por tool; `pnpm mcp:catalogue` congela
  el snapshot con **cuatro** tools.

## 10. Manifest (borrador)

La `key` es **`events`** (D1 cerrada). El `name` es provisional, **`Events`**; el nombre público,
el color y el icono los fija la tarea de branding (14). La API canónica es `/api/v1/events` desde el
principio (el branding puede añadir alias, no un marcador). El bloque `mcp`/`mcp_tools` está decidido
por el propietario: una tool de lectura y tres de escritura.

```jsonc
{
  "key": "events",
  "name": "Events",
  "branding": {
    "description": "Family calendar with birthdays, anniversaries and reminders.",
    "icon": "assets/icon.svg",
    "color": "rose"
  },
  "version": "1.1.0",
  "contract": 1,
  "is_public": false,
  "app": { "visible": true },
  "migrations": [
    { "version": "1.0.0", "up": "./sql/001-init.sql", "down": "./sql/001-init.down.sql", "digest": "sha256:0000000000000000000000000000000000000000000000000000000000000000", "down_digest": "sha256:0000000000000000000000000000000000000000000000000000000000000000" },
    { "version": "1.1.0", "up": "./sql/002-source.sql", "down": "./sql/002-source.down.sql", "digest": "sha256:0000000000000000000000000000000000000000000000000000000000000000", "down_digest": "sha256:0000000000000000000000000000000000000000000000000000000000000000" }
  ],
  "settings": [
    {
      "category": "events",
      "label": "Events",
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
  "scopes": ["events:read", "events:read_write"],
  "mcp": {
    "description": "Personal and shared family events: birthdays, anniversaries and upcoming reminders.",
    "questions": [
      "What is coming up this month?",
      "When is the next birthday I share?",
      "Which reminders do I have in the next week?"
    ]
  },
  "mcp_tools": [
    {
      "name": "events_list_upcoming",
      "kind": "read",
      "audience": "user",
      "exposure": "default",
      "description": "List the caller's upcoming family events in the next N days.",
      "scopes": ["events:read"],
      "examples": ["What is coming up this month?", "When is the next birthday I share?", "Which reminders do I have in the next week?"]
    },
    {
      "name": "events_create",
      "kind": "write",
      "audience": "user",
      "exposure": "default",
      "description": "Create an all-day, timed or ranged event owned by the caller.",
      "scopes": ["events:read_write"],
      "examples": ["Add my mother's birthday on 12 April.", "Create a reminder for the dentist next Tuesday at 17:00.", "Block 20 to 22 August as an all-day trip."]
    },
    {
      "name": "events_update",
      "kind": "write",
      "audience": "user",
      "exposure": "default",
      "description": "Change an event's title, time shape or date, or reminders; a sourced event's date is rejected.",
      "scopes": ["events:read_write"],
      "examples": ["Move the dentist reminder to Wednesday at 18:00.", "Turn the trip into a timed range from 10:00 to 14:00.", "Add a reminder one day before the anniversary."]
    },
    {
      "name": "events_delete",
      "kind": "write",
      "audience": "user",
      "exposure": "optional",
      "description": "Delete an event.",
      "scopes": ["events:read_write"],
      "examples": ["Delete the cancelled anniversary."]
    }
  ],
  "events": [
    { "type": "events.reminder", "target": "user", "notify": ["push"] }
  ],
  "jobs": [
    { "key": "remind", "schedule": "*/5 * * * *", "fn": "job_remind", "timeout_seconds": 60 },
    { "key": "reconcile", "schedule": "10 0 * * *", "fn": "job_reconcile", "timeout_seconds": 120 }
  ],
  "dashboard_widgets": [
    { "key": "events.upcoming", "type": "summary", "surface": "panel", "title": "Upcoming events", "icon": "calendar", "order": 20, "data_fn": "widget_upcoming" },
    { "key": "events.next", "type": "summary", "surface": "app", "title": "Days to next event", "icon": "calendar", "order": 20, "data_fn": "widget_next" }
  ],
  "admin_pages": [
    { "route": "overview", "label": "Calendar", "icon": "calendar", "group": "module", "role": "admin" },
    { "route": "upcoming", "label": "Upcoming", "icon": "calendar", "group": "module", "role": "admin" }
  ],
  "admin_screens": [
    { "key": "calendar", "title": "Calendar", "api_route": "/api/v1/events" }
  ],
  "app_actions": [
    { "key": "new_event", "label": "New event", "icon": "add", "screen": "new_event" }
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

- `settings[].category` es `events` (snake_case de la `key`); el test del manifest exige que
  coincida.
- **No hay ajuste de hora para los eventos de todo el día.** Un evento de todo el día no tiene hora
  elegida: su `starts_at` es un ancla derivada a las 09:00 de la zona `tz` del evento, que es
  `localization.timezone` en el momento de crear y se guarda en `tz` porque el job no lee
  `public.settings`. Cambiar la zona de la instancia no mueve los eventos existentes.
- `docs.mcp` documenta las **cuatro** tools (`events_list_upcoming`, `events_create`, `events_update`,
  `events_delete`); la tarea 13 crea las secciones y el snapshot con cuatro tools. `demo` se añade en
  la tarea 14 si el módulo entra en la demo.
- **`mcp_exposed` es el techo, no la lista.** El manifest declara una tool `read` y tres `write`; con
  `mcp_exposed = read` el Core oculta y bloquea las `write`; con `read_write` se publican. La lista
  curada por defecto incluye las tres `default` y deja `events_delete` como `optional`.
- **Secuencia del manifest:** el borrador es el estado **final**. La tarea 03 declara solo lo que ya
  existe (1.0.0, scopes, settings, i18n, evento y jobs); la migración `1.1.0` entra en la 06, las
  `admin_pages`/`admin_screens` en la 09, los `dashboard_widgets` en la 10, las `app_actions` en la
  11 y el bloque `mcp` en la 13. Un manifest no declara un fichero, una página ni una tool que aún no
  existen: el instalador y el CI lo rechazan.
- **`name: "Events"` es provisional**; el nombre público, el color y el icono los fija la tarea de
  branding (14). El `color: "rose"` y el `icon` del borrador son marcadores provisionales, no
  decisiones. La API canónica es `/api/v1/events`; el branding puede añadir alias, no un marcador. La
  instancia puede renombrar con `module_registry.public_names` sin tocar el paquete.
- **Versión del manifest:** la tarea 03 nace en `1.0.0`; cuando la tarea 06 añade la migración
  `1.1.0`, el manifest sube a `1.1.0`. Sin ese salto el Core rechaza la actualización con «is not
  newer» (`packages/core/src/modules/service.ts`).
- `contract: 1` y los `digest` se rellenan al implementar.

## 11. i18n

- **Nueve locales** (`en, es, ca, it, fr, de, pt, gl, eu`), `en` siempre.
- Las etiquetas del módulo (tipos, estados, páginas de admin, títulos de widget) van a
  `packages/events/locales/<locale>.json`, con el texto inglés como clave; el instalador las copia a
  `public.translations` con `source = 'module:events'`.
- Los textos de interfaz del panel, la app y la PWA (calendario, formularios, errores, etiqueta del
  tipo de notificación, cuerpo del aviso) van al catálogo general `packages/i18n/catalog.en.json`
  (claves = texto inglés literal) y a `packages/i18n/locales/<locale>.json`; las cadenas Android van
  a sus recursos. No existen `catalog.<locale>.json` ni claves con puntos: la clave es el texto
  inglés (`"Event reminders"`, `"in {n} days"`). `pnpm i18n:scan` y `pnpm i18n:check` son la puerta.
- La etiqueta del tipo de notificación se revisa en las tres superficies de silencio (panel, app y
  PWA) y los textos de §7.6 se revisan en la tarea 02.
- Los mensajes de error nuevos usan `code` + mensaje inglés por defecto (ADR 0007) y traducción en
  los nueve.
- Las fechas se formatean con los helpers del ADR 0008 en el idioma de la petición; el servidor no
  manda frases formateadas.

## 12. Superficies

Regla de [`client-parity.md`](../../conventions/client-parity.md): cada tarea declara las tres.

### 12.1 Panel (`apps/admin`, `/panel`)

| Pantalla | Qué ofrece |
|---|---|
| **Calendario** (`/panel/events`) | Mes natural del llamante (sus eventos y los compartidos con él), navegación de mes, alta rápida, leyenda por tipo, badges de participantes y recordatorios; un evento de todo el día ocupa todos sus días (`starts_on..ends_on`) y un rango con hora se pinta de inicio a fin |
| **Próximos** (`/panel/events/upcoming`) | Lista de 30 días del llamante ordenada por inicio, con hora de inicio o «todo el día», filtro por tipo, edición y archivo |
| **Detalle** (`?event=<id>`) | Título, forma de tiempo (todo el día con fin opcional, hora concreta o rango con hora), participantes (selector solo con acceso al módulo), recordatorios, notas y última edición (persona y fecha); cualquier audiencia edita, borra y sale; el creador no puede salirse (acción deshabilitada con el error de dominio) y sí puede borrar; si es `source`, fecha bloqueada («gestionado por Documentos»), referencia y enlace al módulo de origen; título y recordatorios editables sin asteriscos |
| **Alta/edición** | Selector de las tres formas: todo el día (`startsOn`, `endsOn` opcional), hora concreta (`startsAt`) o rango con hora (`startsAt`, `endsAt`); misma validación que la API y el MCP; nunca envía `startsAt` con `allDay: true`; cambio de forma limpia los campos de la anterior |
| **Ajustes** (`/panel/modules/events`) | Recordatorio por defecto y máximo de recordatorios; concesiones y demo, como todo módulo. Las 09:00 son el ancla derivada de un evento de todo el día en su zona `tz`, no una hora elegida ni un ajuste |
| **Dashboard** | Widget `upcoming`: eventos del llamante en los próximos 7 días y el siguiente |

La administración (concesiones, ajustes) vive en la ficha del módulo, como en el resto del panel; el
calendario es la página del módulo y **no** enseña los eventos de otros, aunque la sesión sea
`admin`: la propiedad del evento manda.

### 12.2 App Android (`apps/android`)

| Pantalla | Qué ofrece |
|---|---|
| Módulo (`EventsScreen`) | Próximos y calendario de mes del llamante (creador o participante), con los mismos datos que el panel |
| Detalle | Evento, participantes, recordatorios, notas; un `source` enseña la fecha bloqueada y deja editar título y recordatorios |
| Alta/edición | Tipo, título, fecha con las tres formas (todo el día con fin opcional, hora concreta o rango con hora), participantes y recordatorios (máximo y offsets validados, misma validación que la API); cualquier audiencia edita; el creador no puede salirse (acción deshabilitada con el error de dominio) y sí puede borrar |
| Widget de portada | `events.next`: días hasta el siguiente evento del llamante y su título; un evento de todo el día usa su ancla derivada y el widget no promete una hora que no existe |
| Push | `events.reminder` abre el evento; el tipo se puede silenciar en Ajustes → Notificaciones |

El cambio llega al APK: sube `versionName`/`versionCode` y añade su entrada en `Changelog.kt`
(español e inglés).

No lleva en v1: administración de concesiones ni ajustes del módulo (en el panel, como el resto).

### 12.3 PWA (`/app`)

| Pantalla | Qué ofrece |
|---|---|
| `/app/events` | Próximos y calendario del llamante; un evento de todo el día ocupa todos sus días, un rango con hora se pinta de inicio a fin y la lista muestra hora o «todo el día» |
| `/app/events/event` | Detalle, alta y edición con las tres formas de tiempo y recordatorios (misma validación que la API); cualquier audiencia edita, borra y sale (el creador no puede salirse); última edición visible; `source` con fecha bloqueada, título y recordatorios editables |
| Avisos | El recordatorio aparece en la lista de avisos de la PWA al abrirla; sin push web |

Sin widgets ni FCM (limitación de la PWA, sprint 22). La administración enlaza al panel; no se
duplica. La PWA **no** promete notificación en segundo plano y la interfaz no lo insinúa.

## 13. Privacidad, retención y desinstalación

- **Datos**: títulos, fechas, participantes y notas son datos personales de la familia. No hay
  documentos ni adjuntos. El aviso push lleva título y offset, nunca notas ni participantes (§7.6).
  El título de un evento `source` no lleva el nombre del titular ni datos personales; el 28 ajusta su
  plantilla.
- **Acceso**: módulo activo + concesión en la puerta; RLS por audiencia (creador + participantes con
  `user_id`, §5.5); el pool de servicio es el único escritor y filtra además por la audiencia.
- **Auditoría del puente**: `event_link_ops` guarda la terna, la operación, el actor y el resultado;
  no guarda títulos ni fechas. 365 días.
- **Retención** (constantes de la migración, no ajustes; cambiarlas es una migración):

  | Dato | Retención |
  |---|---|
  | Evento archivado y sus recordatorios | 30 días, luego poda |
  | Evento `source` descartado | Sin poda por tiempo; `remove` del origen borra la proyección entera (descarte incluido) y se desinstala con el módulo |
  | Recordatorios `sent`/`cancelled`/`skipped` | 365 días, luego poda |
  | `event_link_ops` | 365 días, con poda perezosa en cada operación del puente (no en el job) |

- **Borrado de usuario**: `created_by`, `participants.user_id` y `event_link_ops.actor_id` pasan a
  `null` con `on delete set null` (D16 del Core). Si el creador desaparece, el evento sobrevive y los
  participantes con `user_id` siguen siendo audiencia; si no queda ninguno, los recordatorios
  pendientes se marcan `skipped/no_recipients` en el siguiente tick y no se avisa a nadie.
- **Desinstalación**: `down` de `1.1.0` y `1.0.0`, esquema borrado, jobs y ajustes limpiados; no hay
  bucket ni objeto externo. Lo que el módulo proyectaba de otro desaparece con él; el origen conserva
  su dato. Desactivar o desinstalar el **origen** no borra sus proyecciones ni las marca con un estado
  especial: el origen apunta la baja pendiente y la drena al volver `available()`; la UI ofrece borrar
  la proyección a quien puede verla y la API/puerto, a cualquier llamante con acceso al módulo. No
  queda ningún reloj ni ninguna fila en `public` salvo lo que el Core limpia siempre (settings,
  translations, registry).
- **Acceso revocado**: la entrega de avisos de Core (tarea 02b) descarta a los destinatarios que ya
  no tienen acceso al módulo; no se envía un push que no pueda abrirse.
- **MCP (decidido por el propietario)**: cuatro tools, una de lectura (`events_list_upcoming`) y tres
  de escritura (`events_create`, `events_update`, `events_delete`); las `write` exigen
  `events:read_write`, filtran por la audiencia, no escriben lo que la interfaz no permite y no
  devuelven notas ni participantes. Desconectar la concesión corta el acceso en la siguiente petición.

## 14. Pruebas y criterios de aceptación

### 14.1 Pruebas

| Nivel | Qué |
|---|---|
| Dominio (90/80) | Ocurrencia anual, 29/02, offsets `hours`/`days` con cambio de hora, `armReminders`, estados, validación de `reminder_spec`, título y notas. **Tres formas de tiempo**: todo el día de un día (`all_day`, `starts_on`, sin `ends_on`), rango de días (`ends_on >= starts_on`), hora concreta (`starts_at`, sin `ends_at`), rango con hora del mismo día y de varios días (`ends_at > starts_at`); el ancla derivada de todo el día es las 09:00 de `tz` y se recalcula al cambiar `starts_on`; `yearly` exige `all_day`; recordatorios siempre relativos a `starts_at` y sin recordatorio de fin para un rango; **cambio de una forma a otra** (todo el día → hora concreta → rango con hora → todo el día) limpia los campos de la forma anterior y rearma los recordatorios en la ocurrencia nueva |
| Puertas (85/75) | zod de alta/edición, autorización por scope, envelope sin fugas, `409 source_managed` (cualquier campo de fecha), `409 owner_cannot_leave`, `404` al salir sin ser participante, idempotencia; **validación de las tres formas**: `allDay: true` + `startsOn` válido, `startsAt` con `allDay: true` rechazado (`validation_failed`), `endsOn` sin `allDay` o `< startsOn` rechazado, `endsAt` con `allDay` o `<= startsAt` rechazado, `allDay: false` sin `startsAt` rechazado, `startsOn`/`endsOn` con `allDay: false` rechazados; las mismas reglas en la API y en las tools MCP; el `PATCH` de un `source` rechaza `allDay`/`startsOn`/`endsOn`/`startsAt`/`endsAt` |
| Puente | Los seis casos P1–P6 de §8.6 con `packages/fixture`; forma exacta del tipo (test de tipos); una fecha `startsAt` sin hora (`YYYY-MM-DD`) se guarda como `all_day = true` + `starts_on` con ancla 09:00 de `tz` y `get` la devuelve como fecha sin hora; un instante ISO se guarda con `all_day = false`; `update` con fecha sin hora mueve `starts_on` y recalcula `starts_at` |
| Jobs | Doble ejecución = un aviso por destinatario; rollback deja `scheduled`; sin destinatarios = `skipped/no_recipients`; aviso de más de una hora = `skipped/late`; avance anual; sin tabla de intenciones; 200 filas × 3 destinatarios se parten en lotes de ≤400 avisos sin revertir; un evento de todo el día avisa según su ancla 09:00 de `tz`; un rango solo genera recordatorios desde el inicio |
| RLS / aislamiento | Creador ve; participante con `user_id` ve; otro no ve; cualquier audiencia edita y borra; el creador no puede salir (`409`); al salir el participante deja de ver y sus recordatorios dejan de encolarse; `authenticated` no escribe; API sin acceso = `403`; un usuario sin acceso al módulo no se puede añadir como participante |
| Notificaciones | Tipo en el catálogo, etiqueta en las tres superficies (panel, app y PWA), silencio efectivo, sin clave cruda, un aviso por destinatario; `notify: ["push"]`; `publishPending` mapea `event_id`/`title`/`value`/`unit`/`starts_at`; el destinatario sin acceso al módulo se descarta |
| MCP | Cuatro tools: `events_list_upcoming` (`read`, `events:read`, `exposure: default`) y `events_create`/`events_update`/`events_delete` (`write`, `events:read_write`; `delete` `exposure: optional`); `audience: user`; `docs/mcp.md` y snapshot con cuatro secciones |
| i18n | Las nueve locales con las mismas claves; `i18n:check` y `i18n:scan` |
| Migraciones | `up` y `down` de `1.0.0` y `1.1.0`, digests, instalación/desinstalación, vista y políticas; los checks de las tres formas de tiempo (`all_day` ↔ `starts_on`, `ends_on`, `ends_at`, `yearly` → `all_day`) viven en `1.0.0`, y `1.1.0` solo añade `source_*`/descarte |
| E2E | Crear cumpleaños con «1 día antes» → un aviso por destinatario; crear un evento de todo el día de un día y un rango de días → el calendario ocupa todos sus días y próximos dice «todo el día»; crear un rango con hora de varios días → se pinta de inicio a fin; enlazar un documento falso (fecha sin hora) → evento de todo el día, cambiar la fecha → el recordatorio se mueve, el ancla se recalcula y los offsets no cambian; editar recordatorios desde eventos → `get` los refleja; desinstalar → sin avisos |

### 14.2 Criterios de aceptación del sprint

1. Crear un cumpleaños con «1 día antes» produce exactamente **un** aviso por destinatario en el
   instante calculado en la zona `tz` del evento; ejecutar el job otra vez no produce ninguno.
2. Un evento anual avanza de año sin intervención; el 29 de febrero se celebra el 28 en año no
   bisiesto; «2 días antes» mantiene la hora local en el cambio de hora.
3. El puente tiene **exactamente** la forma de §8.2 y los seis casos P1–P6 están en verde con un
   consumidor falso; ni una línea de documentos.
4. Cambiar la fecha del origen mueve la proyección y sus recordatorios en la misma transacción **sin
   cambiar los offsets**; borrar el origen borra el evento; desinstalar eventos hace desaparecer la
   opción del consumidor; los recordatorios se editan desde eventos.
5. Un evento con documento de origen **no** produce dos avisos: el evento emite, el origen no.
6. El módulo no declara `requires` ni lee otro esquema; el instalador acepta su DDL sin excepciones.
7. El evento es de quien lo crea y se comparte con participantes **con acceso al módulo**; la
   audiencia no es de lectura: cualquier miembro edita, borra y sale, el creador añade participantes
   **no puede salirse** (`409 owner_cannot_leave`, la UI deshabilita la acción) y sí puede borrarlo;
   al salir un participante se borra su fila, deja de ver el evento, se cancelan sus recordatorios
   pendientes y no recibe notificación; la RLS prueba creador/participante/otro, el selector rechaza
   a quien no tiene acceso y el panel no enseña eventos ajenos.
8. Panel, app y PWA ofrecen calendario, alta y detalle; las tres cadenas existen en los nueve
   idiomas; el APK sube versión y changelog.
9. `pnpm lint`, `pnpm tsc`, `pnpm test`, build del admin, `:app:testDebugUnitTest`, `i18n:check`,
   `check:openapi` y `check:ai-docs` en verde, y `scripts/verify-local.sh` ejecutado.
10. Auditoría de seguridad (OWASP) sin hallazgos altos abiertos.
11. La desinstalación es limpia: ni filas, ni jobs, ni avisos posteriores; reinstalar empieza vacío y
    vuelve a ofrecer el enlace.
12. El manifest declara `mcp`/`mcp_tools` con **cuatro** tools: `events_list_upcoming` (`read`,
    `events:read`) y `events_create`/`events_update`/`events_delete` (`write`, `events:read_write`;
    `events_delete` `exposure: optional`); `events_update` rechaza la fecha de un `source`;
    `docs/mcp.md` y el snapshot tienen cuatro secciones; D1 cerrada con `key: "events"`.
13. El push de `events.reminder` lleva `event_id` y título (nunca el nombre del titular), no se
    entrega a quien perdió acceso al módulo, y un lote de 200 recordatorios × 3 destinatarios se
    parte en ticks sin revertir el job.
14. La última edición (persona y fecha) queda registrada en el evento en cada edición, cambio de
    participantes o salida, sin historial completo.
15. Borrar una proyección deja un descarte que impide recrearla: `create`/`update` del origen son
    éxitos idempotentes que no la reviven y `get` devuelve `null`; `remove(source)` es la única forma
    de retirar el descarte —borra la proyección entera, descarte incluido— y deja la terna libre para
    que un `create` posterior regenere el evento.
16. Todo evento tiene una de las tres formas de tiempo: **de todo el día** (`allDay: true` +
    `startsOn`, `endsOn` opcional `>= startsOn`), **hora concreta** (`allDay: false`, `startsAt`, sin
    `endsAt`) o **rango con hora** (`allDay: false`, `startsAt` y `endsAt > startsAt`). Los checks de
    la base viven en la migración `1.0.0`; `allDay` y `startsOn` se dan juntos; `endsOn` solo con
    `allDay`; `endsAt` solo sin `allDay`; un anual exige `allDay: true`; nunca se acepta `startsAt`
    con `allDay: true`. La API, el MCP y la interfaz aplican la misma validación, al crear, al editar
    y al cambiar de una forma a otra.
17. Un evento de todo el día no finge una hora: su `starts_at` es un ancla derivada a las 09:00 de
    `tz` de `starts_on`, se recalcula al cambiar la fecha y alimenta los recordatorios; en v1 todos
    los recordatorios son relativos al inicio y un rango no genera recordatorios de fin. El
    calendario ocupa todos los días de un rango de todo el día, pinta de inicio a fin un rango con
    hora y próximos ordena por inicio mostrando la hora o «todo el día».
18. El puente no cambia de forma: una caducidad viaja como `startsAt` con fecha ISO sin hora
    (`YYYY-MM-DD`); el adaptador la reconoce y guarda `all_day = true` + `starts_on`, con `tz` de la
    instancia y el ancla derivada. Cambiar la caducidad mueve `starts_on` y recalcula el ancla sin
    tocar título ni recordatorios; `get` devuelve la fecha sin hora.
19. Las pruebas cubren las tres formas, la validación cruzada y el cambio de una forma a otra en
    dominio, API/MCP, calendario/próximos, jobs y puente, y los checks de migración están en `1.0.0`.

## 15. Desglose de tareas

Cada tarea es pequeña, ordenada y con su aceptación. La columna «Superficies» dice qué toca de panel
/ app / PWA; `—` es «no cambia», nunca silencio. La columna «Depende de» usa los números de esta
tabla.

| # | Tarea | Depende de | Superficies (panel / app / PWA) | Aceptación |
|---|---|---|---|---|
| 01 | Core: puerto `EventLinkPort` (`available`/`create`/`update`/`get`/`remove`), resolución, implementación nula y doble en memoria | — | — | La forma es §8.2, incluidas `get`, la implementación nula y la semántica de `update`; sin módulo/activación/concesión `available()` es `false`; pruebas de tipos y del consumidor falso |
| 02 | Core: notificación `events.reminder` y sus etiquetas | — | Panel: silencio · App: silencio · PWA: silencio | El tipo aparece en las tres superficies, silencia y no enseña la clave cruda; nueve idiomas; catálogo en verde |
| 02b | Core: entrega de `events.reminder` (data del push y acceso del destinatario) | 02 | — | `publishPending` mapea `resource_id` ← `event_id`, `title`, `value`, `unit`, `starts_at`; `target: user` descarta a quien no tiene acceso al `module_key`; pruebas de ambos |
| 03 | Manifest, paquete y migración 1.0.0 (tablas con las tres formas de tiempo, vista y RLS de audiencia, `last_edited_by/at`, locales, jobs base) | 01, 02 | — (sin UI en esta tarea) | Manifest con `key: events`; instalar/activar/desinstalar limpio; `up`/`down` y digests; columnas `all_day`, `starts_on`, `ends_on`, `starts_at`, `ends_at` y sus checks en `1.0.0` (no en `1.1.0`); FK a `profiles`; la vista `events_my_events` y sus políticas; `last_edited_by`/`last_edited_at` en el evento; nueve locales |
| 04 | Dominio temporal: las tres formas, ocurrencia anual y offsets | 03 | — | Tabla de casos: año, 29/02, horas/días con DST; las tres formas (todo el día de un día, rango de días, hora concreta, rango con hora del mismo día y de varios días) con su validación; ancla derivada 09:00 de `tz` y recálculo al cambiar `starts_on`; `yearly` exige `all_day`; `armReminders`; un cambio de fecha o de forma no cambia la especificación; un rango no genera recordatorio de fin |
| 05 | Jobs `remind` y `reconcile` | 04 | — | Dos ejecuciones = un aviso por destinatario con `notify: ["push"]`; `{notices}` en la misma transacción; sin intenciones ni cron TS; lote ≤400 avisos (200×3 se parte en ticks); sin destinatarios = `skipped/no_recipients`; avance anual; poda; todo el día avisa según su ancla 09:00 de `tz` y un rango solo desde el inicio |
| 06 | Migración 1.1.0: proyección, descarte, unicidad y `event_link_ops` | 03 | — | Terna única y no liberada por el descarte; `dismissed_at/by` y vista `events_my_events` reemplazada; `down` limpio; la traza sobrevive al borrado; el manifest sube a `1.1.0` (si no, el Core rechaza «is not newer»); `1.1.0` no toca columnas ni checks de las formas de tiempo |
| 07 | Adaptador `create`/`update`/`get`/`remove` y registro del host | 01, 04, 06 | — | P1–P6 en verde con `packages/fixture`; `create`/`remove` idempotentes; `startsAt` como fecha sin hora (`YYYY-MM-DD`) guarda `all_day = true` + `starts_on` con ancla 09:00 de `tz` y `get` la devuelve como fecha sin hora, mientras un instante ISO guarda `all_day = false` + `starts_at`; `update` solo cambia la fecha (recalcula el ancla si es todo el día) y no toca título ni recordatorios; `get` los devuelve; un miembro con acceso al módulo (aunque no sea creador/participante) actualiza y borra; un evento descartado no lo reviven `create`/`update`, `get` es `null` y `remove` borra la proyección entera (descarte incluido), libera la terna y el `create` siguiente la regenera; el origen no borra al desinstalar y `create` idempotente resiembra; `409 source_managed` |
| 08 | API `/api/v1/events` + OpenAPI | 05, 07 | — (API; app y PWA la consumen) | Endpoints, scopes, zod, idempotencia, filtro de audiencia de lectura, escritura para cualquier audiencia, `POST /{id}/leave` con `409 owner_cannot_leave` y `404` para no participantes, `last_edited_by/at` en el recurso, y `GET /api/v1/events/participant-candidates` (concesiones en TS); `allDay`/`startsOn`/`endsOn`/`startsAt`/`endsAt` con la misma validación de las tres formas y rechazo de `startsAt` con `allDay: true`; rango de `GET` por días de todo el día y solape de rangos con hora; `PATCH` de `source` rechaza cualquier campo de fecha; `check:openapi` verde; doble alta no duplica; `source` no se crea por API; candidatos solo con acceso y sin endpoints de administración; cualquier audiencia puede borrar/descartar |
| 09 | Panel: calendario, próximos, detalle y ajustes | 08 | Panel | Cada ruta abre con sesión; cualquier audiencia edita, borra y sale; el creador no puede salir (acción deshabilitada con el error de dominio); se muestra la última edición; selector y validación de las tres formas de tiempo (todo el día con `endsOn` opcional, hora concreta o rango con hora) igual que API/MCP; calendario con rangos de todo el día ocupando todos sus días y rangos con hora pintados de inicio a fin; próximos muestra hora o «todo el día»; `source` con fecha bloqueada, título y recordatorios editables; el selector de participantes solo ofrece personas con acceso (endpoint 08, probado aquí); ajustes guardados |
| 10 | Widgets `upcoming` (panel) y `next` (app) | 09 | Panel; App | Cuentan los eventos del llamante en su ventana (7 días) usando el inicio (`starts_at`, ancla derivada en todo el día); no prometen equivalencia exacta con el mes del calendario porque la ventana es otra; un fallo de la función no rompe el dashboard |
| 11 | App Android: pantalla, calendario, detalle, alta, widget y push | 02b, 10 | App | APK con changelog; el push abre el evento; el tipo se silencia; cualquier audiencia edita, borra y sale; el creador no puede salir; última edición visible; las tres formas de tiempo con la misma validación; calendario y próximos pintan rangos y «todo el día»; `source` con fecha bloqueada, título y recordatorios editables; el selector de participantes usa el endpoint 08 |
| 12 | PWA (`/app`): calendario, lista, alta y recordatorios | 10 | PWA | Mismo flujo sin widgets ni FCM; cualquier audiencia edita, borra y sale; el creador no puede salir; última edición visible; las tres formas de tiempo con la misma validación; rangos y «todo el día» en calendario y lista; el aviso se ve en la lista de la PWA al abrirla; `source` con fecha bloqueada, título y recordatorios editables; el selector de participantes usa el endpoint 08 |
| 13 | MCP: `events_list_upcoming`, `events_create`, `events_update`, `events_delete` | — | — (MCP) | Una tool `read` (`events:read`) y tres `write` (`events:read_write`, `audience: user`; `events_delete` `exposure: optional`); `events_update` y `events_delete` siguen la misma regla de audiencia que la API (cualquier audiencia edita/borra, `409 owner_cannot_leave` no aplica porque no hay tool de salida); `events_create`/`events_update` aceptan `allDay`, `startsOn`, `endsOn`, `startsAt`, `endsAt` y aplican la misma validación que la API y la interfaz (un día sin hora es `allDay: true` + `startsOn`, nunca `startsAt` con `allDay: true`; cambio de forma coherente); `events_update` rechaza cualquier campo de fecha de un `source`; `docs/mcp.md` con cuatro secciones; snapshot con cuatro tools |
| 14 | Branding, landing, docs del paquete, demo y auditoría | todas | Panel: docs · App/PWA: — · landing | Nombre público, color e icono decididos y aplicados; alias opcional; la landing solo afirma lo entregado; auditoría sin altos; `verify-local.sh` |

## 16. Decisiones cerradas y recomendaciones

**No quedan decisiones de contrato abiertas.** D1, D2, D6 y D9 están cerradas. La única tarea
pendiente de decisión es el **branding** (tarea 14: nombre público, color e icono). D7–D8 son
recomendaciones no bloqueantes, con valores por defecto.

**Cerradas (no se reabren):** D1: `key: "events"` en el 27 (y `documents` en el 28), fijada en la
primera migración; el nombre público/color/icono son branding, la API canónica es `/api/v1/events` y
la instancia puede renombrar con `module_registry.public_names`. **D2 (propietario, 2026-12-14): sí,
MCP**, con **cuatro** tools: `events_list_upcoming` (`read`, `events:read`) y `events_create`,
`events_update`, `events_delete` (`write`, `events:read_write`, `audience: user`; `delete` con
`exposure: optional`); `events_update` rechaza la fecha de un `source`. **D6:** la zona es la de la
instancia en el momento de crear (`localization.timezone`, por defecto `UTC`) y se guarda en `tz`;
no hay constante `Europe/Madrid`. Por corrección del propietario, el módulo de eventos es el único
dueño de recordatorios y notificaciones; el evento es del creador y se comparte con participantes con
`user_id` o nombre libre; la audiencia (y los destinatarios) son el creador y los participantes con
`user_id`; **la audiencia escribe**: cualquiera dentro edita, elimina y sale, el creador añade
participantes y no puede salirse, y al salir se borra la fila de participante sin notificación;
borrar una proyección deja un descarte que `create`/`update` no reviven; la última edición se
registra (persona y fecha), sin historial; la fecha de una proyección es del origen, y el título
(fijado al crear) y los recordatorios del evento (§3). Por decisión de producto, **D9 queda cerrada**: para añadir un participante hace
falta que tenga acceso al módulo; el selector solo ofrece personas con acceso y no hay recordatorio
para quien no puede abrir el evento (la entrega de Core, tarea 02b, filtra los accesos revocados).
Las recomendaciones anteriores de destinatario único, modelo de personas y calendario de toda la
instancia quedan sustituidas por esas frases.

**Cerrada por el propietario (2026-12-14): las tres formas de tiempo.** Un evento es de todo el día
(`all_day = true` + `starts_on`, con `ends_on` opcional), a una hora concreta (`starts_at`, sin
`ends_at`) o un rango con hora (`starts_at` y `ends_at > starts_at`); los anuales exigen `all_day =
true`; la fecha sin hora del puente se guarda como todo el día; los checks base entran en la `1.0.0`.
Las columnas y validaciones exactas están en §5.2, §5.6 y §9.

**Recomendaciones de producto (no bloquean):**

| # | Tema | Recomendación |
|---|---|---|
| **D7** | Retención | Archivados 30 días; historial de recordatorios y trazas 365. Constantes, no ajustes; cambiarlas es migración |
| **D8** | Recurrencia | Solo `yearly` para cumpleaños y aniversarios. Semanal/mensual o «cada N» es otra decisión y otro modelo |

## 17. Riesgos y lo que se descarta

- **Una sola forma de tiempo por evento.** Si la API o el MCP recibe una mezcla (por ejemplo
  `startsAt` con `allDay: true` o `endsAt <= startsAt`), rechaza con `validation_failed`; la base lo
  respalda con sus checks. Cambiar de forma limpia los campos de la anterior y rearma los
  recordatorios en la ocurrencia nueva. El ancla derivada de un evento de todo el día es solo interna
  (09:00 de `tz`), no una hora que el usuario o el origen elijan, y un rango no genera recordatorios
  de fin en v1.
- **Dos campos, dos dueños.** Si el 28 intenta cambiar el título o los recordatorios por `update`, se
  ignoran; si la UI de eventos intenta cambiar la fecha de un `source`, `409 source_managed`. El
  título es del evento desde su creación, sin asterisco. La fecha no puede tener dos escritores.
- **Un escritor por accidente fuera de la transacción.** Si el 28 llama al puerto fuera de su
  transacción, la proyección puede discrepar y el cron no puede repararla (no lee el origen).
  Mitigación: la resolución entrega el `db` del llamante, el contrato lo exige y P6 lo prueba; el
  revisor del 28 debe mirar que la llamada esté dentro de `withTx`.
- **Duplicado por reintento.** Si el job sellara fuera de la transacción del aviso, un fallo
  posterior duplicaría. Mitigación: `state = 'sent'` y **todos** los `notices` en la misma
  transacción; la clave única es la segunda cerradura. Un destinatario añadido después no recibe el
  aviso retroactivo.
- **Una notificación que llega tarde.** Un evento creado con un offset ya vencido no se envía: la API
  lo rechaza y la UI explica qué offsets caben. Un recordatorio que quede más de una hora en el
  pasado se marca `skipped/late`.
- **El 29 de febrero.** Se celebra el 28 en año no bisiesto; está en el dominio y en los tests, no en
  la cabeza de nadie.
- **El origen se desinstala y las proyecciones quedan.** Es lo esperado: no hay hook de Core después
  del commit ni un estado especial. Si el origen borra un dato con el puente caído, apunta la baja
  pendiente y la drena al volver `available()`. La UI ofrece borrar la proyección a quien puede verla;
  la API/puerto, a cualquier llamante con acceso al módulo; al reinstalar el origen, `create`
  idempotente resiembra el vínculo.
- **El puente acopla los sprints.** El 27 no puede esperar al 28 ni al revés: la forma está fijada y
  el consumidor falso la prueba hoy. Cambiarla después es una versión nueva del puerto, no un ajuste
  silencioso.
