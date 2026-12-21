---
id: sprint-27-eventos
titulo: Un módulo de eventos familiares: cumpleaños, aniversarios y recordatorios
area: core + web + app
estado: en cierre 2026-12-21 · T01–T13 mergeadas en sprint/27-eventos-impl · T14 (landing, docs, demo y auditoría) en su PR de cierre
spec: docs/tasks/sprint-27-eventos/spec.md
plan: docs/tasks/sprint-27-eventos/spec.md
---

# Sprint 27 — Eventos familiares

El propietario quiere que la familia no vuelva a olvidar una fecha. Hoy los cumpleaños, los
aniversarios y los vencimientos viven en la cabeza de alguien o en una nota del móvil. Este sprint
diseña un **módulo de eventos familiares**: un calendario personal que se comparte, un widget de
próximos y recordatorios que llegan como notificación **X horas o X días antes**. Y, además, el
puente que permitirá a **otro módulo** crear un evento a partir de un dato suyo: documentos lo usará
en el sprint 28, y el 27 lo entrega y lo prueba con un consumidor falso, sin escribir una línea del
módulo de documentos.

**Este sprint es de diseño.** No hay código, ni migraciones aplicadas, ni pantallas: el entregable
es la [spec](spec.md) aprobable y el desglose de tareas. El número 27 se asigna con este directorio
(regla de [`docs/tasks/README.md`](../README.md)); la rama es `sprint/27-eventos`, creada sobre
`sprint/26-finanzas` para no asumir que el 26 está mergeado.

## La decisión del propietario

> "mi idea es que el modulo de documentos te pregunte si queires generar un evento en el modulo de
> eventos y los eventos podrán tener recordatorios X horas o días antes"

Y la corrección posterior, que manda igual:

> "Mi idea es que el de los recordatorios sea el modulo de eventos. El de documentos puede tener
> asociado un evento (y generar un evento asociado) y este tendrá notificaciones. Estaría bien que
> los eventos sea de la persona que lo crea y luego puedas añadir personas tambien"

De ahí salen las piezas que el diseño no puede perder: el **puente entre módulos** (documentos
pregunta, el evento se crea), los **recordatorios configurables** por evento, y la **propiedad del
evento**: es de quien lo crea y se comparte añadiendo personas. El módulo de eventos es el **único
dueño de los recordatorios y de las notificaciones**; ningún otro módulo tiene motor de avisos. La
fecha tiene un solo dueño y nunca se notifica dos veces por el mismo hecho.

## Lo que ya existe (no se reinventa)

- El **sistema de módulos** con manifest, DDL versionado, RLS por esquema, scopes, ajustes, páginas
  de panel, widgets, jobs, eventos e i18n: [`docs/ai/module-system.md`](../../ai/module-system.md).
- El **camino de notificaciones** ya ejercitado: un job de módulo no escribe `public`; devuelve
  `notices` y el despachador las encola en la misma transacción (NotNow, `packages/todo/sql/007-planning.sql`).
  El catálogo de tipos que un dispositivo puede silenciar vive en
  `packages/core/src/notifications/catalog.ts`.
- El **precedente de puerto en `packages/core`**: `packages/core/src/api/admin-actions.ts` define una
  interfaz con su adaptador Postgres y su doble en memoria, sin que las puertas conozcan el dominio.
- La **idempotencia de escrituras** (`public.api_idempotency`, 0047) y la **auditoría de acciones de
  administración** (`public.admin_actions`, 0050).
- El **patrón de fechas** del ADR [0008](../../adr/0008-fechas-y-moneda.md): instantes UTC, fechas de
  calendario explícitas para eventos de todo el día, y la zona solo en el borde de presentación. Un
  evento puede ser de **todo el día** (`allDay` + `startsOn` y `endsOn` opcional), de **una hora
  concreta** (`startsAt` sin `endsAt`) o un **rango con hora** (`startsAt` y `endsAt` posterior); las
  09:00 de un evento de todo el día son solo su ancla derivada, no una hora elegida.
- El **módulo de prueba** `packages/fixture` (`027apps.devOnly: true`), que ya ejercita el runtime de
  módulos: el consumidor falso del puente no necesita nada más.

## Lotes y tareas

Cada tarea declara sus tres superficies ([`client-parity.md`](../../conventions/client-parity.md))
y sus cadenas en los nueve idiomas. La aceptación de cada una está en el
[desglose de la spec](spec.md#15-desglose-de-tareas) y se repite aquí como puerta del lote.

### Lote 0 — Core: el puente, la notificación y la entrega (base de todo lo demás)

| # | Tarea | Entregable | Aceptación |
|---|---|---|---|
| 01 | Puerto `EventLinkPort` en Core y resolución por acceso | Interfaz exacta (`available`, `create`, `update`, `get`, `remove`), `resolveEventLinkPort`, implementación nula, doble en memoria y pruebas | La forma es la de la spec §8.2, sin campos ni operaciones de más; sin módulo, sin activación o sin concesión la resolución devuelve la implementación nula (`available() === false`); un módulo falso crea, lee, actualiza y borra sin leer otro esquema |
| 02 | Notificación `events.reminder` | Tipo en el catálogo de Core, etiqueta en el panel, la app y la PWA, cadenas en los nueve idiomas | La pantalla de silencio lista el tipo en las tres superficies, silenciarlo calla el recordatorio y ninguna superficie enseña la clave cruda; `pnpm i18n:check` en verde |
| 02b | Core: entrega de `events.reminder` | Rama de `publishPending` que mapea `resource_id` ← `event_id`, `title`, `value`, `unit`, `starts_at`; filtro de destinatarios sin acceso al `module_key` | El push lleva el id y el texto del evento; un destinatario con acceso revocado no recibe el aviso; pruebas de ambas cosas |

### Lote 1 — Módulo: datos, dominio y puente

| # | Tarea | Entregable | Aceptación |
|---|---|---|---|
| 03 | Manifest, paquete y migración 1.0.0 | Manifest con `key: events`; eventos con las tres formas de tiempo (`all_day`, `starts_on`, `ends_on`, `starts_at`, `ends_at` y sus checks), participantes, `reminder_spec`, recordatorios, `last_edited_by/at`, ajustes, RLS de creador+participantes y locales | Instalar, activar y desinstalar limpio; `up`/`down` con digest; columnas y checks de tiempo en `1.0.0`; FK a `profiles` con `on delete set null`; la vista de audiencia y sus políticas; `last_edited_by`/`last_edited_at` en el evento; las nueve locales existen |
| 04 | Dominio temporal: las tres formas, ocurrencia anual y offsets | Cálculo de la próxima ocurrencia, 29 de febrero, horas/días con cambio de hora, validación de todo el día / hora concreta / rango con hora, ancla derivada 09:00 de `tz`, cambio de forma y recálculo | Tabla de casos en verde: cumpleaños que rueda de año, 29/02 en año no bisiesto, «2 días antes» conserva la hora local en la zona `tz` del evento; las tres formas y la validación cruzada; `yearly` exige `all_day`; cambiar `starts_on` recalcula `starts_at`; pasar de una forma a otra rearma los recordatorios sin tocar su especificación; un rango no genera recordatorio de fin |
| 05 | Jobs `remind` y `reconcile` | Reclamo idempotente, `notices` con `notify: ["push"]` por destinatario, lote de ≤400 avisos, avance anual, reconciliación y poda | Ejecutar el job dos veces deja **un** aviso por destinatario; un módulo inactivo no ejecuta; si la transacción falla, el recordatorio sigue programado; 200 filas × 3 destinatarios se parten en ticks sin revertir; no hay tabla de intenciones ni cron en TS; todo el día avisa según su ancla 09:00 de `tz` y un rango solo desde el inicio |
| 06 | Migración 1.1.0: proyección de origen | Columnas de origen, descarte (`dismissed_at/by`), unicidad de la terna y `event_link_ops`; manifest a `1.1.0` | Dos proyecciones de la misma terna no caben; el descarte no libera la terna y la vista `events_my_events` lo excluye; `down` limpio; la traza sobrevive al borrado del evento; el Core acepta la actualización (no «is not newer»); `1.1.0` no toca las columnas ni los checks de las formas de tiempo |
| 07 | Adaptador del puerto y consumidor falso | `create`/`update`/`get`/`remove` transaccionales, `create`/`remove` idempotentes, `update` solo de fecha, `get`, fecha sin hora → `all_day = true` + `starts_on` con ancla derivada y `get` la devuelve como fecha sin hora, desinstalación del origen sin borrar, descarte que no revive (el origen apunta la baja pendiente; `create` resiembra salvo descartado; `remove` borra la proyección entera, descarte incluido) y registro del host; `available()` lo pone Core | Los seis casos de la spec §8.6 en verde, con `packages/fixture` como consumidor; un miembro con acceso al módulo que no es creador ni participante actualiza y borra; la fecha de un evento enlazado no se edita desde eventos; el título y los recordatorios sí, y el origen no los pisa; un evento descartado no lo reviven `create`/`update`, `get` es `null`, y `remove` libera la terna para que un `create` posterior lo regenere |

### Lote 2 — Superficies

| # | Tarea | Entregable | Aceptación |
|---|---|---|---|
| 08 | API `/api/v1/events` + OpenAPI | Endpoints, scopes, zod, idempotencia, envelope, filtro de lectura por audiencia, escritura para cualquier audiencia, `allDay`/`startsOn`/`endsOn`/`startsAt`/`endsAt` con la validación de las tres formas, `POST /{id}/leave` (`409 owner_cannot_leave`, `404` si no es participante), `last_edited_by/at` en el recurso y `participant-candidates` (concesiones en TS) | `pnpm check:openapi` en verde; crear dos veces con la misma clave no duplica; un `source` no se crea por API; los candidatos solo incluyen personas con acceso y no usan endpoints de administración; cualquier audiencia puede editar, borrar/descartar y salir; el creador no puede salir; un día sin hora es `allDay: true` + `startsOn`, `startsAt` con `allDay: true` se rechaza, `endsAt <= startsAt` se rechaza, `PATCH` de un `source` rechaza cualquier campo de fecha |
| 09 | Panel: calendario, próximos, detalle y ajustes | Mes, lista, alta/edición con las tres formas de tiempo (todo el día con fin opcional, hora concreta o rango con hora), participantes (selector solo con acceso, endpoint 08 probado aquí), editor de recordatorios, enlace de solo lectura al origen, borrado de proyección por quien la ve (el puerto, cualquier miembro con acceso) | Cada ruta abre con sesión; cualquier audiencia edita, borra y sale; el creador no puede salir (acción deshabilitada con el error de dominio); la última edición se muestra; un evento enlazado enseña la fecha bloqueada y deja editar título y recordatorios; el selector solo ofrece personas con acceso y se prueba aquí; los ajustes se guardan; el calendario ocupa todos los días de un rango de todo el día y pinta de inicio a fin un rango con hora; próximos muestra hora o «todo el día»; la UI valida igual que la API y el MCP |
| 10 | Widgets de panel y app | `upcoming` en panel y `next` en app, con `data_fn` por usuario | El widget cuenta los eventos del llamante en su ventana (7 días) usando el inicio (`starts_at`, ancla derivada en todo el día) y no promete equivalencia exacta con el mes del calendario porque la ventana es otra; no rompe el dashboard si la función falla |
| 11 | App Android | Pantalla, calendario, detalle, alta/edición con las tres formas de tiempo, recordatorios, widget y push | APK con `versionName`/`versionCode` y `Changelog.kt`; el push abre el evento correcto; cualquier audiencia edita, borra y sale; el creador no puede salir; última edición visible; mismas validaciones de las tres formas; rangos y «todo el día» en calendario y próximos; `source` con fecha bloqueada, título y recordatorios editables; el selector de participantes usa el endpoint 08 |
| 12 | PWA (`/app`) | Calendario, lista, alta/edición con las tres formas de tiempo y recordatorios | Mismo flujo que la app sin widgets ni FCM; cualquier audiencia edita, borra y sale; el creador no puede salir; última edición visible; mismas validaciones de las tres formas; rangos y «todo el día» en calendario y lista; el aviso aparece en la lista de la PWA; `source` con fecha bloqueada, título y recordatorios editables; el selector usa el endpoint 08 |

### Lote 3 — Cierre

| # | Tarea | Entregable | Aceptación |
|---|---|---|---|
| 13 | MCP: `events_list_upcoming`, `events_create`, `events_update`, `events_delete` | Una tool `read` y tres `write`, `docs/mcp.md` con cuatro secciones y snapshot con cuatro tools; `events_create`/`events_update` con `allDay`, `startsOn`, `endsOn`, `startsAt`, `endsAt` y la misma validación que API e interfaz | `events:read`/`events:read_write`, `audience: user`; `events_delete` `exposure: optional`; `events_update` rechaza cualquier campo de fecha de un `source`; nunca se acepta `startsAt` con `allDay: true`; el cambio de forma se valida igual que en la API; el snapshot pasa |
| 14 | Branding, landing, documentación, demo y auditoría | Nombre público, color e icono; alias opcional; catálogo de `docs/ai/landing.md`, docs del paquete, demo, auditoría, `verify-local.sh` | Branding decidido y aplicado; la landing solo afirma lo entregado; auditoría sin hallazgos altos abiertos; `verify-local.sh` ejecutado |

## Reglas del sprint

- **Módulo independiente.** Cero `requires` a otro módulo y cero lecturas del esquema de otro
  módulo. El puente es un puerto de Core que el módulo de eventos implementa; el módulo de
  documentos no aparece en el 27 ni siquiera como dependencia de test.
- **La forma del puerto está fijada** por el coordinador y es común al sprint 28 (spec §8.2):
  `EventLinkInput` con `{ moduleKey, recordId, title, startsAt, reminders }`, operaciones
  `available`/`create`/`update`/`get`/`remove` sobre `{ moduleKey, recordId, field }`, con
  `get(source): { eventId, startsAt, title, reminders } | null`. `create` y `remove` son
  idempotentes; `update` solo reescribe la fecha; `resolveEventLinkPort` **nunca** devuelve
  `null` (implementación nula si no está disponible; **todas** las operaciones, también `get`,
  lanzan `unavailable`); `get` devuelve `null` solo si el evento no existe. Los errores son
  `EventLinkError` con `unavailable | no_access | invalid_input | source_mismatch`; `no_access` queda
  reservado y no se devuelve en v1. No se añaden campos de entrada ni operaciones. Una caducidad
  viaja como `startsAt` con **fecha ISO sin hora** (`YYYY-MM-DD`): el adaptador la reconoce y guarda
  `all_day = true` + `starts_on` con su ancla derivada; `get` devuelve esa fecha sin hora.
- **Dos dueños, cada uno de su campo.** El módulo de origen es el único que escribe la **fecha**:
  `update` la reescribe y nunca toca el título ni los recordatorios. El módulo de eventos es el único
  que escribe el **título** (fijado al crear) y los **recordatorios**, y el único que notifica. La UI
  de eventos enseña la **fecha** de un evento con origen como solo lectura («gestionado por
  Documentos») y deja editar el título y los recordatorios sin asteriscos.
- **Savepoint y `last_error`.** El adaptador abre un `SAVEPOINT` dentro de la transacción del
  llamante; si falla, el documento se guarda con `last_error` y reconcilia después. No se promete
  «sin ventana».
- **Propiedad compartida del evento.** El evento es de quien lo crea (`created_by`) y se comparte
  añadiendo participantes (con `user_id` o nombre libre). Solo se añaden personas **con acceso al
  módulo**; el selector solo las ofrece y la validación rechaza al resto; la entrega de Core (02b)
  filtra además los accesos revocados. La audiencia son el creador y los participantes con `user_id`;
  la RLS y la API se declaran sobre eso. **La audiencia no es de lectura**: cualquier miembro edita,
  elimina y sale; el creador añade participantes, puede eliminar el evento y **no puede salirse** (la
  API y la UI lo rechazan con el error de dominio `owner_cannot_leave`, no un no-op). Al salir un
  participante se borra su fila, deja de ver el evento, se cancelan sus recordatorios pendientes y no
  recibe notificación. La última edición se registra (persona y fecha) sin historial completo.
- **Borrar una proyección no la resucita.** El borrado de un evento `source` deja un descarte
  (`dismissed_at/by`) que impide recrearlo; `create`/`update` del origen son éxitos idempotentes que
  no lo reviven y `get` devuelve `null`. `remove(source)` borra la proyección entera, descarte
  incluido, y es la única forma de retirar ese descarte: deja la terna libre para que un `create`
  posterior lo regenere desde el módulo de origen.
- **Los recordatorios los dispara el job del módulo.** La función SQL devuelve
  `{ "notices": [...] }` y el despachador las encola en la misma transacción; no hay tablas de
  intenciones ni un cron en TypeScript.
- **Recordatorios idempotentes.** N por evento, cada uno `{ value, unit }`, una notificación por
  recordatorio y destinatario, jamás dos veces, con la zona `tz` del evento, sobre jobs de módulo y el
  camino de notificaciones que ya existe. Cada `notice` lleva `notify: ["push"]` y el job corta el
  lote a 400 avisos contando destinatarios (200 × 3 se parte en ticks). Todos los recordatorios son
  relativos al **inicio** (`starts_at`; en un evento de todo el día, su ancla derivada a las 09:00 de
  `tz`); un rango no genera recordatorios de fin en v1.
- **Tres formas de tiempo, una sola validación.** Un evento es de **todo el día** (`all_day = true`,
  `starts_on` y `ends_on` opcional `>= starts_on`, sin `ends_at`), de **una hora concreta**
  (`all_day = false`, `starts_at`, sin `ends_at`) o un **rango con hora** (`all_day = false`,
  `ends_at > starts_at`). `all_day` y `starts_on` se dan juntos; `yearly` implica `all_day`; nunca se
  acepta `startsAt` con `allDay: true`. Las columnas y los checks viven en la `1.0.0`; la API, el MCP
  y la interfaz aplican la misma validación al crear, al editar y al cambiar de una forma a otra. Un
  evento de todo el día no finge una hora: su `starts_at` es un ancla derivada que se recalcula al
  cambiar la fecha.
- **Sin `birthdate` en el Core.** Los participantes son texto libre con `user_id` opcional, como fijó
  el propietario; no se toca el perfil ni se añade una migración de Core por esto.
- **Nunca notificar dos veces por el mismo hecho.** Si un evento tiene un documento de origen, el
  aviso lo emite el evento; el documento no emite además el suyo. Es regla y caso de prueba.
- **Limpieza del puente.** Desactivar o desinstalar el módulo de origen **no** borra proyecciones: no
  hay hook de Core después del commit y el 27 no lo inventa, ni las marca con un estado especial. Si el
  origen borra un dato con el puente caído, **él** apunta la baja pendiente y la drena cuando
  `available()` vuelve. La UI ofrece borrar la proyección a quien puede verla; la API/puerto, a
  cualquier llamante con acceso al módulo; si el origen se reinstala, `create` idempotente vuelve a
  sembrar el vínculo **salvo que esté descartado**, porque el descarte se respeta hasta que el origen
  haga `remove` (regenerar) o se desinstale el módulo.
- **Tres superficies y nueve idiomas** (`en, es, ca, it, fr, de, pt, gl, eu`) en cada tarea. Olvidar
  un cliente es un defecto, no una decisión.
- **El MCP está decidido por el propietario.** Cuatro tools: `events_list_upcoming` (`read`,
  `events:read`) y `events_create`/`events_update`/`events_delete` (`write`, `events:read_write`);
  todas `audience: user`, `exposure: default` salvo `events_delete` (`optional`). Las `write` pasan
  por los mismos casos de uso que la API y el Core las oculta con `mcp_exposed = read`. `docs/mcp.md`
  y el snapshot tienen cuatro tools.
- **D1 cerrada: `key: "events"`.** Se fija en la primera migración y arrastra esquema, paquete,
  scopes, ajustes y tipo de aviso; no se renombra sin migración. El `name` es provisional
  (`"Events"`) y el nombre público/color/icono los fija la tarea de branding; la instancia puede
  renombrar con `module_registry.public_names`. La API canónica es `/api/v1/events`; el branding
  puede añadir alias, no un marcador.

## Antes de arrancar

1. Aprobación de la [spec](spec.md) por el propietario.
2. **Branding** (tarea 14): nombre público, color e icono (y alias opcional). La `key` ya es
   `events` y la API canónica `/api/v1/events`.

## Cierre (2026-12-21)

- **Branding decidido y aplicado (T14).** Clave técnica `dates`, nombre público Dates (es Fechas)
  en los nueve idiomas, color `fuchsia` e icono P de calendario; API `/api/v1/dates`, panel y PWA
  `/app/dates`, Android y MCP `/mcp/dates`, notificación `dates.reminder`, widgets
  `dates.upcoming` (panel) y `dates.next` (app). La spec histórica habla de `events`; el código
  vigente usa `dates`.
- **Landing y docs.** `docs/ai/landing.md`, `/` y `/self-host` presentan Dates con lo entregado
  (calendario con las tres formas de tiempo, cumpleaños/aniversarios anuales, recordatorios push,
  panel/PWA/Android/widgets y herramientas MCP) sin prometer el puente con Documentos ni capturas;
  la ficha usa el icono P en `fuchsia` y texto, y las capturas reales quedan en el backlog.
  `packages/dates/README.md`, `docs/api.md`, `docs/events.md`, `docs/mcp.md` y `docs/settings.md`
  reflejan el manifest 1.3.0 y las superficies reales.
- **Demo.** Migración 1.3.0 (`sql/004-demo.sql`) con `seed_demo(ids)` y `clear_demo()`,
  registrados en el manifest `demo`: calendario compartido con Ana/Luis/Marta, cuatro eventos
  neutros en inglés (cumpleaños y aniversario anuales, cita con hora y viaje en rango), cuatro
  recordatorios y participantes con y sin `user_id`; idempotente y borra solo sus títulos fijos
  `Demo · …`. Prueba en `packages/db-tests/src/demo/service.test.ts`.
- **Auditoría.** Informe en [`security-audit.md`](security-audit.md): sin hallazgos críticos,
  altos ni medios abiertos; se cerró el recordatorio que podía revivir o notificarse tras
  descartar una proyección `source` (el servicio limpia `reminder_spec` al descartar y los jobs
  `remind`/`reconcile` de 1.3.0 ignoran archivados y descartados), con pruebas nuevas.
- **Verificación local.** `scripts/verify-local.sh` no puede ejecutarse en este worktree porque
  falta `apps/admin/.env.local` (y no hay servidor local arrancado); se documenta el bloqueo y se
  ejecutan las comprobaciones equivalentes que sí corren (ver auditoría).
