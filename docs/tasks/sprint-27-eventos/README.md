---
id: sprint-27-eventos
titulo: Un módulo de eventos familiares: cumpleaños, aniversarios y recordatorios
area: core + web + app
estado: planificado 2026-12-14 · spec escrita, pendiente de aprobación del propietario
spec: docs/tasks/sprint-27-eventos/spec.md
plan: docs/tasks/sprint-27-eventos/spec.md
---

# Sprint 27 — Eventos familiares

El propietario quiere que la familia no vuelva a olvidar una fecha. Hoy los cumpleaños, los
aniversarios y los vencimientos viven en la cabeza de alguien o en una nota del móvil. Este sprint
diseña un **módulo de eventos familiares**: un calendario compartido, un widget de próximos y
recordatorios que llegan como notificación **X horas o X días antes**. Y, además, el puente que
permitirá a **otro módulo** crear un evento a partir de un dato suyo: documentos lo usará en el
sprint 28, y el 27 lo entrega y lo prueba con un consumidor falso, sin escribir una línea del módulo
de documentos.

**Este sprint es de diseño.** No hay código, ni migraciones aplicadas, ni pantallas: el entregable
es la [spec](spec.md) aprobable y el desglose de tareas. El número 27 se asigna con este directorio
(regla de [`docs/tasks/README.md`](../README.md)); la rama es `sprint/27-eventos`, creada sobre
`sprint/26-finanzas` para no asumir que el 26 está mergeado.

## La decisión del propietario

> "mi idea es que el modulo de documentos te pregunte si queires generar un evento en el modulo de
> eventos y los eventos podrán tener recordatorios X horas o días antes"

De ahí salen las dos piezas que el diseño no puede perder: el **puente entre módulos** (documentos
pregunta, el evento se crea) y los **recordatorios configurables** por evento. Todo lo demás se
subordina a esas dos frases: el módulo es independiente, la fecha tiene un solo dueño y nunca se
notifica dos veces por el mismo hecho.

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
  calendario explícitas para cumpleaños y aniversarios, y la zona solo en el borde de presentación.
- El **módulo de prueba** `packages/fixture` (`027apps.devOnly: true`), que ya ejercita el runtime de
  módulos: el consumidor falso del puente no necesita nada más.

## Lotes y tareas

Cada tarea declara sus tres superficies ([`client-parity.md`](../../conventions/client-parity.md))
y sus cadenas en los nueve idiomas. La aceptación de cada una está en el
[desglose de la spec](spec.md#15-desglose-de-tareas) y se repite aquí como puerta del lote.

### Lote 0 — Core: el puente y la notificación (base de todo lo demás)

| # | Tarea | Entregable | Aceptación |
|---|---|---|---|
| 01 | Puerto `EventLinkPort` en Core y resolución por acceso | Interfaz exacta, `available()`, `resolveEventLinkPort`, doble en memoria, hook de ciclo de vida y pruebas | La forma es la de la spec §8.2, sin campos ni operaciones de más; sin módulo, sin activación o sin concesión la resolución es `null`; un módulo falso crea, actualiza y borra sin leer otro esquema |
| 02 | Notificación `<key_snake>.reminder` | Tipo en el catálogo de Core, etiqueta en el panel y en la app, cadenas en los nueve idiomas | La pantalla de silencio lista el tipo, silenciarlo calla el recordatorio y ninguna superficie enseña la clave cruda; `pnpm i18n:check` en verde. **Bloqueada por D1** |

### Lote 1 — Módulo: datos, dominio y puente

| # | Tarea | Entregable | Aceptación |
|---|---|---|---|
| 03 | Manifest, paquete y migración 1.0.0 | Eventos, participantes, `reminder_spec`, recordatorios, ajustes, RLS y locales | Instalar, activar y desinstalar limpio; `up`/`down` con digest; FK a `profiles` con `on delete set null`; las nueve locales existen. **Bloqueada por D1 y D2** |
| 04 | Dominio temporal: ocurrencia anual y offsets | Cálculo de la próxima ocurrencia, 29 de febrero, horas/días con cambio de hora | Tabla de casos en verde: cumpleaños que rueda de año, 29/02 en año no bisiesto, «2 días antes» conserva la hora local en `Europe/Madrid` |
| 05 | Jobs `remind` y `reconcile` | Reclamo idempotente, `notices`, avance anual, reconciliación y poda | Ejecutar el job dos veces deja **un** aviso; un módulo inactivo no ejecuta; si la transacción falla, el recordatorio sigue programado |
| 06 | Migración 1.1.0: proyección de origen | Columnas de origen, unicidad de la terna, estado huérfano y `event_link_ops`; `job_reconcile` reemplazado | Dos proyecciones de la misma terna no caben; `down` limpio; la traza y el huérfano sobreviven al borrado del evento |
| 07 | Adaptador del puerto y consumidor falso | `create`/`update`/`remove` transaccionales, `update` como upsert, limpiador de ciclo de vida y registro del host; `available()` lo pone Core | Los seis casos de la spec §8.6 en verde, con `packages/fixture` como consumidor; la fecha de un evento enlazado no se edita desde eventos |

### Lote 2 — Superficies

| # | Tarea | Entregable | Aceptación |
|---|---|---|---|
| 08 | API `/api/v1/<slug>/events` + OpenAPI | Endpoints, scopes, zod, idempotencia, envelope | `pnpm check:openapi` en verde; crear dos veces con la misma clave no duplica; un `startsAt` de origen se rechaza con código |
| 09 | Panel: calendario, próximos, detalle y ajustes | Mes, lista, alta/edición, participantes, editor de recordatorios, enlace de solo lectura al origen | Cada ruta abre con sesión; un evento enlazado enseña la fecha bloqueada y su enlace; los ajustes se guardan |
| 10 | Widgets de panel y app | `upcoming` en panel y `next` en app, con `data_fn` por usuario | El widget cuenta lo que el calendario enseña y no rompe el dashboard si la función falla |
| 11 | App Android | Pantalla, calendario, detalle, alta/edición, recordatorios, widget y push | APK con `versionName`/`versionCode` y `Changelog.kt`; el push abre el evento correcto |
| 12 | PWA (`/app`) | Calendario, lista, alta/edición y recordatorios | Mismo flujo que la app sin widgets ni FCM; el recordatorio aparece en la lista de avisos de la PWA |

### Lote 3 — Cierre

| # | Tarea | Entregable | Aceptación |
|---|---|---|---|
| 13 | MCP de solo lectura (condicional a D2) | Tools de lectura, `docs/mcp.md` y snapshot del catálogo | Solo si D2 responde; las tools exigen `events:read`; el snapshot pasa. **Bloqueada por D2** |
| 14 | Landing, documentación, demo y auditoría | Catálogo de `docs/ai/landing.md`, docs del paquete, demo, auditoría, `verify-local.sh` | La landing solo afirma lo entregado; auditoría sin hallazgos altos abiertos; `verify-local.sh` ejecutado |

## Reglas del sprint

- **Módulo independiente.** Cero `requires` a otro módulo y cero lecturas del esquema de otro
  módulo. El puente es un puerto de Core que el módulo de eventos implementa; el módulo de
  documentos no aparece en el 27 ni siquiera como dependencia de test.
- **La forma del puerto está fijada** por el coordinador y es común al sprint 28 (spec §8.2):
  `EventLinkInput` con `{ moduleKey, recordId, title, startsAt, reminders }`, operaciones
  `create`/`update`/`remove` sobre `{ moduleKey, recordId, field }` y una sonda `available()`.
  No se añaden campos de entrada ni operaciones.
- **Un solo escritor de la fecha.** El módulo dueño del dato manda; el evento guarda una proyección
  de `startsAt` y la referencia de origen. El dueño empuja crear/actualizar/borrar por el puerto,
  dentro de su transacción. El cron del módulo de eventos repara su estado derivado y **nunca**
  reescribe la fecha del origen: no hay dos escritores.
- **Recordatorios idempotentes.** N por evento, cada uno `{ value, unit }`, una notificación por
  recordatorio y ocurrencia, jamás dos veces, con zona `Europe/Madrid`, sobre jobs de módulo y el
  camino de notificaciones que ya existe.
- **Sin `birthdate` en el Core.** Los participantes son texto libre con `user_id` opcional; no se
  toca el perfil ni se añade una migración de Core por esto (decisión abierta D4, recomendada).
- **Nunca notificar dos veces por el mismo hecho.** Si un evento tiene un documento de origen, el
  aviso lo emite el evento; el documento no emite además el suyo. Es regla y caso de prueba.
- **Tres superficies y nueve idiomas** (`en, es, ca, it, fr, de, pt, gl, eu`) en cada tarea. Olvidar
  un cliente es un defecto, no una decisión.
- **El MCP es D2 (abierta).** El diseño recomienda solo lectura con `events:read`, pero no la
  decide: el bloque `mcp`/`mcp_tools` del manifest no se escribe hasta que el propietario responda.
- **La `key` y el nombre público son D1 (abierta).** Se fijan antes de la primera migración; la
  `key` no se renombra sin migración. Este documento escribe `<key>` y `<slug>` como marcadores, no
  como decisión.

## Antes de arrancar

1. Aprobación de la [spec](spec.md) por el propietario.
2. **D1**: `key`, nombre público y slug de API. Bloquea las tareas 02 y 03 (el tipo de notificación
   se llama `<key_snake>.reminder` y la `key` se fija en la primera migración).
3. **D2**: si el módulo expone MCP y con qué tools. Bloquea la tarea 03 por su bloque `mcp_tools` y
   la tarea 13.
4. Confirmar los valores recomendados de recordatorio por defecto (1 día antes) y que las 09:00
   locales son la constante recomendada para los eventos de todo el día (spec §10, D6).
