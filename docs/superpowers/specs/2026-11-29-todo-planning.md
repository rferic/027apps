# Spec — NotNow: planificación/vencimiento y nombre público multidioma

**Fecha:** 2026-11-29
**Estado:** Borrador para aprobación del propietario
**Paquete:** `packages/todo/`
**Spec base:** [`2026-11-27-todo.md`](2026-11-27-todo.md) (aprobada)
**Flujo:** [`docs/flows/feature.md`](../../flows/feature.md)

> El propietario pide aprobar en este mismo documento **dos features independientes**: la
> **parte A** (planificación y vencimiento de tareas de NotNow) y la **parte B** (nombre público
> multidioma de los módulos, que amplía el nombre único ya implementado en #169). Cada parte
> tiene sus propios criterios de aceptación y puede implementarse y publicarse por separado; van
> juntas aquí por decisión del propietario (2026-11-29).

## 1. Problema y objetivo

Hoy una tarea puntual puede llevar **una fecha máxima opcional** (`due_on`) y nada más: no se
puede decir «esto lo hago el martes» ni «el martes a las 18:00», y la fecha límite no tiene hora.

El propietario pide **separar planificación de vencimiento**, y que cada uno pueda ser un **día**
o un **día y hora**, siempre como añadido a lo que existe: una tarea puede seguir sin nada, o ser
periódica, como hasta ahora.

Este cambio no altera ninguna regla de dominio existente (dueño, peticiones, power): añade dos
fechas opcionales y dos avisos.

## 2. Reglas

### 2.1 Campos

Una tarea puntual (`recurrence = none`) puede llevar, por separado y de forma opcional:

| Campo | Tipo | Significado |
|---|---|---|
| `planned_on` | fecha | día en que se quiere hacer |
| `planned_time` | hora local | hora del día planificado |
| `due_on` | fecha (ya existe) | día límite |
| `due_time` | hora local | hora del día límite |

- La hora **exige** su fecha (`planned_time` sin `planned_on` es `validation_failed`, igual con
  `due_time`/`due_on`).
- Los cuatro son independientes entre sí: solo planificación, solo vencimiento, ambos, o ninguno.
- La hora se interpreta en la **zona del grupo** (`todo_groups.timezone`); el instante real se
  calcula con esa zona, también en los cambios de hora (DST).
- Las tareas **periódicas** no admiten ninguno de los cuatro: conservan su período, como hoy. La
  restricción actual (`recurrence = 'none'` para `due_on`) se extiende a los nuevos campos.
- Completar una tarea no borra sus fechas: quedan como historia.
- Al reabrir, se conservan.

### 2.2 Vencimiento

- Sin `due_time`, la tarea vence al **terminar el día** `due_on` (comportamiento actual).
- Con `due_time`, vence en ese instante local.
- El aviso de vencida (`todo.task_overdue`, ya existe) se dispara en el primer barrido posterior
  al instante de vencimiento, y solo a quien tiene la tarea (o al grupo si está libre), como hoy.

### 2.3 Planificación

- La planificación **no** hace que la tarea esté «en curso» ni la bloquea: es información para
  ordenar y para avisar.
- Cuando llega el instante planificado, se emite `todo.task_planned` una sola vez por tarea y
  planificación (mismo patrón que el aviso de vencida), al asignado o al grupo si está libre.
- Si la tarea se completa antes, el aviso no se emite. Si se cambia la planificación, se rearma.
- Si planificación y vencimiento caen en el mismo instante, se envía **un solo** aviso (el de
  vencimiento).

### 2.4 Orden y filtros

- Orden por defecto de la lista de un grupo: pendientes por **planificación** (las que no tienen,
  al final), y a igualdad por **vencimiento** (las que no tienen, al final); desempate por título.
- Filtro nuevo: **«Planificadas»** (tienen `planned_on`) además de los actuales de estado,
  categoría y «mías».

## 3. Avisos y motor

- El trabajo de módulo `job_hourly` sigue haciendo lo de hoy (vencidas por día, recurrencias,
  temporadas).
- Se añade `job_due`, declarado en el manifest, que se ejecuta **cada 5 minutos** por el workflow
  de jobs de módulos: barre planificaciones y vencimientos cuyo instante ya pasó y aún no
  avisaron, y emite los eventos. Es idempotente (marca `planned_notified_at` / reutiliza
  `overdue_notified_on` ampliado a instante).
- La lectura de un grupo/tarea sigue haciendo el barrido como red de seguridad (lo que ya hace
  `notifyOverdue`), de modo que un fallo del cron no deja avisos perdidos: llegan en la siguiente
  apertura.
- Preferencias: los dos avisos son del módulo `todo`; el interruptor por módulo de la app ya
  existe y no cambia.
- Textos: una frase por aviso, con el título de la tarea y el nombre del grupo; sin importes.

## 4. API

- `POST /api/v1/todo/groups/{id}/tasks` y `PATCH /api/v1/todo/tasks/{id}` aceptan
  `planned_on`, `planned_time` (`HH:MM`), `due_time` (además de `due_on`), todos `null` para
  borrar.
- Las respuestas (`todoTask`) devuelven los cuatro campos.
- Validación en el borde con zod (fecha real, hora `^([01]\d|2[0-3]):[0-5]\d$`, hora sin fecha
  rechazada, campos no vacíos). `validation_failed` con `fieldErrors`.
- El orden por defecto cambia en el listado; el filtro `planned=1` es nuevo.

## 5. Migración y manifest

- Migración `1.7.0` del módulo: `alter table todo_tasks add column planned_on date,
  planned_time time, due_time time`, con sus `check` (hora ⇒ fecha; `recurrence = 'none'`),
  `up`/`down` y digests recomputados.
- `planned_notified_at timestamptz` (o equivalente) para la idempotencia del aviso planificado,
  en la misma migración.
- Manifest: versión `1.7.0`, nuevo evento `todo.task_planned`, nuevo job `job_due`, y
  `docs/events.md`, `docs/api.md`, `README.md` actualizados.
- Panel: la tabla de tareas muestra planificación y vencimiento (día u hora) en columnas
  existentes o nuevas, sin cambiar el borrado.

## 6. App Android

- Formulario de tarea: dos bloques opcionales, «Planificar» y «Vence», cada uno con fecha y un
  interruptor «hora» que revela el selector de hora. Vaciar la fecha borra el campo y su hora.
- Tarjetas y detalle: etiquetas `Plan: 3 dic` / `Plan: 3 dic, 18:00` y `Vence: …`; el color de
  vencida pasa a rojo a partir del instante de vencimiento.
- Filtro «Planificadas» en la pantalla del grupo.
- Orden y formato de fecha/hora con el locale del perfil (los helpers de fecha ya existen).
- Textos nuevos en los 9 idiomas (`Strings.kt`).

## 7. i18n

Textos nuevos en los 9 idiomas: planificar, vencimiento, hora, «Planificadas», los dos avisos y
los errores de validación. El texto inglés es la clave, como el resto del producto.

## 8. Criterios de aceptación

1. Crear una tarea puntual sin fechas sigue funcionando igual que hoy.
2. Se puede crear con solo día planificado, solo día+hora planificada, solo vencimiento (día o
   día+hora), o ambos.
3. Una hora sin su fecha se rechaza con `validation_failed` en API y con un mensaje claro en la app.
4. Una tarea periódica sigue rechazando fechas (API y app).
5. A la hora planificada llega **un** push al asignado (o al grupo si está libre), una sola vez.
6. A la hora de vencimiento llega el push de vencida, una sola vez, y la tarjeta se pinta vencida.
7. Planificación y vencimiento en el mismo instante producen un único aviso.
8. La lista ordena por planificación y luego vencimiento; «Planificadas» filtra.
9. El barrido de lectura recupera avisos perdidos si el cron falla.
10. Panel y app muestran las fechas en la zona del grupo y en el idioma del perfil.

## 9. Fuera de alcance

- «En curso», duración estimada, arrastrar a un calendario o vista de calendario.
- Hora en tareas periódicas («cada lunes a las 18:00»).
- Recordatorios configurables por minutos de antelación.
- Mover automáticamente la planificación al vencer.

## 10. Riesgos

- **Precisión del aviso**: el cron de 5 minutos da hasta 5 minutos de retraso; el barrido de
  lectura puede darlo antes si se abre la app. Se acepta y se documenta.
- **DST**: una hora local puede no existir o repetirse; se usa la convención del runtime
  (`java.time` en la app, `Intl`/Postgres en el servidor) y se prueba con un cambio de hora.
- **Coste**: el workflow de jobs pasa de cada hora a cada 5 minutos; el repo es público y los
  minutos de Actions no se facturan, pero conviene medirlo.

---

# Parte B — Nombre público multidioma de los módulos

## B.1 Problema y objetivo

La entrega actual (#169, en staging, sin promocionar) permite **un** nombre público por módulo,
el mismo para todos los idiomas. El propietario quiere poder fijar un nombre público **por
idioma** y dejar los demás como están: lo que no se rellene sigue mostrando el nombre de fábrica
del módulo.

## B.2 Reglas

- Cada módulo tiene un mapa `locale → nombre público`, editable desde el panel. Los idiomas son
  los nueve soportados (`en`, `es`, `ca`, `it`, `fr`, `de`, `pt`, `gl`, `eu`).
- **Resolver**: para un idioma dado, `public_names[idioma]` si existe; si no, el `name` del
  manifest. Nunca se cae al nombre de otro idioma.
- Un nombre vacío en un idioma lo devuelve a fábrica en ese idioma; no afecta a los demás.
- Se aplica al nombre que pinta el **panel** (navegación, catálogo, migas, fichas) y al que pinta
  la **app** (inicio, lista de módulos, bandeja de avisos). El `key` técnico no cambia.
- El nombre de fábrica (`default_name`) sigue disponible en el panel como placeholder.
- Validación: 1–60 caracteres por idioma, recortado; `null`/vacío borra esa entrada.
- Los avisos push de módulo siguen usando el nombre del payload actual; localizarlos es otra
  tarea (fuera de alcance).

## B.3 Datos y migración

- `module_registry.public_names jsonb not null default '{}'`, con claves de locale y valores
  texto. Se sustituye la columna `public_name` de #169: un valor único existente se copia a
  **todos** los idiomas en la migración (conserva el comportamiento actual) y luego se elimina la
  columna antigua, en la misma migración del Core.
- Un upgrade de módulo no toca `public_names`.

## B.4 API y resolución

- `PATCH /api/v1/modules/{key}` acepta `public_names: { [locale]: string|null }` (solo admin,
  como hoy); los idiomas desconocidos son `validation_failed`.
- `ModuleView` devuelve `public_names`, `default_name` y `name` **ya resuelto** para el idioma de
  la petición:
  - `/api/v1/me/modules` (app): el idioma del **perfil** del llamante (`profiles.locale`), que es
    el que usa la app. Sin cambios en la app.
  - `/api/v1/modules` (panel): el idioma del panel (`?locale=` o el de la sesión); el panel lo
    pasa en su carga.
- El resto de consumidores (widgets de la app) usan el mismo `/me/modules`, así que heredan el
  nombre resuelto sin cambios.
- OpenAPI y schemas regenerados.

## B.5 Panel

- En la ficha del módulo, el campo «Nombre público» pasa a ser una lista por idioma (los nueve),
  cada uno con su input, placeholder = `default_name` del módulo, y un botón por fila o global
  para volver al de fábrica.
- Guardado con el mismo patrón que hoy (PATCH + refresh), validación en el borde y mensaje de
  error reutilizado.

## B.6 Criterios de aceptación

1. Con el mapa vacío, panel y app muestran el nombre de fábrica en todos los idiomas.
2. Fijar un nombre solo para `es` cambia panel y app en español y deja el resto como estaban.
3. Fijar nombres distintos para `es` y `en` se ven según el idioma del panel y del perfil de la
   app, respectivamente.
4. Vaciar el nombre de `es` lo devuelve al de fábrica sin tocar `en`.
5. Una clave de idioma desconocida o un nombre de más de 60 caracteres es `validation_failed`.
6. Un upgrade del módulo conserva el mapa.

## B.7 Fuera de alcance (parte B)

- Traducir los avisos push por idioma.
- Nombre público por usuario (sigue siendo por instalación).
- Traducir la descripción del catálogo de módulos.
