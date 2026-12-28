# Spec — Sprint 30: módulo de rutinas (Routines)

**Fecha:** 2026-12-28
**Estado:** Borrador para aprobación del propietario. Todas las decisiones de producto están **cerradas por el propietario (2026-12-28)**; las decisiones menores no fijadas por el propietario las resolvió el orquestador por convención del repositorio y van marcadas como **[decisión técnica del orquestador]** (§18). Nada de este documento está implementado.
**Sprint:** [`sprint-30-routines`](README.md) · **Rama de documentación:** `sprint-30-routines-docs` (base `origin/staging`) · **Rama de implementación prevista:** `sprint/30-routines`
**Base:** [sistema de módulos](../../ai/module-system.md) · [spec de diseño](../../superpowers/specs/2026-10-24-027apps-design.md) ·
[paridad de clientes](../../conventions/client-parity.md) · [DoD](../../conventions/definition-of-done.md) ·
ADR [0004](../../adr/0004-bordes-y-capa-de-aplicacion.md), [0007](../../adr/0007-manejo-de-errores.md),
[0008](../../adr/0008-fechas-y-moneda.md)
**Precedentes:** Dates (`packages/dates`) para el módulo compartido, el catálogo de categorías, los widgets y las notificaciones push · NotNow (`packages/todo`) para jobs idempotentes · [push web del sprint 22](../sprint-22-web-ios-pwa/task-12.md) (`packages/core/src/push/web-push.ts`, `platform = 'web'`) · catálogo de tipos de notificación (`packages/core/src/notifications/catalog.ts`) · constructores de notificación de Android (`apps/android/.../PushText.kt`).
**Mockup aprobado:** <http://192.168.0.22:8765/routines-mockup/> (5 pantallas: lista de hoy, alarma a pantalla completa, notificación, ficha/edición y widget; propuesta de marca A ámbar, icono A1).

---

## 1. Problema

Hay cosas que no son una fecha ni una tarea: son **rutinas**, y ocurren **varias veces al día**. La
medicación de un bebé cada 6–8 horas, la vitamina de la mañana, el puré de mediodía, la lavadora, el
baño y el pijama, el paseo con el perro. Hoy el calendario (Dates) guarda eventos con recordatorios,
pero un recordatorio es un aviso de un hecho puntual; una tarea (NotNow) no es una alarma que suena
a las 09:00 y a las 21:00 todos los días, que se puede marcar hecha o no hecha toma a toma, que se
puede **posponer diez minutos** y que **se comparte**: si Marta marca hecha la toma de las 09:00, la
toma está hecha para toda la casa y queda que la hizo Marta.

La familia necesita un módulo nuevo que:
1. guarde la **rutina** (título, horas del día, días de la semana, inicio, fin opcional, categoría,
   notas) y la pueda **pausar y reanudar**;
2. genere una **toma** por cada hora y día (la *ocurrencia*), con su estado —pendiente, hecha, no
   hecha, vencida— y la marque **para todos** cuando alguien la atiende;
3. suene en el móvil Android como una **alarma** (pantalla completa tipo alarma, o notificación, o
   nada; por rutina y con sobrescritura por persona) y avise en la **PWA** por push web *best-effort*
   cuando está instalada y con permiso;
4. guarde un **historial** de resultados, personas y momentos, con correcciones explícitas y
   auditadas;
5. se comparta con las personas que tienen acceso al módulo y avise al resto con un **push de
   cortesía** configurable;
6. sea su **propio motor**: ni Dates ni NotNow se tocan para esto; Dates se queda solo con eventos.

## 2. Objetivo y alcance

**Objetivo.** Que cualquier miembro de la familia cree una rutina con una o varias horas al día, elija
días de la semana y un fin opcional, la comparta con quien quiera, reciba una alarma fiable en Android
en cada toma y vea en panel, app y PWA las tomas de hoy, quién las marcó y el historial. Un módulo
nuevo (`key: "routines"`, nombre público **Routines**) con motor propio de ocurrencias, API v1, MCP,
panel, PWA, Android y widget de portada.

**Dentro de v1**

- Rutina con título; **una o varias horas al día** (cada toma se marca por separado; al menos una
  hora y al menos un día); días de la semana (por defecto todos, se pueden quitar); fecha de inicio
  (por defecto hoy) y **fecha de fin opcional** (último día incluido; sin fin = para siempre);
  pausar y reanudar (pausada no suena ni genera tomas, conserva el historial); categoría del
  catálogo cerrado (8 categorías con color e icono); notas libres opcionales. **Sin campo «para
  quién».**
- **Motor propio de ocurrencias**: una toma por `(rutina, fecha local, hora local)`, con estado
  `pending | done | skipped | missed`, expandida por el dominio y su job, con idempotencia en base de
  datos y reglas de cambio de hora (DST) y zona.
- **Acciones sobre una toma**: Hecha / No hecha (registra actor y momento) / Posponer 10 min (máximo
  3 veces, **personal**) / Cerrar aviso (deja la toma pendiente). Sin atender, la toma pasa a
  **vencida a los 60 minutos** (configurable en ajustes, por defecto 60).
- **Compartir** con personas que tienen acceso al módulo: la toma es **global** (cualquiera la marca
  para todos y queda el actor); todo participante edita, borra y sale; el creador añade y quita
  participantes y **no puede salir**; los avisos al resto se refrescan o cancelan *best-effort*.
- **Avisos**:
  - **Android**: alarma local con `AlarmManager` exacto (`setExactAndAllowWhileIdle`), pantalla
    completa tipo alarma cuando está permitido, notificación con acciones, sonido del sistema y
    vibración configurables por rutina; sobrescritura por persona del tipo de aviso; recepción de
    `BOOT_COMPLETED`, cambios de hora/zona/fecha, reemplazo de paquete y cambios de permiso;
    degradación explicada con acceso a Ajustes si faltan permisos.
  - **PWA**: push web *best-effort* cuando está instalada y con permiso (`platform = 'web'`), sin
    sonido de alarma ni garantía de puntualidad; la toma también se ve en la lista al abrirla.
  - **Push de cortesía** al resto al marcar Hecha / No hecha («X marcó Hecha/No hecha»),
    configurable por persona y por rutina (por defecto activado). Sin aviso al actor.
- **Historial** sin caducidad mientras exista la rutina: resultado por toma, persona y momento;
  **correcciones explícitas y auditadas** (quién, cuándo, de qué estado a cuál).
- **Widgets de portada** en panel y app/PWA: próxima rutina y pendientes de hoy. **Sin widget nativo
  de pantalla de inicio Android.**
- **Paleta de iconos compartida**: un registro único (nombre + `path` SVG, `viewBox` 24,
  `currentColor`) para Android, PWA y panel; Rutinas lo estrena con sus iconos de categoría; Fechas,
  Papeles y Finanzas (y cualquier lista de iconos duplicada por módulo) se migran a él (T01).
- **API v1** `/api/v1/routines` con scopes `routines:read`/`routines:read_write`, envelope y códigos
  de error del ADR 0007, idempotencia y paginación por cursor.
- **MCP** con tools `routines_*` (`read`/`write`, `audience: user`), mismas reglas y mismos casos de
  uso que la API.
- **Privacidad**: en pantalla bloqueada, texto genérico sin título, categoría ni notas si el ajuste
  de privacidad de la app está activo; el push nunca lleva notas. 9 idiomas, claro/oscuro, dock
  estándar, selectores con búsqueda, mockup aprobado.
- **MCP, OpenAPI, demo, landing y docs** del módulo; auditoría de seguridad/QA por un agente distinto
  del autor.

**Fuera de v1**

- **Proyectar rutinas en Dates** ni en NotNow: Dates se queda solo con eventos y el motor de avisos de
  rutinas es propio (D3). No hay puerto ni `requires` con Dates.
- **Widget nativo de pantalla de inicio Android** (AppWidget): los widgets de portada son los del
  dashboard del panel y de la app/PWA.
- **Alarma nativa en iOS/PWA**: en la PWA el aviso es push web *best-effort*; no hay sonido de
  alarma, ni pantalla completa, ni garantía de puntualidad; iOS no tiene alarma de reloj para
  terceros.
- **Sonidos o tonos propios** por rutina: se usa el sonido del sistema (configurable sí/no) y la
  vibración (configurable sí/no).
- **Campo «para quién»** (aparece en el mockup aprobado y queda **derogado** por D4: las personas son
  los participantes, no un campo de la rutina).
- **Recurrencia más allá de la semana**: no hay «cada N días», mensual, ni por intervalo; solo días
  de la semana y rango de fechas.
- **Push de alarma por FCM en Android**: la alarma de Android es local; el `routines.take` que se
  envía para la PWA lo ignora Android (§8.1, DT10).
- **Notas o adjuntos multimedia** en la rutina; **fotos** de la toma.
- **Estadísticas/racha** agregadas (solo historial y recuento del día).
- **Exportar/printar** el historial (el historial se consulta en la UI y por API/MCP).
- **Plantillas** de rutinas predefinidas.
- **Silenciar una rutina concreta por un tiempo** (solo pausa y borrado).

## 3. Decisiones del propietario (cerradas, 2026-12-28)

No se reabren sin una decisión nueva escrita.

1. **D1 · Identidad.** Módulo nuevo con **`key: "routines"`**; nombre público **«Routines»** en todas
   las lenguas (no se traduce); color **ámbar** (`amber`); icono **A1 «ciclo» estilo OweNo** (anillo
   macizo, flecha y check, 24 px, `currentColor`); paquete `packages/routines`; esquema
   `module_routines`; panel `/panel/routines`; API `/api/v1/routines`; scopes `routines:read` y
   `routines:read_write`; MCP con tools `routines_*`.
2. **D2 · Superficies.** Android, PWA, panel, API y MCP. La **alarma nativa es solo Android**; en la
   PWA hay aviso por **push web best-effort** cuando está instalada con permiso, sin sonido de alarma
   ni garantía de puntualidad.
3. **D3 · Motor propio.** Rutinas tiene su propio motor de ocurrencias y alarmas; **Dates se queda
   solo con eventos**; las rutinas no se proyectan en Dates.
4. **D4 · La rutina.** Título; **varias horas/tomas al día** (cada toma se marca hecha/no hecha por
   separado; al menos una hora y un día); días de la semana (por defecto todos, se pueden quitar);
   fecha de inicio (por defecto hoy) y **fecha de fin opcional** (último día incluido; sin fin = para
   siempre); pausar/reanudar (mientras está pausada no suena ni genera tomas, conserva el
   historial); categoría de **catálogo cerrado** —medicación/salud, bebé/cuidados, higiene, hogar,
   comida, ejercicio, mascotas, otros— con color e icono; notas libres opcionales. **No hay campo
   «para quién».**
5. **D5 · Aviso/alarma Android.** Configurable **por rutina y por persona**: cada participante puede
   sobrescribir para sí el tipo de aviso —**pantalla completa tipo alarma / solo notificación /
   nada**—; **sonido del sistema** y **vibración** configurables. Si faltan permisos (pantalla
   completa, alarmas exactas, notificaciones), **degradar y explicar con acceso a Ajustes**.
6. **D6 · Acciones sobre una toma.** **Hecha** / **No hecha** (registra actor y hora) / **Posponer
   10 min** (máx. 3 veces, personal) / **Cerrar aviso** (la deja pendiente); si no se atiende, pasa a
   **vencida a los 60 min**. Estados: **pendiente**, **hecha**, **no hecha** (`skipped`), **vencida**
   (`missed`).
7. **D7 · Compartir.** Con personas que tienen acceso al módulo: en una rutina compartida la
   **toma es GLOBAL** —cualquiera la marca hecha/no hecha para todos y queda quién lo hizo—; los
   avisos al resto se cancelan/refrescan *best-effort*. **Permisos como Fechas**: todos los
   participantes pueden editar y borrar (y salir; el creador no puede salir). Compartir: añadir/quitar
   participantes por selector de usuarios del módulo. **Push de cortesía** al resto al marcar
   hecha/no hecha («X marcó Hecha/No hecha»), **configurable por persona y rutina** (por defecto
   activado).
8. **D8 · Historial.** Sin caducidad mientras exista la rutina; guarda resultado, persona y momento;
   **correcciones explícitas y auditadas**.
9. **D9 · Widgets de portada** en app y panel: próxima rutina y pendientes de hoy (sin widget nativo
   Android).
10. **D10 · Paleta de iconos compartida.** Un registro único (nombre + `path` SVG, `viewBox` 24,
    `currentColor`) para Android/PWA/panel; Rutinas lo estrena con sus iconos de categoría; se migran
    Fechas, Papeles y Finanzas (y cualquier otra lista de iconos duplicada por módulo).
11. **D11 · Transversales.** Privacidad en pantalla bloqueada (texto genérico sin título/notas si
    privacidad activa); 9 idiomas; claro/oscuro; dock estándar; selectores con búsqueda; mockup móvil
    aprobado (`http://192.168.0.22:8765/routines-mockup/`); TDD; auditoría de seguridad/QA por un
    agente distinto; MCP/OpenAPI/demo/landing.

### 3.1 Decisiones técnicas del orquestador (2026-12-28)

Detalles menores no fijados por el propietario, resueltos por convención del repositorio. No
contradicen D1–D11 y se pueden cambiar con una decisión escrita.

- **DT1 · El mockup manda en la forma, no en lo derogado.** Las pantallas, estados, chips de
  categoría, horas, widget y el icono A1 salen del mockup aprobado. Su campo «Para: Bebé» y sus
  etiquetas de rol («Propietaria · puede editarla», «Pareja · puede marcar tomas») quedan derogados
  por D4 (no hay «para quién») y D7 (todos los participantes editan, marcan, borran y salen).
- **DT2 · Tipo de aviso por defecto de una rutina: `full_screen`.** Es una alarma por naturaleza;
  `notification` y `none` se eligen en la rutina. Cada persona lo sobrescribe con
  `inherit | full_screen | notification | none` (por defecto `inherit`).
- **DT3 · El creador gestiona los participantes** (añadir y quitar), como en Fechas; cualquier
  participante edita la rutina, la borra y sale. El creador no puede salir ni ser quitado.
- **DT4 · Sonido y vibración son de la rutina**, no de cada persona: el valor de la rutina aplica a
  todos. La sobrescritura personal cubre el tipo de aviso (DT2) y el push de cortesía (D7).
- **DT5 · Zona y hora local.** La rutina guarda la zona de la instancia en el momento de crear
  (`tz`) y sus horas son horas locales (`HH:MM`, sin zona). El instante de cada toma se deriva de
  `(fecha local, hora local, tz)` con las reglas de DST de §5.6. Cambiar la zona de la instancia
  después no mueve las rutinas creadas.
- **DT6 · Límites.** Mínimo una hora y un día; máximo **12 horas por rutina** (ajuste 1..24) y un
  máximo de 24 (validación). El domingo es `7` y el lunes `1` (ISO-8601).
- **DT7 · Borrar es borrar.** `DELETE` de una rutina la borra físicamente con todo lo suyo (horas,
  participantes, ocurrencias e historial, `on delete cascade`): el historial se conserva mientras la
  rutina existe y desaparece con ella. No hay archivo ni retención posterior.
- **DT8 · Las lecturas no escriben.** `GET` proyecta las tomas esperadas del día; la fila de
  ocurrencia nace al resolver o en el job `tick`, que es el **único** que marca `missed` (§6.1).
- **DT9 · Resolver una vencida es una corrección**, salvo prueba de que la marca se hizo a tiempo:
  `resolve` admite `marked_at` (marca hecha en el dispositivo sin red) dentro de la ventana de 60
  min tras la hora de la toma; fuera de ella, la vía es `correct` (§6.8).
- **DT10 · Dos tipos de notificación**: `routines.take` (la toma, para la PWA; **Android ignora el
  push FCM de este tipo** porque su alarma local es la autoritativa) y `routines.courtesy` (el aviso
  de cortesía, en todas las superficies).
- **DT11 · Canales de notificación fijos en Android** para que sonido y vibración sean
  configurables por rutina: cuatro combinaciones (sonido+vibración, sonido, vibración, silencioso) y
  un canal de cortesía (§8.1).
- **DT12 · Los números del propietario son los valores por defecto de ajustes**: posponer 10 min,
  máximo 3 veces, vencida a los 60 min, máximo 12 horas por rutina. Un administrador puede cambiarlos
  en los ajustes del módulo; los valores por defecto son la decisión.
- **DT13 · El historial registra transiciones de tomas** (resultado, persona, momento, origen). La
  edición de la rutina (título, horas, días, categoría, notas, participantes) se traza con
  `last_edited_by`/`last_edited_at`, sin historial completo, como en Dates.
- **DT14 · No hay estado `cancelled` de ocurrencia.** Pausar o editar una rutina **borra** las
  ocurrencias `pending` de hoy en adelante; lo resuelto (`done`/`skipped`/`missed`) no se toca.
- **DT15 · La paleta compartida vive en `packages/core/src/icons/`** (§5.9): JSON canónico, módulo
  TS generado para panel/PWA y objeto Kotlin generado para Android, con `pnpm icons:generate` y
  `pnpm icons:check` en CI.
- **DT16 · El ajuste de privacidad es el que ya existe en la app** (el interruptor de privacidad que
  oculta importes en pantalla bloqueada); Rutinas lo extiende a sus notificaciones y a la pantalla de
  alarma (§13).

## 4. Glosario y piezas

| Pieza | Qué es |
|---|---|
| **Rutina** | La definición: título, horas del día, días de la semana, inicio, fin opcional, categoría, notas, tipo de aviso por defecto, sonido y vibración, estado de pausa. Vive en `routines` |
| **Hora** | Una hora local del día de la rutina (`HH:MM`, minutos exactos). Una rutina tiene de 1 a 12. Vive en `routine_times` |
| **Toma** (ocurrencia) | La celda `(rutina, fecha local, hora local)` de un día que la rutina aplica. Es la unidad que suena, se marca y se guarda en el historial. Identidad única en `routine_occurrences` |
| **Estado** | `pending` (pendiente), `done` (hecha), `skipped` (no hecha), `missed` (vencida). Una toma `pending` que llega a su hora + 60 min sin atenderse pasa a `missed` |
| **Hecha** | Resultado de la toma: alguien la marcó hecha. Guarda actor (`resolved_by`) y momento (`resolved_at`) |
| **No hecha** (`skipped`) | Resultado de la toma: alguien la marcó como no hecha. Guarda actor y momento |
| **Vencida** (`missed`) | La toma pasó su ventana de 60 min sin resultado. La marca el job `tick`, no una lectura |
| **Posponer** | Acción **personal** sobre una toma pendiente: reprograma el aviso de esa persona 10 min (máx. 3 veces por toma). No cambia el estado global |
| **Cerrar aviso** | Acción **personal**: aparta la notificación de esa persona; la toma sigue `pending` para todos |
| **Participante** | Persona con acceso al módulo añadida a la rutina (incluido el creador). Todos editan, marcan, borran y salen; el creador no sale |
| **Creador** | Quien crea la rutina (`created_by`); su fila de participante lleva `is_creator = true`. Añade y quita participantes; no puede salir ni ser quitado |
| **Pausa** | Estado de la rutina: no suena, no genera tomas nuevas y no avisa; conserva el historial. Se reanuda cuando se quiera |
| **Fin opcional** | Último día **incluido** de la rutina (`end_date`). Sin `end_date` la rutina es para siempre |
| **Categoría** | Una de las 8 claves cerradas del catálogo (§5.7), con color e icono de la paleta compartida |
| **Aviso** | El comportamiento de alarma de una toma en Android: `full_screen` (pantalla completa tipo alarma), `notification` (solo notificación) o `none` (nada) |
| **Push de cortesía** | Aviso a los demás participantes cuando alguien marca Hecha o No hecha; configurable por persona y rutina |
| **Historial** | Transiciones de las tomas (de estado, actor, momento, origen), sin caducidad mientras la rutina exista |
| **Corrección** | Cambio explícito de un resultado ya cerrado (`done`/`skipped`/`missed` → otro), auditado en el historial con actor y momento |
| **Paleta compartida** | Registro único de iconos (`name` + `path`, `viewBox` 24, `currentColor`) para Android, PWA y panel (§5.9) |

## 5. Modelo de datos

### 5.1 Esquema, nombres y migraciones

- **D1 cerrada: `key: "routines"`.** La clave se fija en la primera migración y arrastra el esquema
  `module_routines`, el paquete `packages/routines`, los ajustes `routines.*`, los scopes
  `routines:read`/`routines:read_write`, el panel `/panel/routines`, la API `/api/v1/routines`, la app
  `/app/routines` y los tipos de aviso `routines.take` y `routines.courtesy`. No se renombra sin
  migración.
- **Nombre público: `Routines` en los nueve idiomas** (no se traduce). `branding.color: "amber"`
  (slot del DS; `--module-amber`) e icono `assets/icon.svg` con la propuesta A1 (anillo macizo,
  flecha y check). `module_registry.public_names` puede renombrarlo en la instancia sin tocar la
  `key`.
- **Dos migraciones semver en el manifest:**
  - **`1.0.0`** — todo el esquema del módulo: `routines`, `routine_times`, `routine_participants`,
    `routine_occurrences`, `routine_person_states`, `routine_history`, checks, índices, RLS,
    funciones de widget (`widget_next`, `widget_pending`, `widget_next_app`, `widget_today_app`) y
    funciones de job (`job_tick`), más las nueve locales.
  - **`1.1.0`** — solo la demo (`seed_demo`/`clear_demo`), en T07; no toca el esquema ni las
    funciones de `1.0.0`.
- Las tablas **no llevan prefijo de módulo** y se resuelven sin cualificar (como OweNo y Dates). El
  DDL no toca `public`: solo admite `public.core_current_user_id()` en políticas y
  `references public.profiles(...) on delete set null` como destino de FK. El módulo no lee
  `module_registry`, `user_modules` ni `settings`.
- `settings[].category` = `routines` (`snake_case(key)`).
- `contract: 1`; los `digest` se rellenan al implementar (`pnpm` del repo / instalador).
- Sin `requires`: el módulo es independiente de Dates y de cualquier otro.

### 5.2 Tablas del módulo (`module_routines`)

**`routines`** — la definición de la rutina.

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk, `gen_random_uuid()` |
| `title` | text | not null, `length(btrim(title)) between 1 and 120` |
| `category` | text | not null, `check in ('medication','baby','hygiene','home','food','exercise','pets','other')` |
| `notes` | text | null, `length(notes) between 1 and 2000` |
| `start_date` | date | not null; primera fecha local en la que la rutina aplica (por defecto el hoy de la zona de la instancia, puesto por el caso de uso) |
| `end_date` | date | null; **último día incluido**; `check (end_date is null or end_date >= start_date)`. Nulo = para siempre |
| `weekdays` | smallint[] | not null default `'{1,2,3,4,5,6,7}'`; días ISO-8601 (1 lunes … 7 domingo); `check (routine_weekdays_valid(weekdays))` — función `immutable` del módulo que exige cardinalidad 1..7, solo valores 1..7 y sin duplicados (un `check` de Postgres no admite subconsultas) |
| `tz` | text | not null, 1..64; zona IANA de la instancia al crear (`localization.timezone`, por defecto `UTC`) |
| `default_alarm_mode` | text | not null default `'full_screen'`, `check in ('full_screen','notification','none')` |
| `sound_enabled` | boolean | not null default `true`; sonido del sistema en la alarma |
| `vibrate_enabled` | boolean | not null default `true`; vibración en la alarma |
| `paused_at` | timestamptz | null; pausada desde. Nulo = activa |
| `created_by` | uuid | null, `references public.profiles(id) on delete set null`; creador |
| `last_edited_by` | uuid | null, `references public.profiles(id) on delete set null`; última edición (persona) |
| `last_edited_at` | timestamptz | null; se fija al crear y en cada edición, cambio de participantes o salida |
| `created_at`, `updated_at` | timestamptz | not null, `now()` |

**`routine_times`** — las horas locales del día (las «tomas» programadas de la rutina).

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk |
| `routine_id` | uuid | not null, `references routines(id) on delete cascade` |
| `time_of_day` | time | not null; minuto exacto (`HH:MM`, segundos 0); `check (extract(second from time_of_day) = 0)`; `check (time_of_day between time '00:00' and time '23:59')` |
| `sort_order` | int | not null default 0 |
| `created_at` | timestamptz | not null, `now()` |

`unique (routine_id, time_of_day)`; índice `(routine_id, sort_order)`. El caso de uso exige al
menos una fila (DT6): no hay check de cardinalidad en base que impida un `delete` suelto, así que la
edición (reemplazo de la lista en una transacción) es la única vía de escritura y se prueba.

**`routine_participants`** — las personas de la rutina (incluido el creador) y sus preferencias.

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk |
| `routine_id` | uuid | not null, `references routines(id) on delete cascade` |
| `user_id` | uuid | null, `references public.profiles(id) on delete set null`; persona con acceso al módulo |
| `is_creator` | boolean | not null default `false`; una sola fila `true` por rutina |
| `alarm_mode` | text | not null default `'inherit'`, `check in ('inherit','full_screen','notification','none')`; sobrescritura personal del tipo de aviso (DT2) |
| `courtesy_push` | boolean | not null default `true`; recibe el push de cortesía de los demás en esta rutina |
| `created_at` | timestamptz | not null, `now()` |

Índices y unicidad:
```sql
create unique index routine_participants_routine_user
  on routine_participants (routine_id, user_id) where user_id is not null;
create unique index routine_participants_creator
  on routine_participants (routine_id) where is_creator;
create index routine_participants_user
  on routine_participants (user_id) where user_id is not null;
```
La fila del creador se siembra al crear con `is_creator = true` y `alarm_mode = 'inherit'`. Al
crear la rutina **solo existe el creador**; los demás se añaden después por el selector. El creador
no se puede quitar (la API responde `409 owner_protected`). Un participante con
`user_id is null` (cuenta borrada, `on delete set null`) no identifica a nadie: ni recibe avisos ni
concede acceso.

**`routine_occurrences`** — una toma concreta y su estado global (compartido).

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk |
| `routine_id` | uuid | not null, `references routines(id) on delete cascade` |
| `occurrence_date` | date | not null; fecha local en `routines.tz` |
| `scheduled_time` | time | not null; hora local (`HH:MM`, segundos 0) |
| `scheduled_at` | timestamptz | not null; instante derivado `(occurrence_date + scheduled_time) at time zone tz` con las reglas DST de §5.6; se fija al crear la fila y no cambia |
| `state` | text | not null default `'pending'`, `check in ('pending','done','skipped','missed')` |
| `resolved_by` | uuid | null, `references public.profiles(id) on delete set null`; quién la marcó (hecha/no hecha/vencida: nulo en `missed`) |
| `resolved_at` | timestamptz | null; cuándo se cerró (`missed`: `scheduled_at + missed_after_minutes`) |
| `take_notified_at` | timestamptz | null; cuándo el job emitió el push `routines.take` para la PWA; `null` = no emitido |
| `created_at`, `updated_at` | timestamptz | not null, `now()` |

```sql
unique (routine_id, occurrence_date, scheduled_time)
-- Una toma pendiente no tiene resultado; una cerrada sí tiene momento.
check ((state = 'pending') = (resolved_at is null))
check (state <> 'missed' or resolved_by is null)
create index routine_occurrences_history
  on routine_occurrences (routine_id, occurrence_date desc, scheduled_time desc);
create index routine_occurrences_due
  on routine_occurrences (scheduled_at) where state = 'pending';
create index routine_occurrences_notify
  on routine_occurrences (scheduled_at)
  where state = 'pending' and take_notified_at is null;
```

La identidad es `(routine_id, occurrence_date, scheduled_time)` (DT8): una hora editada en la rutina
es **otra toma**; la ocurrencia resuelta del pasado no se toca y la `pending` de hoy en adelante se
borra y se reproyecta (§6.6). `scheduled_at` es la hora real de la toma: el aviso de vencida y el
push de la PWA cuelgan de él.

**`routine_person_states`** — lo **personal** de una toma: posponer y cerrar aviso. No cambia el
estado global.

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk |
| `occurrence_id` | uuid | not null, `references routine_occurrences(id) on delete cascade` |
| `user_id` | uuid | null, `references public.profiles(id) on delete set null` |
| `snooze_count` | int | not null default 0, `check (snooze_count between 0 and 10)`; el tope real es `snooze_max` (3 por defecto) del ajuste |
| `snoozed_until` | timestamptz | null; próxima hora de aviso personal tras posponer |
| `dismissed_at` | timestamptz | null; el aviso cerrado por esa persona («Cerrar aviso») |
| `created_at`, `updated_at` | timestamptz | not null, `now()` |

```sql
create unique index routine_person_states_once
  on routine_person_states (occurrence_id, user_id) where user_id is not null;
```

Posponer y cerrar son personales e independientes del estado global: la toma sigue `pending` para
todos aunque una persona haya cerrado su aviso o lo haya pospuesto.

**`routine_history`** — el historial de transiciones de las tomas. **Append-only**; sin poda
mientras la rutina exista (D8, DT7).

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid | pk, time-ordered (`gen_random_uuid()` y `created_at`) |
| `routine_id` | uuid | not null, `references routines(id) on delete cascade` |
| `occurrence_id` | uuid | null, `references routine_occurrences(id) on delete cascade` |
| `occurrence_date` | date | not null; copia de la identidad para poder leer sin join |
| `scheduled_time` | time | not null |
| `from_state` | text | null; `check in ('done','skipped','missed')` o nulo (primera transición desde `pending`) |
| `to_state` | text | not null, `check in ('done','skipped','missed')` |
| `actor_id` | uuid | null, `references public.profiles(id) on delete set null`; nulo en `auto_missed` |
| `source` | text | not null, `check in ('manual','correction','auto_missed','late_sync')` |
| `note` | text | null, `length(note) between 1 and 280`; motivo opcional de una corrección |
| `created_at` | timestamptz | not null, `now()` |

Índice `(routine_id, created_at desc)`. Sin FK a `profiles` con cascade: `actor_id` pasa a `null` si
la cuenta se borra y la traza sobrevive (igual que `event_link_ops`). La primera transición de una
toma (`pending → done|skipped`) se registra con `from_state = null` y `source = 'manual'`; la
vencida automática con `from_state = null` (o `pending` → `missed`) y `source = 'auto_missed'` y
`actor_id = null`; las correcciones con `source = 'correction'`; las marcas offline que llegan
tarde pero a tiempo con `source = 'late_sync'` (DT9).

### 5.3 Invariantes

1. **Una rutina tiene de 1 a 12 horas y de 1 a 7 días.** La edición reemplaza la lista completa de
   horas y días en una transacción; no se puede quedar sin ninguna hora ni sin ningún día
   (`validation_failed`). Máximo `max_times_per_routine` (12 por defecto, DT12).
2. **Una toma por `(rutina, fecha local, hora local)`.** El índice único lo garantiza; resolver dos
   veces la misma toma no crea dos filas ni dos transiciones.
3. **Una sola verdad global por toma.** El estado (`pending`/`done`/`skipped`/`missed`) y su actor
   viven en `routine_occurrences`; `routine_person_states` solo guarda lo personal (posponer, cerrar
   aviso) y no cambia el estado de la toma.
4. **Pausada no genera ni suena.** Una rutina con `paused_at` no materializa tomas, el job no la
   mira, las tomas `pending` de hoy en adelante se borran al pausar y su historial queda intacto.
5. **Vencida a los 60 min la marca el job.** Una toma `pending` con `scheduled_at + missed_after_minutes
   <= now()` pasa a `missed` en el siguiente `tick`, con `resolved_at = scheduled_at +
   missed_after_minutes` y una fila de historial `auto_missed`. Ninguna lectura marca vencidas
   (DT8).
6. **El historial es append-only.** Cada transición de estado escribe una fila; no se actualiza ni
   se borra mientras exista la rutina. Corregir es una transición nueva, no un `update` de la
   anterior.
7. **Los participantes son los únicos que ven y tocan la rutina**, y solo se añaden personas con
   **acceso al módulo** (el selector solo las ofrece y el caso de uso lo valida). Todos editan,
   marcan, borran y salen; el creador no sale ni se quita.
8. **Borrar la rutina lo borra todo.** `on delete cascade` en horas, participantes, ocurrencias,
   estados personales e historial (DT7).
9. **Los instantes derivados se calculan una vez.** `scheduled_at` se fija al crear la fila con las
   reglas de DST de §5.6; editar la rutina no lo recalcula (crea identidades nuevas si cambia la hora).
10. **Los avisos son idempotentes.** Una toma emite como mucho un `routines.take` para la PWA
    (`take_notified_at`); un cambio de estado emite como mucho un `routines.courtesy` por destinatario
    (§8.4).

### 5.4 Índices

| Índice | Para |
|---|---|
| `routines (paused_at, end_date) where paused_at is null` | rutinas activas del job `tick` |
| `routines (created_by)` | «las rutinas que creé» |
| `routine_times (routine_id, sort_order)` | horas de la rutina ordenadas |
| `routine_times (routine_id, time_of_day)` único | una hora no se repite en la rutina |
| `routine_participants (routine_id, user_id) where user_id is not null` único | participantes sin duplicados |
| `routine_participants (routine_id) where is_creator` único | un solo creador |
| `routine_participants (user_id) where user_id is not null` | «las rutinas que me comparten» |
| `routine_occurrences (routine_id, occurrence_date, scheduled_time)` único | identidad de la toma |
| `routine_occurrences (routine_id, occurrence_date desc, scheduled_time desc)` | historial y día |
| `routine_occurrences (scheduled_at) where state = 'pending'` | vencidas del job |
| `routine_occurrences (scheduled_at) where state = 'pending' and take_notified_at is null` | push de la toma |
| `routine_person_states (occurrence_id, user_id) where user_id is not null` único | posponer/cerrar por persona |
| `routine_history (routine_id, created_at desc)` | historial de la rutina |

### 5.5 Audiencia y RLS — service-only

**Decisión de esta spec: RLS service-only.** Todas las tablas del módulo tienen RLS habilitada y
**ninguna política** para `authenticated` ni `anon`; solo el pool de servicio (`service_role`, que
salta RLS) lee y escribe. La autorización real vive en la puerta de la API (módulo `active` + acceso
del llamante) y en el servicio del módulo (pertenencia a la rutina: creador o participante con
`user_id`), que filtra **todas** las lecturas y comprueba **todas** las escrituras. La RLS es la
segunda cerradura contra un acceso directo con la clave anónima.

| Tabla | `select` para `authenticated` | Escritura para `authenticated` |
|---|---|---|
| `routines`, `routine_times`, `routine_participants`, `routine_occurrences`, `routine_person_states`, `routine_history` | sin política: 0 filas | sin política: rechazado |

- La suite de aislamiento prueba que `authenticated` no lee ni escribe **ninguna** tabla del módulo,
  y que por la API un usuario sin acceso al módulo recibe `403`, un usuario con acceso pero ajeno a
  la rutina recibe `404`, y un participante solo ve sus rutinas (creadas por él o compartidas con
  él).
- **Diferencia consciente con Dates**, que usa vistas de audiencia para `authenticated`: en Rutinas
  la RLS es service-only (requisito de esta spec) porque todo el acceso pasa por la API, el panel,
  la PWA y el MCP; no hay lectura directa de nadie más. Se documenta como propiedad del módulo y no
  se repite como defecto.
- El panel lee con el llamante (servicio), no con permisos de administración: un `admin` no ve las
  rutinas de otros.
- El job `tick` corre como `service_role` sin usuario y filtra por las propias filas del módulo; no
  lee `public` (no puede).

### 5.6 Fechas, horas y zona horaria (ADR 0008)

- **`start_date` y `end_date` son fechas de calendario** (`date`) en la zona `tz` de la rutina; un
  día `D` aplica si `start_date <= D` y (`end_date is null` or `D <= end_date`). `end_date` es el
  **último día incluido** (sin hora de fin: el día entero cuenta).
- **`weekdays`** son días ISO-8601 (1 = lunes … 7 = domingo) sobre la fecha local `D`.
- **Las horas son horas locales** (`time`, minutos exactos) en `tz`. La rutina no repite zona por
  hora: una sola `tz` por rutina, la de la instancia en el momento de crear (DT5).
- **`scheduled_at`** es el instante UTC de `(D, hora)` en `tz`:
  - **Hora local normal**: `(D + hora) at time zone tz`.
  - **Hora local inexistente** (salto de primavera del DST: p. ej. `02:30` en una zona que pasa de
    02:00 a 03:00): la toma se sitúa en el **primer instante válido posterior al salto** (03:00
    local) — no se pierde ni se desplaza al día siguiente. En la UI, la lista enseña la hora
    original y la toma suena a la hora real resuelta; el historial guarda `scheduled_time` original.
  - **Hora local ambigua** (retroceso de otoño: dos instantes con la misma hora local): la toma
    suena **una sola vez**, en el **primero** (el del horario de verano, el anterior), y no se
    duplica la toma. La identidad `(rutina, fecha, hora)` es única.
  - La regla se implementa en **un solo lugar del dominio** (TS, `packages/routines/src/domain/`)
    con una función `scheduledInstant(date, time, tz)` y una tabla de casos; Android usa `java.time`
    con la misma convención (gap: `ZonedDateTime.of` desplaza al primer instante válido; overlap:
    offset anterior) y la tabla de casos compartida en tests. `scheduled_at` se calcula en TS al
    crear la ocurrencia y se guarda: el SQL del job no recalcula zonas.
- **Cambiar la zona de la instancia** después no mueve las rutinas ya creadas ni su `scheduled_at`.
  Una rutina nueva nace con la zona actual.
- **Viajar**: si el móvil cambia de zona, la alarma sigue sonando a la hora local de la rutina en su
  `tz` (p. ej. medicación a las 09:00 de casa); Android recalcula el instante con la `tz` de la
  rutina, no con la del teléfono.
- La presentación (día, «en 5 min», «hace 40 min») la compone el cliente con helpers del ADR 0008
  en su idioma; el servidor manda `scheduled_at` (ISO 8601 con `Z`), `occurrence_date` y
  `scheduled_time`.
- Una rutina cuyo `end_date` ya pasó es **finalizada** (deja de aplicar, sin pausa): se muestra en el
  listado con su marca, permite editar `end_date` o borrarla, y no se materializa.

### 5.7 Catálogo de categorías (cerrado, 8 categorías)

Catálogo cerrado en código (`packages/routines/src/catalogue.ts`) y replicado en el check de
`routines.category`. El color es un token semántico del DS y el icono un nombre de la **paleta
compartida** (§5.9); las etiquetas se traducen en los nueve idiomas en `packages/routines/locales/`.

| Clave | Español | English | Color | Icono (paleta) |
|---|---|---|---|---|
| `medication` | Medicación / salud | Medication & health | `sky` | `pill` |
| `baby` | Bebé / cuidados | Baby & care | `rose` | `baby` |
| `hygiene` | Higiene | Hygiene | `cyan` | `droplet` |
| `home` | Hogar | Home | `indigo` | `home` |
| `food` | Comida | Food | `emerald` | `utensils` |
| `exercise` | Ejercicio | Exercise | `amber` | `dumbbell` |
| `pets` | Mascotas | Pets | `teal` | `paw` |
| `other` | Otros | Other | `slate` | `tag` |

- El catálogo es **cerrado**: no hay categorías personalizadas en v1; añadir una es una migración y
  una entrada en la paleta.
- El icono de categoría se pinta con el color de la categoría (chip de color + icono), como en el
  mockup.
- La API expone el catálogo en `GET /api/v1/routines/categories` (clave, etiqueta localizada, color,
  icono) para que panel, app y PWA no lo dupliquen.

### 5.8 Ajustes del módulo

Categoría `routines`, etiqueta `Routines`, icono `clock`. Todos `is_public: false`, `is_secret:
false`, `mcp_access: "read"`. Los valores por defecto son los números del propietario (DT12);
cambiarlos es ajuste de administración, no una decisión de producto nueva.

| Clave | Tipo | Defecto | Rango | Qué hace |
|---|---|---|---|---|
| `default_alarm_mode` | string (`select`: `full_screen`, `notification`, `none`) | `full_screen` | — | Tipo de aviso Android que propone una rutina nueva (después cada rutina tiene el suyo) |
| `snooze_minutes` | int | `10` | 5..60 | Minutos que suma «Posponer» |
| `snooze_max` | int | `3` | 1..5 | Veces que una persona puede posponer una misma toma |
| `missed_after_minutes` | int | `60` | 30..240 | Minutos desde la hora de la toma tras los que pasa a vencida |
| `max_times_per_routine` | int | `12` | 1..24 | Máximo de horas por rutina |

El SQL de las funciones de job y widget lee los ajustes de
`current_setting('app.module_settings', true)` (como el resto de módulos); si falta el valor, cae al
defecto de la tabla. Los ajustes no se pueden leer desde un módulo por `public.settings`; el
despachador publica la categoría `routines` antes de llamar a `job_tick`.

### 5.9 Paleta de iconos compartida (D10, DT15)

**Problema.** Cada módulo guarda hoy su propia lista de iconos (Fechas, Papeles y Finanzas tienen
sus propios catálogos y componentes de icono; Android tiene sus propios `FinancesIcons.kt` y
similares), con nombres distintos para el mismo glifo. Rutinas necesita 9 iconos nuevos (8
categorías + el ciclo del módulo) y no debe sumar una cuarta lista.

**Propuesta (decisión técnica, DT15).** Un único registro:

- **Fuente de verdad:** `packages/core/src/icons/registry.json`, un array ordenado de
  `{ "name": "<slug>", "path": "<SVG path data>" }`. Todos los iconos son **monocromos**, `viewBox
  24 24`, sin `stroke`, un solo `path` con `fill="currentColor"` (o varios `path` concatenados en un
  solo valor), `safe-zone` 24/48 como los iconos de branding. El nombre es estable, en `kebab-case`.
- **API en Core:** `@027apps/core/icons` exporta `ICONS`, `ICON_NAMES`, el tipo `IconName` y
  `iconPath(name)`. Un test unitario comprueba que cada `path` es geometría SVG válida, único por
  nombre y sin `currentColor` embebido.
- **Panel y PWA:** un componente compartido `Icon` (en `apps/admin/src/components/ui/icon.tsx`)
  pinta `<svg viewBox="0 0 24 24" aria-hidden="true"><path d={iconPath(name)} fill="currentColor" /></svg>`
  con el tamaño y el color que recibe. Los catálogos de módulo (`packages/dates`, `packages/papers`,
  `packages/finances`) referencian `IconName` en vez de sus enums propios; sus componentes
  `...Icons.kt` / mapas locales se borran o se convierten en un alias de una línea al registro.
- **Android:** `pnpm icons:generate` escribe `apps/android/app/src/main/java/com/rferic/zero27apps/ui/icons/AppIcons.kt`
  con un `Map<String, String>` (nombre → `path`) y un `Painter`/`ImageVector` que dibuja el `path`
  con `currentColor`. Los iconos de categoría de Fechas, Papeles y Finanzas se sustituyen por el
  registro; no se añaden listas nuevas.
- **Puertas:** `pnpm icons:generate` regenera los dos artefactos derivados (`registry.generated.ts`
  y `AppIcons.kt`); `pnpm icons:check` (CI) falla si el registro tiene un nombre repetido o un path
  inválido, si un artefacto generado no coincide con el registro o si un módulo define un icono de
  categoría fuera de la paleta. Los iconos de navegación del DS que no son de categoría (los del
  manifest: `calendar`, `check`, `clock`, …) siguen siendo nombres del DS y quedan fuera del
  registro en v1; la migración de T01 cubre las **listas de iconos de módulo** (categorías y
  glifos propios de módulo).
- **Migración (T01):** primero se crea el registro + generador + componente `Icon`; después se
  migran Fechas, Papeles y Finanzas con sus pruebas de que el icono pintado es el mismo (nombre →
  path del registro) y sin iconos duplicados; después Rutinas estrena sus 9 iconos. Un icono
  antiguo que no exista en el registro se añade con su nombre canónico y su `path` extraído del
  componente actual.
- **Icono del módulo (A1):** el «ciclo» de Rutinas (anillo macizo, flecha y check) vive en
  `packages/routines/assets/icon.svg` para el branding (manifest/logotipo) **y** en la paleta como
  `routines-cycle` para el dock y las cabeceras.

## 6. Ocurrencias, estados y acciones

### 6.1 Proyección y materialización

Una rutina **proyecta** sus tomas sobre una fecha local `D` en su zona `tz`:

1. `paused_at is null`;
2. `start_date <= D` y (`end_date is null` o `D <= end_date`);
3. `isoWeekday(D) ∈ weekdays`;
4. una toma por cada fila de `routine_times` (orden `sort_order`), con identidad
   `(routine_id, D, time_of_day)` y `scheduled_at = scheduledInstant(D, time_of_day, tz)`.

**Quién crea la fila de ocurrencia:**

- **Lazy, al resolver** (`resolve`, `snooze`, `dismiss`, `correct`): si la toma es esperada para
  `(D, hora)` y no tiene fila, se crea en la misma transacción con `state = 'pending'` y se actúa
  sobre ella. Si no es esperada (día fuera de rango, día no marcado, hora que no existe en la rutina,
  rutina pausada) y tampoco hay fila, la API responde `404 occurrence_not_found`.
- **El job `tick`** (§8.3), cada 5 minutos: materializa las tomas esperadas del **hoy local de cada
  rutina activa** (`insert … on conflict (routine_id, occurrence_date, scheduled_time) do nothing`),
  pasa a `missed` las `pending` vencidas y emite el push `routines.take` de las que tocan.
- **Las lecturas no escriben** (DT8): `GET /routines/today` (y los widgets) **proyectan** las tomas
  esperadas del día y las cruzan con las filas existentes; una toma esperada sin fila se devuelve con
  `state: "pending"` y `id: null` (se resuelve por identidad `(date, time)`). Así, entre la
  medianoche y el primer tick, el día ya está completo en la interfaz.
- No se materializan días futuros ni pasados. Si el servidor estuvo caído varios días, las tomas de
  esos días que nadie resolvió no se reconstruyen hacia atrás (v1; caso límite en §15). `resolve`
  sin `marked_at` solo se acepta para el **día local actual** de la rutina; una fecha pasada exige
  `marked_at` (gracia de 7 días, §6.8) y una futura (o fuera de rango/día) responde
  `occurrence_not_found`.

### 6.2 Estados y transiciones

| Estado | Español | Qué significa | Qué permite |
|---|---|---|---|
| `pending` | Pendiente | Toma esperando una persona | Resolver (`done`/`skipped`), posponer (personal), cerrar aviso (personal); el job la vence |
| `done` | Hecha | Alguien la marcó hecha | Corregir a `skipped`/`missed` (auditado) |
| `skipped` | No hecha | Alguien la marcó como no hecha | Corregir a `done`/`missed` (auditado) |
| `missed` | Vencida | Pasó la ventana sin resultado | Corregir a `done`/`skipped` (auditado); cerrar aviso no aplica |

Transiciones válidas:

| De | A | Quién | Cómo | Historial |
|---|---|---|---|---|
| `pending` | `done` / `skipped` | Cualquier participante | `resolve` | `from_state = null`, `source = 'manual'` |
| `pending` | `missed` | Job `tick` | `scheduled_at + missed_after <= now()` | `from_state = null`, `source = 'auto_missed'`, `actor_id = null` |
| `done` / `skipped` | el otro, o `missed` | Cualquier participante | `correct` (explícito) | `from_state`, `source = 'correction'`, `actor_id` = corrector, `note` opcional |
| `missed` | `done` / `skipped` | Cualquier participante | `correct`, o `resolve` con `marked_at` dentro de la ventana | `source = 'correction'` o `'late_sync'` |

No hay vuelta a `pending`: corregir es dejar otro resultado; una toma cerrada no se reabre en v1.
Ninguna otra transición existe. Una corrección al mismo estado no cambia nada y no escribe historial
(idempotente, 200).

### 6.3 Acciones sobre una toma

Como la toma es **global** en una rutina compartida (D7), las acciones se dividen en dos grupos:

**Globales** (cambian el estado para todos; cualquier participante; registran actor y momento):

- **Hecha** → `pending → done` con `resolved_by = llamante`, `resolved_at = ahora` (o `marked_at`,
  §6.8). Endpoint `POST /api/v1/routines/{id}/occurrences/resolve` `{ date, time, state: "done" }`.
- **No hecha** → `pending → skipped`, igual. `state: "skipped"`.

**Personales** (solo afectan a quien las hace; la toma sigue `pending` para todos):

- **Posponer 10 min** (máx. 3 veces por persona y toma) → `POST .../snooze`. Incrementa
  `routine_person_states.snooze_count` (tope `snooze_max`, 3 por defecto), fija `snoozed_until =
  now() + snooze_minutes` (10) y devuelve cuántas quedan. Si la toma no está `pending`, `409
  occurrence_closed`. El aviso personal (Android) se reprograma a `snoozed_until`; en la PWA se
  refleja en la lista, sin alarma. El contador es de la **persona y la toma**, no del dispositivo:
  se sincroniza.
- **Cerrar aviso** → `POST .../dismiss`. Fija `dismissed_at` para esa persona y deja la toma
  `pending`; Android cancela la notificación de esa toma y deja de re-alarmar en ese dispositivo. No
  afecta al resto ni crea historial.

**Otras acciones:**

- **Corrección** (`POST .../correct`, §6.7): cambia un resultado ya cerrado, con `note` opcional.
- **Refresco best-effort de los avisos al resto**: al resolver, el servidor emite el `routines.take`
  ya no tiene sentido y el push de cortesía informa del resultado (D7). En Android, la app que
  recibe la marca hecha/no hecha de otra persona (por la respuesta de la API o el push de cortesía)
  cancela las alarmas y notificaciones de esa toma en el dispositivo; si está dormida, lo hará en la
  siguiente sincronización (§8.1). No hay cancelación remota garantizada: es *best-effort*.

**Permisos de cada acción:** cualquier participante con acceso al módulo puede marcar Hecha, No
hecha, corregir, posponer y cerrar aviso en cualquier toma de la rutina. Un usuario sin acceso al
módulo no llega (`403`); uno con acceso pero ajeno a la rutina no la ve (`404`).

### 6.4 Vencimiento (60 min)

- La ventana la fija `missed_after_minutes` (60 por defecto, DT12). Una toma `pending` con
  `scheduled_at + missed_after_minutes <= now()` pasa a `missed` en el siguiente `tick`:
  `state = 'missed'`, `resolved_at = scheduled_at + missed_after_minutes`, `resolved_by = null`, y
  una fila de historial `auto_missed`.
- **No se envía un segundo aviso** al vencer; la toma aparece como vencida en la lista y el aviso
  original de Android (si sigue visible) se actualiza a vencida por el propio dispositivo.
- La comparación es por instante UTC (`scheduled_at`), no por hora local del servidor.
- Leer nunca vence (DT8): si todavía no ha pasado el tick, la API devuelve el estado guardado; la UI
  puede mostrar «pendiente» hasta el siguiente tick (≤ 5 min). El job es la verdad.
- Una toma vencida sigue visible en el día y en el historial; el recuento del día la cuenta como no
  hecha (pendiente de corrección) y no como pendiente.

### 6.5 Pausa y reanudación

- **Pausar** (`POST /api/v1/routines/{id}/pause`, cualquier participante): fija `paused_at = now()`
  y **borra** las ocurrencias `pending` de hoy y de días futuros de esa rutina (DT14). No escribe
  historial por las tomas borradas (no llegaron a existir). Lo ya resuelto (`done`/`skipped`/
  `missed`) se conserva y su historial queda intacto.
- **Mientras está pausada**: no se materializa ninguna toma; `GET /routines/today` no la proyecta;
  `snooze`/`dismiss` sobre tomas borradas responden `404 occurrence_not_found`; el push `routines.take`
  no se emite; Android no programa alarmas y cancela las que tuviera al sincronizar. La rutina sigue
  en el listado con la marca «Pausada» y se puede editar, compartir, borrar o reanudar.
- **Reanudar** (`POST /api/v1/routines/{id}/resume`): `paused_at = null`. Las tomas de hoy con hora
  **posterior** a ahora se proyectan y se materializan en el siguiente `tick`; las horas de hoy ya
  pasadas no se generan (no se nace con tomas vencidas al reanudar). Los días futuros siguen su
  calendario normal.
- Pausar y reanudar se registra en `last_edited_by/at`; no en el historial de tomas (DT13).
- Una rutina finalizada por `end_date` no es lo mismo que pausada: no se materializa igualmente pero
  se marca «Finalizada» y se reanuda editando `end_date`.

### 6.6 Edición de la rutina y reproyección

Al editar cualquier campo estructural (horas, días, inicio, fin, categoría, notas, tipo de aviso,
sonido, vibración) o al cambiar participantes, en la misma transacción:

1. Se actualiza la fila de `routines` y la lista completa de `routine_times` (reemplazo atómico:
   borrar las que sobran, insertar las nuevas, conservar las que siguen). `last_edited_by/at`.
2. Se **borran** las ocurrencias `pending` de hoy en adelante (en la zona de la rutina) que ya no
   coinciden con la definición nueva, y se **crean** las que faltan para el resto del día de hoy si
   su `scheduled_at` es futuro. Las resueltas (`done`/`skipped`/`missed`) de hoy y del pasado **no se
   tocan**, aunque su hora haya desaparecido: son historial.
3. El cambio de participantes no reproyecta tomas (las tomas existentes ya son de todos); sí cambia
   quién recibe avisos y push de cortesía.
4. Si la rutina está pausada, la edición no materializa nada (se aplicará al reanudar).
5. Los cambios de `end_date` hacia atrás pueden dejar tomas `pending` de días posteriores al nuevo fin:
   se borran igual que en el paso 2. Ampliar `end_date` o añadir horas materializa solo lo de hoy;
   los días futuros los crea el `tick` cuando amanecen.

Cambiar una hora de `09:00` a `09:30` **no** modifica la toma de las `09:00` ya resuelta; crea la
identidad nueva `09:30` para hoy si es futura.

### 6.7 Historial y correcciones

- **Historial de la rutina** (`GET /api/v1/routines/{id}/history`, paginado por cursor): filas de
  `routine_history` con `occurrence_date`, `scheduled_time`, `from_state`, `to_state`, `actor`
  (nombre e id), `source`, `note`, `created_at`. Se ve en el detalle de la rutina en panel, app y
  PWA, y opcionalmente por MCP (`routines_history`).
- **Sin caducidad mientras exista la rutina** (D8): no hay job de poda del historial; se borra con
  la rutina (`on delete cascade`).
- **Corrección explícita**: `POST /api/v1/routines/{id}/occurrences/correct` con `{ date, time,
  state: "done" | "skipped" | "missed", note? }` (y `Idempotency-Key`). Requisitos:
  - la ocurrencia existe y está cerrada (`done`/`skipped`/`missed`); si está `pending` → `409
    occurrence_open` (se resuelve con `resolve`);
  - `state` distinto del actual; si es el mismo, 200 idempotente sin historial;
  - la UI pide confirmación explícita («Corregir: estaba marcada como hecha, ¿marcarla como no
    hecha?»), con un motivo opcional (`note`, 1..280);
  - escribe historial con `from_state`, `to_state`, `source = 'correction'`, `actor_id = llamante`,
    `note`, y actualiza `state`, `resolved_by = llamante`, `resolved_at = now()`; si `to_state =
    missed`, `resolved_by = null` y `resolved_at = now()` (corrección manual a vencida);
  - emite push de cortesía al resto si el resultado nuevo es `done`/`skipped` (§8.4).
- **Resolver una vencida**: la vía normal es `correct` (`missed → done|skipped`), que la UI ofrece
  con confirmación («Esta toma está vencida. ¿Marcarla como hecha igualmente?»). La excepción es la
  marca offline a tiempo (§6.8): `resolve` con `marked_at` dentro de la ventana registra `source =
  'late_sync'` y el actor, sin pedir confirmación.

### 6.8 Idempotencia y concurrencia

- **Idempotencia de escritura** (`withIdempotency`, `public.api_idempotency` 0047) en `POST
  /routines`, `PATCH`, `DELETE`, `resolve`, `correct`, `snooze`, `dismiss`, `pause`, `resume`:
  repetir con la misma `Idempotency-Key` devuelve la misma respuesta y no repite efectos.
- **Idempotencia natural de `resolve`/`correct`**: la misma transición pedida dos veces devuelve
  200 con el estado actual y no escribe otra fila de historial. Si el estado actual es **otro**, la
  respuesta es `409 occurrence_closed` con `details: { state, resolved_by, resolved_at }` para que la
  UI enseñe quién y cuándo.
- **Doble marcado concurrente** (dos personas marcan a la vez): la transición se hace con un `update
  … where state = 'pending' returning …`; solo una gana; la otra recibe `409 occurrence_closed` con
  el ganador y su resultado. Nunca hay dos actores ni dos filas de historial para la misma
  transición.
- **Marca offline a tiempo (`marked_at`, DT9)**: `resolve` admite `marked_at` (instante ISO 8601
  del reloj del dispositivo, cuando el usuario tocó la acción sin red). El servidor lo acepta solo
  si:
  - `marked_at` está entre `scheduled_at - 5 min` y `scheduled_at + missed_after_minutes` (ventana
    de la toma) y no más de 5 min en el futuro respecto del reloj del servidor;
  - la ocurrencia está `pending` **o** `missed` (si el `tick` ya la venció mientras el móvil estaba
    sin red);
  - la fecha de la toma no tiene más de **7 días** (gracia para un dispositivo sin sincronizar).
  Con `marked_at`, `resolved_at = marked_at`; si la fila estaba `missed`, la transición se registra
  como `from_state = 'missed'`, `to_state = done|skipped`, `source = 'late_sync'` y actor el
  llamante. Un `marked_at` fuera de la ventana se rechaza con `422 validation_failed` si la toma aún
  está `pending`, o `409 occurrence_closed` si ya está `missed` (la vía es `correct`). Sin
  `marked_at`, `resolve` usa `now()` como `resolved_at`.
- **Posponer concurrente**: `snooze_count` se incrementa con `update … set snooze_count =
  snooze_count + 1 where … and snooze_count < snooze_max returning …`; si no hay fila, se inserta
  con 1; si se alcanzó el tope, `409 snooze_limit_reached`. Un reintento con la misma
  `Idempotency-Key` no suma dos veces.
- **Un solo `tick` a la vez**: el despachador de jobs reclama la fila de `module_job_runs` antes de
  ejecutar; dos llamadas en el mismo minuto no duplican. Además `on conflict do nothing` y el
  `update … where state = 'pending'` protegen de carreras.

## 7. Compartir, permisos y cortesías

- **Participantes**: el creador (fila con `is_creator = true`) y las personas añadidas. Solo se
  añaden usuarios **con acceso al módulo** (`routines` activo y público, o concesión activa); el
  selector `GET /api/v1/routines/participant-candidates` devuelve solo a esos (leído en TS de las
  concesiones, como `dates participant-candidates`), y el caso de uso rechaza a quien no tiene
  acceso (`422 validation_failed`, `field: participants`). La entrega de avisos de Core descarta
  además a quien perdió el acceso.
- **Quién gestiona los participantes**: el **creador** (DT3, como Fechas). `POST
  /api/v1/routines/{id}/participants` `{ user_id }` añade (idempotente si ya está; `409` si no tiene
  acceso → `422`), `DELETE /api/v1/routines/{id}/participants/{userId}` quita (no puede ser el
  creador: `409 owner_protected`; quitar a un no participante es `404`). Cualquier participante
  distinto del creador puede salir con `POST /api/v1/routines/{id}/leave`; el creador recibe `409
  owner_cannot_leave`. Salir borra su fila de participante y sus estados personales, y deja de ver
  la rutina; sus tomas resueltas permanecen en el historial con su nombre (el historial no se
  reescribe). El creador puede borrar la rutina para todos.
- **Permisos de contenido**: todos los participantes editan la rutina (título, horas, días, fechas,
  categoría, notas, aviso por defecto, sonido y vibración), marcan y corrigen tomas, posponen, cierran
  aviso y pueden borrarla para todos. No hay roles intermedios.
- **Preferencias personales** (`PUT /api/v1/routines/{id}/preferences` `{ alarm_mode?, courtesy_push? }`):
  cada persona cambia solo lo suyo (fila de `routine_participants` del llamante). El creador
  también tiene las suyas.
- **Push de cortesía**: al marcar **Hecha** o **No hecha** (también al corregir a uno de esos dos
  estados), el servidor encola un aviso `routines.courtesy` a **cada otro** participante con
  `courtesy_push = true` y con acceso al módulo; **nunca al actor**. Configurable por persona y por
  rutina (`routine_participants.courtesy_push`, por defecto `true`, D7). No se emite por posponer,
  cerrar aviso, vencer ni pausar. El tipo `routines.courtesy` se puede silenciar además en la
  pantalla de notificaciones del Core, como cualquier otro (el interruptor personal de la rutina es
  un segundo filtro más fino).
- **Avisos al resto**: al resolverse una toma, los avisos locales de los demás quedan obsoletos; se
  refrescan o cancelan *best-effort*: el push de cortesía avisa, y Android cancela la alarma de esa
  toma cuando sincroniza o cuando llega el push de cortesía (§8.1). No hay cancelación remota
  garantizada ni se promete.

## 8. Alarmas, notificaciones y jobs

### 8.1 Arquitectura de alarmas Android

**Objetivo:** que una toma suene a su hora aunque la app esté en segundo plano, el teléfono bloqueado
o el proceso muerto, sin red. La alarma es **local**: el servidor no envía FCM de alarma a Android
(DT10).

**Almacén local.** La app guarda un **snapshot local** de las rutinas y sus preferencias
(`routines` + `routine_times` + `routine_participants` propias + `routine_person_states` propias +
tomas del día): almacenamiento privado de la app (DataStore/JSON o Room; lo decide T05), sin
`allowBackup`. Se actualiza en cada apertura, sincronización periódica (`WorkManager`, ≥ 15 min),
respuesta de acción y push de cortesía. El snapshot permite calcular las tomas sin red.

**Cómo se programa.**

- **Reloj y zona**: cada toma se calcula con `java.time` en la `tz` de la rutina
  (`ZonedDateTime.of(occurrence_date, scheduled_time, ZoneId.of(rutina.tz))`), aplicando las mismas
  reglas de DST que §5.6 (gap: primer instante válido; overlap: offset anterior). El resultado es un
  instante UTC (`RTC_WAKEUP`).
- **Una sola alarma "próxima"** por dispositivo (o por persona si hay varias cuentas en el mismo
  dispositivo; la app tiene una sesión): se guarda una cola local de próximas tomas (siguientes
  **48 h**) y se programa `AlarmManager.setExactAndAllowWhileIdle(RTC_WAKEUP, triggerAtMillis,
  pendingIntent)` para la siguiente. Al dispararse, el `BroadcastReceiver` muestra el aviso, marca su
  disparo local y reprograma la siguiente. Cada cambio (crear/editar/pausar/borrar/resolver/posponer/
  sincronizar) recompone la cola y reprograma.
- **Reprogramación obligatoria** (receptores registrados en el manifest): `BOOT_COMPLETED` (y
  `MY_PACKAGE_REPLACED` tras actualizar la app), `ACTION_TIME_CHANGED` (`TIME_SET`),
  `ACTION_TIMEZONE_CHANGED`, `ACTION_DATE_CHANGED` y
  `ACTION_SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED`. Todos recomputan la cola desde el snapshot
  local y reprograman la próxima alarma; si el teléfono estuvo apagado, las tomas cuya hora pasó
  mientras estaba apagado se muestran como vencidas (la UI lo calcula por `scheduled_at`) y se
  sincronizan al arrancar; no se lanza una ráfaga de alarmas pasadas.
- **Snooze**: «Posponer 10 min» escribe `routine_person_states` local (y encola la sincronización),
  cancela la notificación actual y programa una alarma personal a `now() + snooze_minutes` (hasta 3
  veces por toma). Pasado el tope, la acción queda deshabilitada.
- **Cerrar aviso**: cancela la notificación de esa toma y no reprograma aviso para esa persona y
  toma (queda `pending` para todos).
- **Alarma que suena**: el receptor decide por la preferencia efectiva
  (`routine_participants.alarm_mode`, `inherit` → `routines.default_alarm_mode`):
  - `full_screen`: notificación con `setFullScreenIntent` al `RoutineAlarmActivity` (pantalla de
    alarma a pantalla completa, sobre el bloqueo con `setShowWhenLocked`/`setTurnScreenOn`), más
    la notificación con acciones. Solo arranca a pantalla completa con el teléfono bloqueado o la
    pantalla apagada; con la app en uso es una notificación heads-up. Requiere el permiso
    `USE_FULL_SCREEN_INTENT` (ver permisos y degradación).
  - `notification`: notificación heads-up con acciones (sin pantalla completa).
  - `none`: no se programa aviso para esa persona (la toma se ve en la lista, no suena).
- **Canales de notificación fijos** (DT11): `routines_alarm_high` (sonido del sistema + vibración,
  importancia alta), `routines_alarm_sound` (solo sonido), `routines_alarm_vibrate` (solo vibración),
  `routines_alarm_silent` (silencio, importancia alta para permitir heads-up/full-screen) y
  `routines_courtesy` (importancia por defecto, sin sonido de alarma). El canal se elige por
  `sound_enabled`/`vibrate_enabled` de la rutina. Los canales se crean al arrancar la app; su
  configuración de sonido/vibración no se cambia después (Android no deja); si el usuario los
  modifica en Ajustes del sistema, manda el sistema.
- **Acciones de la notificación** (`PendingIntent` a un `BroadcastReceiver` de acciones, sin abrir la
  app): **Hecha**, **No hecha**, **Posponer 10 min** y **Cerrar aviso** (más el descarte por swipe
  como «Cerrar aviso»). Cada acción se aplica primero localmente (estado local optimista + cola
  offline) y después llama a la API; el resultado se reconcilia al volver.
- **Offline**: las acciones (resolve, snooze, dismiss) se encolan con su fecha/hora y un
  `marked_at` local + `Idempotency-Key`; al recuperar red se envían en orden. Si la API responde
  `409 occurrence_closed` (otra persona la resolvió), el estado del servidor gana y la UI lo explica;
  si es una toma vencida con `marked_at` dentro de la ventana, la API acepta la marca (`late_sync`,
  §6.8). `WorkManager` reintenta con backoff.
- **Tomas de otros días**: solo se programan las del snapshot; al sincronizar se añaden las nuevas
  (p. ej. mañana) a la cola de 48 h.
- **Privacidad en pantalla bloqueada**: con el ajuste de privacidad de la app activo (DT16), la
  notificación y la pantalla de alarma muestran un texto genérico —nombre del módulo «Routines», la
  hora y «Una rutina toca»— **sin título, sin categoría y sin notas**; con la privacidad desactivada
  muestran el título de la rutina y su categoría (nunca las notas en la notificación). El icono y la
  hora se mantienen.
- **Sin widget nativo**: Android no declara `AppWidget` para Rutinas (D9). El widget de portada es
  el de la app (dashboard).

**FCM y tipos de push:**

- `routines.take`: lo emite el job para la PWA. **Android lo ignora** (`PushMessagingService` no
  muestra notificación de este tipo): su alarma local es la autoritativa y no debe duplicarse (DT10).
- `routines.courtesy`: lo emite el caso de uso al marcar Hecha/No hecha. Android lo muestra como
  notificación normal del canal `routines_courtesy`, y además, al recibirlo, cancela la alarma y la
  notificación local de esa toma si sigue pendiente en el snapshot (best-effort).

### 8.2 PWA: push web best-effort

- La PWA recibe los mismos `routines.take` por **Web Push** (`platform = 'web'` en `devices`,
  VAPID, `packages/core/src/push/web-push.ts`, handler `push`/`notificationclick` del service worker
  de `/app`), solo si está **instalada** y con **permiso concedido** (iOS 16.4+; en Android el
  cliente es la app nativa). Es *best-effort*: depende de la red, del permiso y del navegador; no
  hay sonido de alarma, ni pantalla completa, ni puntualidad garantizada (D2). La interfaz de la PWA
  lo dice así y no promete una alarma.
- El `notificationclick` abre `/app/routines` en el día de la toma (deep link con `routine` y
  `date`); el cuerpo enseña la hora y el título de la rutina (sin notas), o el texto genérico si el
  ajuste de privacidad del navegador/dispositivo está activo (el mismo interruptor de privacidad de
  la app en la PWA).
- Sin permiso o sin suscripción no se envía: el `push_token` web es un dispositivo más y hereda el
  interruptor maestro, los silencios por tipo y la revocación del Core (sprint 22, tarea 12).
- La PWA muestra además las tomas del día en la lista y resalta la que toca mientras está abierta
  (cálculo local con `scheduled_at`); no promete aviso en segundo plano.
- La PWA **no ofrece posponer desde la notificación** (las acciones de notificación web no son
  fiables en iOS); posponer y cerrar aviso se hacen en la pantalla de la toma/lista. Si la
  notificación se toca, abre la app.

### 8.3 Job `tick`, outbox y Web Push

Un solo job, `tick`, cron `*/5 * * * *` en UTC (`fn: job_tick`, `timeout_seconds: 60`), una
transacción, en este orden (lee `app.module_settings` y `app.instance_timezone` si los necesita):

1. **Materializar hoy.** Para cada rutina con `paused_at is null`, `start_date <= hoy_local <=
   end_date` (o sin fin) y `isoWeekday(hoy_local) ∈ weekdays`, donde `hoy_local = (now() at time
   zone tz)::date`: inserta las ocurrencias de hoy de todas sus horas con `on conflict (routine_id,
   occurrence_date, scheduled_time) do nothing`, con `scheduled_at` calculado según §5.6. (El cálculo
   del instante se hace en SQL con `at time zone tz`, y la resolución DST gap/overlap está en la
   función SQL `routine_scheduled_at(date, time, text)` documentada en la migración — la misma tabla
   de casos que el dominio TS.)
2. **Vencer.** `update routine_occurrences set state='missed', resolved_at = scheduled_at +
   missed_after_minutes, resolved_by = null, updated_at = now() where state = 'pending' and
   scheduled_at + missed_after_minutes <= now();` e inserta una fila `routine_history` por cada una
   (`source = 'auto_missed'`, `from_state = null`, `to_state = 'missed'`).
3. **Push de la toma (PWA).** Para las ocurrencias `pending` con `scheduled_at between now() - 5
   min and now()` (la ventana del tick) y `take_notified_at is null`: marca `take_notified_at = now()`
   y devuelve un `notice` por destinatario —participantes con `user_id`, excluyendo a quien tenga
   `alarm_mode = 'none'`— con `type = 'routines.take'`, `target = 'user'`, `subject_id` = persona,
   `notify: ['push']`, `resource = { routine_id, title, time, date, scheduled_at, category }`
   (**sin notas**). El despachador del Core encola los notices en la misma transacción y publica en
   el tick. El `take_notified_at` lo marca el propio job: una toma no emite dos veces aunque el tick
   falle después (si falla, la transacción revierte y se reintenta). Un destinatario añadido después
   no recibe retroactivamente el aviso de una toma ya notificada.
4. Devuelve `{ "notices": [...] }` (o `[]` si no hay). Sin tabla de intenciones ni cron en TS.

- **Tope de avisos**: el job limita el lote de tomas notificadas a `MAX_NOTICES = 400` contando
  destinatarios (las que no caben quedan `take_notified_at is null` para el siguiente tick), con el
  mismo patrón que Dates (el despachador tiene `MAX_NOTICES = 500`). Un lote normal de la familia es
  muy inferior; el tope evita que una instancia con muchas rutinas reviente el tick.
- **Idempotencia**: ejecutar el job dos veces en el mismo minuto no crea tomas duplicadas
  (`on conflict do nothing`), no vence dos veces (`where state = 'pending'`) y no notifica dos veces
  (`take_notified_at is null`).
- **Un módulo inactivo no ejecuta**: el despachador no llama a `job_tick` si el módulo no está
  `active`, y el job se borra al desinstalar.
- **Cron en UTC**: la zona de cada rutina decide el día; no hay zona fija.
- El `tick` no lee `public`, no envía correo y no escribe fuera de su esquema salvo la devolución de
  `notices` que el despachador encola.

### 8.4 Notificaciones de cortesía

- **Tipo**: `routines.courtesy`, `target: 'user'`, `notify: ['push']`, declarado en `events` del
  manifest y en el catálogo de tipos del Core (`packages/core/src/notifications/catalog.ts`,
  `NotificationKind`), con su etiqueta en las tres pantallas de silencio.
- **Cuándo**: al marcar **Hecha** o **No hecha** por `resolve` (y al corregir a `done`/`skipped` por
  `correct`). Lo emite el caso de uso en la **misma transacción** que el cambio, con
  `enqueueEvent(db, { type: 'routines.courtesy', target: 'user', subject_id: <destinatario>,
  module_key: 'routines', notify: ['push'], resource: { routine_id, title, date, time, state,
  actor_name } })` por cada destinatario; nunca al actor.
- **Destinatarios**: los demás participantes con `user_id` y `courtesy_push = true`; el Core
  descarta a quien no tiene acceso al módulo (`publishPending`). Sin destinatarios no se encola
  nada.
- **Contenido**: `actor_name` (nombre visible de quien marcó) y `state` (`done`/`skipped`),
  `title`, `time`, `date`. El cliente compone «X marcó Hecha» / «X marcó No hecha» (§8.5). **Sin
  notas.** Con privacidad activa en Android, el cuerpo de cortesía se muestra genérico si ocultaría
  el título («Una rutina se ha actualizado»).
- **Límite**: máximo un aviso por persona y acción. No hay reintento propio: el outbox del Core es
  quien reintenta.

### 8.5 Textos de notificación

El servidor no manda frases: manda `resource` (`title`, `time`, `date`, `state`, `actor_name`) y el
cliente traduce y compone, como en Dates. La etiqueta del tipo se lista en las pantallas de silencio
(panel, app, `/app/settings/notifications`). Claves literales en inglés en
`packages/i18n/catalog.en.json` y `packages/i18n/locales/<locale>.json`; cadenas Android en sus
recursos. **Borrador de traducción; se revisa en T07.**

Etiquetas de tipo:

| Locale | `routines.take` — «Routine reminders» | `routines.courtesy` — «Routine updates» |
|---|---|---|
| `en` | Routine reminders | Routine updates |
| `es` | Recordatorios de rutinas | Avisos de rutinas |
| `ca` | Recordatoris de rutines | Avisos de rutines |
| `it` | Promemoria routine | Aggiornamenti routine |
| `fr` | Rappels de routines | Mises à jour de routines |
| `de` | Routinenerinnerungen | Routinen-Updates |
| `pt` | Lembretes de rotinas | Avisos de rotinas |
| `gl` | Lembretes de rutinas | Avisos de rutinas |
| `eu` | Erroutinen oroigarriak | Erroutinen berriak |

Cuerpos:

| Clave (EN) | `es` | `ca` | `it` | `fr` | `de` | `pt` | `gl` | `eu` |
|---|---|---|---|---|---|---|---|---|
| `A routine is due` | Una rutina toca | Una rutina toca | Una routine da fare | Une routine est à faire | Eine Routine ist fällig | Uma rotina está pendente | Unha rutina toca | Erroutina bat duzu orain |
| `{name} marked it as done` | {name} la marcó como hecha | {name} l'ha marcat com a feta | {name} l'ha segnata come fatta | {name} l'a marquée comme faite | {name} hat sie als erledigt markiert | {name} marcou-a como feita | {name} marcouna como feita | {name}(e)k eginda markatu du |
| `{name} marked it as not done` | {name} la marcó como no hecha | {name} l'ha marcat com a no feta | {name} l'ha segnata come non fatta | {name} l'a marquée comme non faite | {name} hat sie als nicht erledigt markiert | {name} marcou-a como não feita | {name} marcouna como non feita | {name}(e)k eginda ez bezala markatu du |
| `Routine` (genérico, privacidad) | Rutina | Rutina | Routine | Routine | Routine | Rotina | Rutina | Erroutina |

- **Título de la notificación**: «Routines» (nombre público, no se traduce) con la hora; el título de
  la rutina es dato del usuario y no se traduce.
- **Cortesía**: título «Routines · {time}», cuerpo «{actor} marcó Hecha/No hecha — {title}»; el
  nombre del actor se resuelve a partir de `actor_name` (dato) y **nunca** se envía un id.
- El aviso de la toma en Android (alarma local) lleva título de rutina (o genérico), hora, categoría
  y acciones Hecha / No hecha / Posponer 10 min.
- `title`, `time` y `date` son datos; no se traducen. No hay claves con puntos.

### 8.6 Permisos y degradación (Android)

| Permiso / capacidad | Cuándo falta | Cómo se detecta | Degradación | Dónde se explica |
|---|---|---|---|---|
| `POST_NOTIFICATIONS` (Android 13+) | Denegado | `checkSelfPermission` | No hay notificación ni alarma visible; la lista de hoy sigue funcionando | Aviso en la pantalla de Rutinas y en Ajustes con botón a los ajustes de notificación de la app (`Settings.ACTION_APP_NOTIFICATION_SETTINGS`) |
| Alarmas exactas (`SCHEDULE_EXACT_ALARM`, Android 12+) | Denegado / revocado | `AlarmManager.canScheduleExactAlarms()` | Se usa `setAndAllowWhileIdle` (inexacto, puede retrasarse) y se avisa de que la alarma puede llegar tarde | Tarjeta en la rutina/ajustes del módulo con acceso a `ACTION_REQUEST_SCHEDULE_EXACT_ALARM` |
| Pantalla completa (`USE_FULL_SCREEN_INTENT`, Android 14+) | Denegado | `NotificationManager.canUseFullScreenIntent()` | La alarma tipo `full_screen` se muestra como notificación heads-up | Tarjeta con acceso a `ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT`; la pantalla de alarma no se promete |
| Batería sin restricciones (fabricantes) | Optimización agresiva | Solo informativo | Se recomienda exceptuar la app; no se bloquea | Nota en Ajustes del módulo |
| Llamadas del sistema en silencio / No molestar | Usuario | — | El sistema decide; no se sobreescribe | Nota en la pantalla de alarma |

- La pantalla de Rutinas muestra una tarjeta de permisos **solo cuando falta algo**, con una frase
  clara de qué se pierde y un botón que abre el ajuste correspondiente; nunca bloquea la lista.
- La detección se repite al volver a la app (`onResume`) y al recibir
  `ACTION_SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED`.
- No se pide `USE_EXACT_ALARM` (reservado a apps de reloj/alarma de calendario) y no se usa
  `setAlarmClock`; la vía es `setExactAndAllowWhileIdle` mientras el sistema lo permita.

## 9. API v1 y MCP

### 9.1 API

Ruta canónica `/api/v1/routines` (`key: "routines"`; el branding ya está decidido y no añade alias).
`moduleKey: "routines"`. **Dos scopes**: `routines:read` y `routines:read_write`. Envelope del ADR
0007; ids en la URL; paginación por cursor en las listas; escrituras con `Idempotency-Key`; rate
limits heredados de la instancia (lectura 120/min, escritura 60/min).

| Método | Ruta | Scope | Qué hace |
|---|---|---|---|
| GET | `/api/v1/routines` | `routines:read` | Lista las rutinas del llamante (creadas o compartidas), con categoría, horas, días, estado (`active`/`paused`/`finished`), próxima toma y recuento de hoy |
| GET | `/api/v1/routines/today?date=` | `routines:read` | Tomas del día (por defecto hoy local del llamante; `date` opcional en su zona) de todas sus rutinas: proyección + estado, actor y hora de resultado, posición (próxima/vencida) |
| GET | `/api/v1/routines/categories` | `routines:read` | Catálogo cerrado con etiqueta localizada, color e icono |
| GET | `/api/v1/routines/participant-candidates` | `routines:read` | Usuarios con acceso al módulo para el selector (leído en TS de las concesiones, no de endpoints de administración) |
| GET | `/api/v1/routines/{id}` | `routines:read` | Detalle: título, horas, días, fechas, categoría, notas, tipo de aviso y sonido/vibración de la rutina, participantes con `is_creator` y mi preferencia, última edición |
| GET | `/api/v1/routines/{id}/history?cursor&limit` | `routines:read` | Historial de transiciones de la rutina, más reciente primero, paginado por cursor |
| POST | `/api/v1/routines` | `routines:read_write` | Alta; el llamante es el creador y primer participante; `Idempotency-Key` |
| PATCH | `/api/v1/routines/{id}` | `routines:read_write` | Edición de cualquier participante; reemplaza horas/días si vienen; reproyecta (§6.6); registra `last_edited_by/at` |
| DELETE | `/api/v1/routines/{id}` | `routines:read_write` | Borra la rutina para todos (física, cascada); cualquier participante |
| POST | `/api/v1/routines/{id}/pause` | `routines:read_write` | Pausa y borra tomas pendientes de hoy en adelante |
| POST | `/api/v1/routines/{id}/resume` | `routines:read_write` | Reanuda; hoy solo genera las horas futuras |
| POST | `/api/v1/routines/{id}/participants` | `routines:read_write` | Añade una persona con acceso al módulo (solo el creador) |
| DELETE | `/api/v1/routines/{id}/participants/{userId}` | `routines:read_write` | Quita a un participante (solo el creador; el creador no se quita) |
| POST | `/api/v1/routines/{id}/leave` | `routines:read_write` | El participante sale; `409 owner_cannot_leave` si es el creador; `404` si no es participante |
| PUT | `/api/v1/routines/{id}/preferences` | `routines:read_write` | Fija mi `alarm_mode` y mi `courtesy_push` en esta rutina |
| POST | `/api/v1/routines/{id}/occurrences/resolve` | `routines:read_write` | Marca Hecha (`done`) o No hecha (`skipped`) para todos; `{ date, time, state, marked_at? }` |
| POST | `/api/v1/routines/{id}/occurrences/correct` | `routines:read_write` | Corrección explícita de una toma cerrada; `{ date, time, state, note? }` |
| POST | `/api/v1/routines/{id}/occurrences/snooze` | `routines:read_write` | Posponer 10 min (personal, máx. 3); `{ date, time }` |
| POST | `/api/v1/routines/{id}/occurrences/dismiss` | `routines:read_write` | Cerrar aviso (personal; deja la toma pendiente); `{ date, time }` |

**Entradas de la rutina** (`POST`/`PATCH`): `title` (1..120), `times` (`["09:00","21:00"]`, 1..12,
únicas, `HH:MM`), `weekdays` (`number[]`, 1..7, únicas, no vacío; por defecto todas), `startDate`
(`YYYY-MM-DD`, por defecto hoy en la zona de la instancia), `endDate` (`YYYY-MM-DD` o `null`; si
viene, `>= startDate`), `category` (catálogo), `notes` (1..2000 o `null`), `defaultAlarmMode`
(`full_screen` | `notification` | `none`), `soundEnabled`, `vibrateEnabled` (booleanos). `tz` no se
envía: la pone el servidor. En `PATCH` todos los campos son opcionales; `times` y `weekdays` se
envían como lista completa (reemplazo), no como delta.

**Recurso de la toma** (`GET /today`): `{ routine_id, title, category, date, time, scheduled_at,
state, occurrence_id (null si no materializada), resolved_by, resolved_at, my: { snooze_count,
snoozed_until, dismissed_at } }`. El detalle de rutina añade `participants`, `my_preference` y
`last_edited_by/at`.

**Errores de dominio** (envelope del ADR 0007, con `code` estable y traducción):

| Código | HTTP | Cuándo |
|---|---|---|
| `validation_failed` | 422 | zod: título, horas (formato, duplicadas, 0 o > máximo, segundos), días vacíos o fuera de 1..7, `endDate < startDate`, categoría fuera del catálogo, notas largas, `state` inválido, `marked_at` fuera de la ventana; participante sin acceso; pasar una lista de participantes que incluye a alguien sin acceso |
| `insufficient_scope` | 403 | Falta `routines:read`/`routines:read_write`, módulo inactivo o sin acceso al módulo (uniforme, como el resto) |
| `not_found` | 404 | Rutina inexistente o de la que el llamante no es participante; participante a quitar que no existe; persona a la que sale no participante |
| `occurrence_not_found` | 404 | `(date, time)` no es una toma esperada ni existe fila para esa identidad |
| `occurrence_open` | 409 | `correct` sobre una toma `pending` |
| `occurrence_closed` | 409 | `resolve`/`snooze`/`dismiss` sobre una toma ya cerrada, o con estado distinto al pedido; `details: { state, resolved_by, resolved_at }` |
| `owner_cannot_leave` | 409 | El creador intenta salir |
| `owner_protected` | 409 | Alguien intenta quitar al creador de participantes |
| `snooze_limit_reached` | 409 | La persona ya pospuso esa toma `snooze_max` veces; `details: { snooze_count, snooze_max }` |
| `forbidden` | 403 | Un participante que no es el creador intenta añadir o quitar participantes |
| `routine_paused` | 409 | Resolver/posponer/cerrar aviso en una rutina pausada (si la ocurrencia no existía, `occurrence_not_found`; si existía, no aplica porque se borraron) |

- **Toda lectura filtra por pertenencia** (creador o participante con `user_id`). El panel y la PWA
  usan el servicio del módulo, no HTTP contra sí mismos.
- **Idempotencia**: `withIdempotency` en todas las escrituras. Crear dos veces con la misma clave no
  duplica. Resolver dos veces la misma transición es 200 idempotente.
- **Paginación por cursor** en historial y listas grandes (como Dates).
- `pnpm check:openapi` es la puerta: toda ruta publicada en `docs/api/openapi.json` y en el DTO de la
  app Android (`apps/android/.../data/RoutineDtos.kt`).
- **OpenAPI**: se generan las rutas y esquemas nuevos; `docs/api/openapi.json` se regenera y se
  commitea en T04.

### 9.2 MCP — tools `routines_*`

Todas `audience: user`; `exposure: default` salvo `routines_history` y `routines_delete`
(`optional`). Una tool = una operación; mismas validaciones y casos de uso que la API (T04).

| Tool | Kind | Scope | Argumentos | Qué hace |
|---|---|---|---|---|
| `routines_list` | read | `routines:read` | `include_paused?` (boolean, por defecto `true`) | Lista las rutinas del llamante (creadas o compartidas) con categoría, horas, días, estado y próxima toma |
| `routines_today` | read | `routines:read` | `date?` (`YYYY-MM-DD`) | Tomas del día con estado, hora, actor y resultado; responde «qué me queda hoy» |
| `routines_history` | read | `routines:read` | `routine_id`, `limit?` (1..100, por defecto 30) | Historial de una rutina del llamante; `exposure: optional` |
| `routines_create` | write | `routines:read_write` | `title`, `times`, `weekdays?`, `start_date?`, `end_date?`, `category`, `notes?`, `default_alarm_mode?`, `sound_enabled?`, `vibrate_enabled?` | Crea una rutina propia; el llamante es el creador |
| `routines_update` | write | `routines:read_write` | `routine_id`, y los campos de `routines_create` opcionales, más `paused?` | Edita la rutina (incluida pausa/reanudación con `paused`), con la misma validación que la API; `times`/`weekdays` son listas completas |
| `routines_mark` | write | `routines:read_write` | `routine_id`, `date`, `time`, `state` (`done`/`skipped`), `marked_at?` | Marca Hecha o No hecha una toma para todos, con las mismas reglas de `resolve` (incluido `late_sync`) |
| `routines_correct` | write | `routines:read_write` | `routine_id`, `date`, `time`, `state`, `note?` | Corrige una toma cerrada (auditado); `exposure: default` |
| `routines_delete` | write | `routines:read_write` | `routine_id` | Borra una rutina y su historial; `exposure: optional` |

- `routines_share` no entra en v1: compartir es una operación de interfaz (selector de usuarios)
  que no aporta al modelo de un agente; si se pide, es aditivo.
- `mcp.description`: «Family routines with several daily times, shared take marking and an alarm on
  Android.»
- `mcp.questions`: «Which routines do I have left today?», «What is my next routine?», «Mark the
  21:00 routine as done.»
- `docs/mcp.md` del paquete documenta **ocho** secciones, una por tool; `pnpm mcp:catalogue` congela
  el snapshot con las ocho tools.
- Las `write` exigen `routines:read_write`; el Core las oculta y bloquea con `mcp_exposed = read`.
  Pasan por los mismos casos de uso, validación y auditoría que la API. No devuelven notas en los
  avisos, no exponen el historial a quien no es participante.

## 10. Manifest (borrador)

La `key` es **`routines`** y el `name` público **`Routines`** (cerrado, D1); el color es `amber` y el
icono A1. La secuencia del manifest: T02 declara lo que existe hasta ese momento (1.0.0, scopes,
settings, i18n, eventos, jobs, widgets); T04 añade `mcp`/`mcp_tools`; T06 añade `admin_pages`,
`admin_screens`, `app_actions`; T07 añade `demo` y sube a `1.1.0`. Un manifest no declara un fichero
o una tool que aún no existe.

```jsonc
{
  "key": "routines",
  "name": "Routines",
  "branding": {
    "description": "Family routines with several daily times, shared marking and alarms.",
    "icon": "assets/icon.svg",
    "color": "amber"
  },
  "version": "1.0.0",
  "contract": 1,
  "is_public": false,
  "app": { "visible": true },
  "migrations": [
    { "version": "1.0.0", "up": "./sql/001-init.sql", "down": "./sql/001-init.down.sql", "digest": "sha256:0000000000000000000000000000000000000000000000000000000000000000", "down_digest": "sha256:0000000000000000000000000000000000000000000000000000000000000000" }
  ],
  "settings": [
    {
      "category": "routines",
      "label": "Routines",
      "icon": "clock",
      "sort_order": 110,
      "settings": [
        { "key": "default_alarm_mode", "type": "string", "control": "select", "options": [
            { "value": "full_screen", "label": "Full screen" },
            { "value": "notification", "label": "Notification only" },
            { "value": "none", "label": "None" }
          ], "default": "full_screen", "label": "Default alarm mode", "help": "Alarm type a new routine proposes.", "is_public": false, "is_secret": false, "mcp_access": "read", "sort_order": 10 },
        { "key": "snooze_minutes", "type": "int", "min": 5, "max": 60, "default": 10, "label": "Snooze minutes", "is_public": false, "is_secret": false, "mcp_access": "read", "sort_order": 20 },
        { "key": "snooze_max", "type": "int", "min": 1, "max": 5, "default": 3, "label": "Maximum snoozes per take", "is_public": false, "is_secret": false, "mcp_access": "read", "sort_order": 30 },
        { "key": "missed_after_minutes", "type": "int", "min": 30, "max": 240, "default": 60, "label": "Minutes before a take is missed", "is_public": false, "is_secret": false, "mcp_access": "read", "sort_order": 40 },
        { "key": "max_times_per_routine", "type": "int", "min": 1, "max": 24, "default": 12, "label": "Maximum times per routine", "is_public": false, "is_secret": false, "mcp_access": "read", "sort_order": 50 }
      ]
    }
  ],
  "i18n": ["en", "es", "ca", "it", "fr", "de", "pt", "gl", "eu"],
  "scopes": ["routines:read", "routines:read_write"],
  "mcp": {
    "description": "Family routines with several daily times, shared take marking and an alarm on Android.",
    "questions": [
      "Which routines do I have left today?",
      "What is my next routine?",
      "Mark the 21:00 routine as done."
    ]
  },
  "mcp_tools": [
    {
      "name": "routines_list",
      "kind": "read",
      "audience": "user",
      "exposure": "default",
      "description": "List the caller's routines (created or shared) with category, times, weekdays and state.",
      "scopes": ["routines:read"],
      "examples": ["Which routines do I take part in?", "What routines do I have in the morning?"]
    },
    {
      "name": "routines_today",
      "kind": "read",
      "audience": "user",
      "exposure": "default",
      "description": "List today's routine takes with their state, time and who resolved them.",
      "scopes": ["routines:read"],
      "examples": ["Which routines do I have left today?", "What did we mark as done today?"]
    },
    {
      "name": "routines_history",
      "kind": "read",
      "audience": "user",
      "exposure": "optional",
      "description": "Read the transition history of one of the caller's routines.",
      "scopes": ["routines:read"],
      "examples": ["Who marked the 9:00 dose yesterday?"]
    },
    {
      "name": "routines_create",
      "kind": "write",
      "audience": "user",
      "exposure": "default",
      "description": "Create a routine owned by the caller with one or more daily times and weekdays.",
      "scopes": ["routines:read_write"],
      "examples": ["Create a routine to give the baby vitamin D at 09:00 every day.", "Add a routine for the laundry on Mondays and Thursdays at 18:00."]
    },
    {
      "name": "routines_update",
      "kind": "write",
      "audience": "user",
      "exposure": "default",
      "description": "Edit a routine's title, times, weekdays, dates, category, notes or alarm settings, or pause and resume it.",
      "scopes": ["routines:read_write"],
      "examples": ["Move the evening dose to 21:30.", "Pause the laundry routine for now."]
    },
    {
      "name": "routines_mark",
      "kind": "write",
      "audience": "user",
      "exposure": "default",
      "description": "Mark a routine take as done or not done for everyone, recording who did it.",
      "scopes": ["routines:read_write"],
      "examples": ["Mark the 21:00 routine as done.", "Mark the 09:00 dose as not done."]
    },
    {
      "name": "routines_correct",
      "kind": "write",
      "audience": "user",
      "exposure": "default",
      "description": "Correct an already resolved take to another result; the correction is audited.",
      "scopes": ["routines:read_write"],
      "examples": ["I marked the 09:00 dose as done by mistake; change it to not done."]
    },
    {
      "name": "routines_delete",
      "kind": "write",
      "audience": "user",
      "exposure": "optional",
      "description": "Delete a routine and its history.",
      "scopes": ["routines:read_write"],
      "examples": ["Delete the laundry routine."]
    }
  ],
  "events": [
    { "type": "routines.take", "target": "user", "notify": ["push"] },
    { "type": "routines.courtesy", "target": "user", "notify": ["push"] }
  ],
  "jobs": [
    { "key": "tick", "schedule": "*/5 * * * *", "fn": "job_tick", "timeout_seconds": 60 }
  ],
  "dashboard_widgets": [
    { "key": "routines.next", "type": "summary", "surface": "panel", "title": "Next routine", "icon": "clock", "order": 25, "data_fn": "widget_next" },
    { "key": "routines.pending", "type": "metric", "surface": "panel", "title": "Pending today", "icon": "check", "order": 26, "data_fn": "widget_pending" },
    { "key": "routines.next_app", "type": "summary", "surface": "app", "title": "Next routine", "icon": "clock", "order": 25, "data_fn": "widget_next_app" },
    { "key": "routines.today_app", "type": "summary", "surface": "app", "title": "Pending today", "icon": "check", "order": 26, "data_fn": "widget_today_app" }
  ],
  "admin_pages": [
    { "route": "today", "label": "Today", "icon": "check", "group": "module", "role": "admin" },
    { "route": "all", "label": "All routines", "icon": "clock", "group": "module", "role": "admin" }
  ],
  "admin_screens": [
    { "key": "today", "title": "Today", "api_route": "/api/v1/routines/today" }
  ],
  "app_actions": [
    { "key": "new_routine", "label": "New routine", "icon": "add", "screen": "new_routine" }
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

- `settings[].category` es `routines`; el test del manifest exige que coincida.
- `jobs`: `tick` cada 5 minutos UTC, timeout 60 s.
- `events`: dos tipos con `notify: ["push"]`.
- `dashboard_widgets`: dos por superficie — «próxima rutina» y «pendientes de hoy» — con
  `surface: panel` y `surface: app`; los textos (`label`, `detail`) son claves en inglés que el
  panel y la app traducen; las funciones `(user_id uuid) returns jsonb` filtran por participante con
  `user_id` y excluyen pausadas (la próxima) y cerradas (las pendientes).
- `docs.mcp` documenta las ocho tools; `docs.events` los dos tipos; `docs.settings` los cinco
  ajustes; `docs.api` los endpoints.
- `demo` (T07) añade `seed_fn`/`clear_fn` y sube el manifest a `1.1.0` con la migración de demo.
- `is_public: false`: módulo privado de fábrica; el panel decide si se hace público.

## 11. i18n

- **Nueve locales** (`en, es, ca, it, fr, de, pt, gl, eu`), `en` siempre.
- Etiquetas del módulo (categorías, estados, títulos de widget, páginas de admin) en
  `packages/routines/locales/<locale>.json`, con el texto inglés como clave; el instalador las copia
  a `public.translations` con `source = 'module:routines'`.
- Textos de interfaz del panel, la app y la PWA (lista de hoy, formulario, historial, ajustes,
  permisos, etiquetas de los tipos de notificación, cuerpos de aviso) al catálogo general
  `packages/i18n/catalog.en.json` (claves = texto inglés literal) y a
  `packages/i18n/locales/<locale>.json`; las cadenas Android a sus recursos. No existen
  `catalog.<locale>.json` ni claves con puntos. `pnpm i18n:scan` y `pnpm i18n:check` son la puerta.
- **«Routines» no se traduce** en ninguna lengua (D1): es marca, no clave de traducción.
- La etiqueta del tipo de notificación (`routines.take`, `routines.courtesy`) se revisa en las tres
  superficies de silencio (panel, app, `/app/settings/notifications`); los textos de §8.5 se revisan
  en T07 (revisión nativa pendiente, como el resto).
- Los mensajes de error nuevos usan `code` estable + mensaje inglés por defecto (ADR 0007) y
  traducción en los nueve.
- Fechas y horas con los helpers del ADR 0008 en el idioma de la petición; el servidor no manda
  frases formateadas. La hora se muestra en el formato del idioma (`09:00` / 9:00 AM) y el día con
  el nombre local.
- **Accesibilidad**: los botones de acción llevan `contentDescription`/`aria-label` traducidos; los
  estados no se transmiten solo por color (pill + texto).

## 12. Superficies (paridad de clientes)

Regla de [`client-parity.md`](../../conventions/client-parity.md): cada tarea declara las tres
superficies. Rutinas cambia **las tres** y añade API y MCP.

### 12.1 Panel (`apps/admin`, `/panel`)

| Pantalla | Qué ofrece |
|---|---|
| **Hoy** (`/panel/routines`, ruta `today`) | Tomas de hoy de sus rutinas: resumen «2 de 11 hechas», barra de progreso, secciones «Ahora», «Más tarde», «Hechas» (y «Vencidas»), tarjetas con hora, título, chip de categoría (color + icono de la paleta), estado y quién la marcó con hora; acciones Hecha / No hecha / posponer / cerrar aviso; alta rápida y botón «Nueva rutina» |
| **Todas** (`/panel/routines/all`, ruta `all`) | Listado de rutinas (activas, pausadas, finalizadas) con días, horas, categoría, participantes y próxima toma; filtro por estado y búsqueda; alta, edición, pausa/reanudación, borrado |
| **Detalle** (`?routine=<id>`) | Ficha y edición: título, horas (varias, añadir/quitar, mínimo una), días de la semana (toggles, por defecto todos), inicio, fin opcional («Déjala vacía para que la rutina no termine nunca»), categoría, notas, tipo de aviso por defecto, sonido y vibración, mi aviso personal y mi push de cortesía, participantes (selector con búsqueda), borrar, guardar; historial de la rutina con correcciones auditadas |
| **Ajustes** (`/panel/routines/settings`) | Ajustes del módulo (§5.8), concesiones, demo y jobs, como todo módulo |
| **Dashboard** | Widgets `routines.next` (próxima rutina) y `routines.pending` (pendientes de hoy) |

- El panel lee con el llamante: un `admin` no ve rutinas de otros. La administración (concesiones,
  ajustes) vive en la ficha del módulo.
- Formularios con el patrón de hojas inferiores/modal del repo, dock estándar de acciones, claro y
  oscuro con tokens semánticos.

### 12.2 App Android (`apps/android`)

| Pantalla | Qué ofrece |
|---|---|
| **Rutinas** (`RoutinesScreen`) | Lista de hoy con segmento `Hoy` / `Rutinas`, resumen y progreso, secciones Ahora / Más tarde / Hechas, tarjetas con hora, chip de categoría, estado, actor y hora del resultado, estilo de vencida; acciones de la toma; FAB «Nueva rutina» desde `app_actions` |
| **Alarma a pantalla completa** (`RoutineAlarmActivity`) | Pantalla completa tipo alarma sobre el bloqueo cuando el teléfono está bloqueado o la pantalla apagada: hora, título (o genérico con privacidad), categoría, notas, acciones Hecha / No hecha / Posponer 10 min, «Al marcarla se registra como hecha por …»; cerrar = volver la deja pendiente |
| **Notificación** | Notificación heads-up con acciones Hecha / Posponer 10 min / No hecha; variante `notification` sin pantalla completa; `none` no notifica |
| **Ficha y edición de rutina** | Título, horas (varias), días de la semana, inicio, fin opcional, categoría, notas, aviso por persona (cada participante ve la suya: Notificación / Pantalla completa / Nada), sonido y vibración de la rutina, participantes (selector con búsqueda), borrar, guardar; hoja inferior como el resto |
| **Historial** | Transiciones de la rutina con resultado, persona y momento; correcciones con confirmación y nota opcional |
| **Widgets de portada** | Dashboard de la app: `routines.next_app` (próxima rutina) y `routines.today_app` (pendientes de hoy). **Sin AppWidget de pantalla de inicio.** |
| **Push** | `routines.courtesy` como notificación normal (canal `routines_courtesy`), que además cancela la alarma local de la toma; `routines.take` se ignora en Android (la alarma es local) |
| **Permisos** | Tarjeta de permisos con enlaces a Ajustes cuando falten notificaciones, alarmas exactas o pantalla completa (§8.6) |
| **Ajustes** | Clave `routines` en el catálogo de módulos; ajustes del módulo en solo lectura si el Core los expone; sin administración |

El cambio llega al APK: sube `versionName`/`versionCode` y añade su entrada en `Changelog.kt`
(español e inglés). El icono de la app para Rutinas es el A1 de la paleta (`routines-cycle`).

### 12.3 PWA (`/app`)

| Pantalla | Qué ofrece |
|---|---|
| `/app/routines` | Lista de hoy y de rutinas, mismas secciones y acciones que la app: marcar Hecha / No hecha, posponer, cerrar aviso; alta y edición; widget de portada de la app; permisos de push web explicados |
| `/app/routines/[id]` | Ficha/edición, participantes (selector), historial y correcciones |
| Avisos | Push web `routines.take` *best-effort* cuando está instalada y con permiso (sin sonido de alarma ni garantía de puntualidad) y `routines.courtesy`; `notificationclick` abre la rutina del día; si no hay push, la toma se ve en la lista |

Sin widgets nativos ni FCM en la PWA (limitación del sprint 22). La administración enlaza al panel;
no se duplica. La PWA **no** promete alarma ni notificación puntual en segundo plano, y la interfaz
no lo insinúa.

## 13. Privacidad, retención y desinstalación

- **Datos**: títulos, horas, días, categorías, notas y participantes son datos personales de la
  familia; los nombres de las personas salen de `profiles`. No hay adjuntos ni fotos. El push
  `routines.take` lleva título, hora y categoría, **nunca notas**; el `routines.courtesy` lleva
  actor, estado, título y hora, **nunca notas**.
- **Privacidad en pantalla bloqueada** (D11, DT16): con el ajuste de privacidad de la app activo, la
  notificación, la pantalla de alarma y el push de cortesía muestran texto genérico (nombre del
  módulo, hora, «Una rutina toca» / «Una rutina se ha actualizado») **sin título, categoría ni
  notas**; el cuerpo del push web usa el texto genérico cuando la preferencia de privacidad de la
  PWA está activa. El título de la rutina es dato del usuario y no se traduce.
- **Acceso**: módulo `active` + acceso en la puerta (público o concesión); servicio comprueba
  pertenencia; RLS service-only (§5.5). El panel lee con el llamante.
- **Auditoría**: `routine_history` guarda transiciones, actor, momento y motivo de corrección; no
  guarda notas de la rutina. `last_edited_by/at` en la rutina.
- **Retención**:

  | Dato | Retención |
  |---|---|
  | Rutina, horas, participantes y preferencias | Mientras exista la rutina; se borran con ella |
  | Ocurrencias e historial de tomas | **Sin caducidad mientras exista la rutina** (D8); se borran con ella (`cascade`) |
  | Estados personales (posponer/cerrar) | Con la ocurrencia (cascade) |
  | Ajustes y traducciones | Los limpia el Core al desinstalar |

  No hay job de poda. No hay retención tras borrar la rutina: el borrado es físico (DT7).
- **Borrado de usuario**: `created_by`, `participants.user_id`, `last_edited_by`, `resolved_by`,
  `routine_history.actor_id` y `routine_person_states.user_id` pasan a `null` con `on delete set
  null` (D16 del Core). Una rutina cuyo creador desaparece sigue existiendo con sus demás
  participantes; la fila del creador queda con `user_id` nulo y `is_creator = true` (no es nadie,
  pero conserva la marca para que nadie más pueda «salir como creador»; un administrador puede
  borrarla). Si no queda ningún participante con `user_id`, la rutina no se materializa, no avisa y
  queda invisible (huérfana) hasta que se borre; se documenta como caso límite.
- **Desinstalación**: `down` de `1.1.0` y `1.0.0`, esquema borrado, jobs, ajustes y traducciones
  limpiados; sin bucket ni objeto externo. Los avisos encolados del outbox caducan/fallan por
  módulo inexistente; no queda ningún reloj en servidor. En Android, la próxima sincronización
  detecta que el módulo ya no está y cancela las alarmas locales; un teléfono sin red podría oír una
  alarma residual hasta sincronizar (caso límite documentado).
- **Acceso revocado**: el Core descarta en la entrega a quien perdió el acceso al módulo; el
  participante que pierde acceso deja de ver la rutina por la API (`403`) y su móvil cancela las
  alarmas al sincronizar.
- **MCP**: ocho tools, tres de lectura (`routines_list`, `routines_today`, `routines_history`) y
  cinco de escritura (`routines_create`, `routines_update`, `routines_mark`, `routines_correct`,
  `routines_delete`); las tools de escritura exigen `routines:read_write`, filtran por pertenencia y no devuelven notas en los avisos. Desconectar la
  concesión corta el acceso en la siguiente petición.

## 14. Pruebas y criterios de aceptación

### 14.1 Pruebas

| Nivel | Qué |
|---|---|
| Dominio (`packages/routines`, 90/80) | Proyección de tomas: días de la semana (1..7), rango con `start_date`/`end_date` inclusivo, fin nulo para siempre, rutina pausada no proyecta, hoy solo futuro al reanudar; `scheduledInstant(date, time, tz)` con tabla DST: hora normal, **gap** (02:30 → primer instante válido), **overlap** (se dispara una vez, en el primero), cambio de zona de la instancia no mueve lo creado; estados y transiciones (`pending → done/skipped/missed`, correcciones), `resolve` idempotente y `409` con otro estado, doble marcado concurrente (un ganador), vencida a los 60 min, `missed` + `marked_at` en ventana = `late_sync`, fuera de ventana = `409`; posponer suma hasta 3 y corta en `snooze_limit_reached`; cerrar aviso deja `pending`; pausa borra pendientes y conserva resueltas; edición de horas/días/fin reproyecta solo pendientes de hoy en adelante (resueltas intactas, identidad nueva al cambiar la hora); historial append-only; validación de `times` (1..12, únicas, `HH:MM`, segundos 0), `weekdays` (no vacío, 1..7), `end >= start`, categoría del catálogo, notas 1..2000 |
| Puertas (85/75) | zod de alta/edición/resolve/correct/snooze/dismiss; scopes `routines:read`/`routines:read_write`; envelope sin fugas; `404` para no participante; `403` sin acceso al módulo; `409 owner_cannot_leave`/`owner_protected`/`forbidden`; `422` participante sin acceso; `Idempotency-Key`; `marked_at` ventana; rate limits; `pnpm check:openapi` |
| RLS / base (`packages/db-tests`) | `up`/`down` de `1.0.0` y `1.1.0` limpios; `authenticated` no lee ni escribe ninguna tabla del módulo (service-only); FK a `profiles` con `on delete set null`; checks de `weekdays`, `end_date`, estados y horas; índices únicos; borrado en cascada; `job_tick` materializa, vence y notifica una sola vez, idempotente al repetir, corta el lote; funciones de widget por `user_id` |
| Ejecución / notificaciones | `tick` dos veces en el mismo minuto = cero tomas nuevas, cero vencidas nuevas, cero avisos nuevos; si la transacción falla, las tomas siguen `pending` y `take_notified_at` nulo; `routines.take` con `notify: ["push"]` y `resource` sin notas; `routines.courtesy` al resto con `courtesy_push = true` y nunca al actor; silenciado en el catálogo; etiquetas de tipo en las tres pantallas de silencio; `publishPending` mapea `routines.*` y descarta destinatarios sin acceso; `push_token` web hereda el reparto (`platform = 'web'`) |
| Android (unit/JVM + dispositivo) | `scheduledInstant` en Kotlin con la misma tabla DST que TS; cola local de 48 h y reprogramación en boot/cambio de hora/zona/fecha/reemplazo de paquete; `setExactAndAllowWhileIdle` y degradación a inexacto sin permiso; full-screen intent solo con permiso y sobre bloqueo; canales por sonido/vibración; acciones del receptor sin abrir la app (Hecha / No hecha / Posponer / Cerrar aviso); tope de 3 pospuestas; offline queue con `marked_at` e `Idempotency-Key`; cancelación local al recibir cortesía; privacidad en pantalla bloqueada (genérico); `routines.take` FCM ignorado; snapshot local y sync; `RoutineDtos` de la API; `ChangelogTest` con la versión en curso |
| Panel / PWA (`apps/admin`) | Pruebas de página y de componentes: lista de hoy con secciones y estados, marcar Hecha/No hecha, posponer, cerrar aviso, alta/edición con horas/días/fin, selector de participantes con búsqueda (solo con acceso), historial y corrección con confirmación, permisos y avisos de push web, widget; `pnpm --filter admin test`, `pnpm tsc`, `pnpm lint`, `pnpm i18n:check`, `pnpm check:landing` |
| E2E / manual (T08) | Flujo real en dispositivo físico Android: crear rutina con dos horas, alarma a su hora con pantalla bloqueada, acciones desde la notificación, posponer 3 veces, vencida a los 60 min, rutina compartida entre dos cuentas (marcar en una y ver en la otra, cortesía), pausa/reanudar, historial/corrección, modo avión + marca + sincronizar, reinicio del teléfono, cambio de hora/zona, permiso denegado y recuperación; PWA instalada con permiso (si hay dispositivo) |

### 14.2 Criterios de aceptación del sprint

1. **Instalar, activar y desinstalar** el módulo es limpio: `up`/`down` con digest, sin residuos,
   sin jobs ni avisos después de desinstalar, y reinstalar funciona.
2. **Identidad**: `key: "routines"`, nombre «Routines» en los 9 idiomas, color ámbar, icono A1,
   `/panel/routines`, `/api/v1/routines`, `routines:read`/`routines:read_write`, tools `routines_*`.
3. **Rutina completa**: título; 1..12 horas; días de la semana (por defecto todos, pudiendo quitar);
   inicio (por defecto hoy); fin opcional inclusivo; pausa/reanudación conserva historial; categoría
   del catálogo cerrado con color e icono; notas; **no existe campo «para quién»** en API, MCP ni
   interfaz.
4. **Tomas**: una por hora y día; hoy se ve completa aunque el `tick` no haya corrido (proyección);
   estado global compartido; cualquier participante marca Hecha / No hecha con actor y hora; quien
   marca primero gana y el otro recibe `409 occurrence_closed`; posponer 10 min máx. 3 personal;
   cerrar aviso deja pendiente; vencida a los 60 min la marca el job.
5. **Compartir**: solo personas con acceso al módulo; creador gestiona participantes y no sale;
   cualquier participante edita, borra y sale; la toma es global; los avisos al resto se refrescan o
   cancelan best-effort; push de cortesía al resto, configurable por persona y rutina (por defecto
   activado), nunca al actor.
6. **Historial**: sin caducidad mientras la rutina exista; resultado, persona y momento;
   correcciones explícitas con confirmación y auditadas; `on delete cascade` al borrar la rutina.
7. **Android**: alarma local exacta con pantalla completa, notificación o nada según la preferencia
   personal (sobrescritura por persona) y el defecto de la rutina; sonido y vibración configurables;
   acciones Hecha/No hecha/Posponer/Cerrar aviso; reprogramación en arranque, cambio de hora/zona,
   reemplazo y permisos; degradación explicada con acceso a Ajustes si faltan permisos; funciona sin
   red; privacidad en pantalla bloqueada; sin widget nativo.
8. **PWA**: lista, marcado, edición, compartir, historial y widget; push web *best-effort* si está
   instalada con permiso; sin sonido de alarma ni promesa de puntualidad.
9. **Panel**: Hoy, Todas, Detalle/edición con historial, Ajustes; widget de portada; claro/oscuro;
   9 idiomas; selectores con búsqueda.
10. **Paleta compartida**: registro único en `packages/core/src/icons/`, generadores TS/Kotlin,
    `pnpm icons:check` en CI, Fechas/Papeles/Finanzas migrados sin iconos duplicados, Rutinas
    estrenando sus 9 iconos.
11. **API/MCP**: tabla de endpoints completa con códigos; `pnpm check:openapi` en verde; 8 tools MCP
    con `docs/mcp.md` y snapshot; `mcp_exposed` respetado; mismas reglas que la interfaz.
12. **Branding, landing, docs, demo**: nombre/color/icono aplicados (logo A1 ámbar), landing con
    Rutinas en `available` solo cuando lo esté (sin promesas de alarma en PWA ni widget nativo),
    `docs/ai/landing.md`, README/docs del paquete, demo `1.1.0` idempotente.
13. **Calidad**: TDD, suite completa en verde (`pnpm lint && pnpm tsc && pnpm test`,
    `pnpm --filter admin build`, `./gradlew :app:testDebugUnitTest`), prueba en dispositivo físico
    Android, auditoría de seguridad/QA por un agente distinto del autor, sin hallazgos altos
    abiertos, `scripts/verify-local.sh` ejecutado y su salida leída.

## 15. Riesgos y casos límite

| # | Caso | Comportamiento decidido |
|---|---|---|
| R1 | **Hora local inexistente (DST, salto atrás→adelante)** | La toma suena en el primer instante válido posterior al salto (p. ej. 02:30 → 03:00 local); no se pierde ni se mueve de día; la UI lo explica con la hora real |
| R2 | **Hora local repetida (DST, adelante→atrás)** | La toma suena una sola vez, en la primera ocurrencia (horario de verano); la identidad `(rutina, día, hora)` es única y no se duplica |
| R3 | **Teléfono apagado** | Al arrancar, `BOOT_COMPLETED` recomputa la cola local; las tomas cuya hora pasó mientras estaba apagado se muestran vencidas y se sincronizan; no se lanza una ráfaga de alarmas atrasadas |
| R4 | **Sin red (offline)** | Las acciones se encolan con `marked_at` e `Idempotency-Key`; el snapshot local mantiene la lista y las alarmas; al sincronizar se reconcilia; `marked_at` en la ventana de 60 min se acepta como `late_sync`; fuera de ventana, `409 occurrence_closed` y la UI ofrece corrección |
| R5 | **Doble marcado (dos personas a la vez)** | Un solo ganador por `update … where state='pending'`; el otro recibe `409 occurrence_closed` con `state`, `resolved_by`, `resolved_at`; nunca dos transiciones ni dos actores |
| R6 | **Rutina compartida: persona añadida o quitada a mitad del día** | El nuevo participante ve las tomas de hoy y puede marcarlas, pero no recibe retroactivamente el push `routines.take` de tomas ya notificadas; quien sale deja de ver la rutina y sus marcas pasadas quedan con su nombre en el historial |
| R7 | **Permisos denegados** | Notificaciones: la lista sigue, tarjeta de permisos con enlace a Ajustes; alarmas exactas: se usa alarma inexacta y se avisa de que puede llegar tarde; pantalla completa: el aviso se degrada a heads-up; nunca se bloquea la app |
| R8 | **Menores y privacidad** | No hay campo «para quién» (D4): los datos de los niños son los títulos/notas de la rutina; notas opcionales; en pantalla bloqueada texto genérico sin título ni notas; los push no llevan notas; solo personas con acceso al módulo; historial y auditoría limitados a participantes |
| R9 | **Servidor caído varios días** | El `tick` al volver materializa solo el hoy local; las tomas de días anteriores que nadie resolvió no se reconstruyen (v1); las resueltas offline de hasta 7 días atrás se aceptan |
| R10 | **Teléfono sin red y rutina editada/borrada en otro dispositivo** | La alarma local puede sonar una vez con el snapshot viejo; al sincronizar se corrige y no se repite; una acción sobre una rutina borrada devuelve `404` y se limpia la entrada local |
| R11 | **Cambio de zona horaria del móvil / de la instancia** | La rutina conserva su `tz`; la alarma suena a la hora local de la rutina en su `tz`; cambiar la zona de la instancia no mueve rutinas existentes; `TIMEZONE_CHANGED` reprograma |
| R12 | **Rutina pausada con tomas pendientes** | Pausar borra las `pending` de hoy y del futuro; lo resuelto y su historial se conservan; reanudar no crea tomas pasadas de hoy |
| R13 | **`end_date` en el pasado o `start_date` futura** | Una rutina finalizada no se materializa y se marca «Finalizada»; una que empieza más adelante no materializa hasta su fecha y se marca «Próximamente» |
| R14 | **Borrado de cuenta de un participante / del creador** | `on delete set null` en todos los `user_id`; la fila del creador conserva `is_creator` sin `user_id`; sin participantes con `user_id` la rutina queda huérfana e invisible y no se materializa; se borra con `DELETE` de administración o al desinstalar |
| R15 | **Snooze repetido o doble tap** | Tope `snooze_max` (3) por persona y toma con `Idempotency-Key`; el 4.º intento es `409 snooze_limit_reached` y la acción se deshabilita |
| R16 | **Vencimiento y lectura** | Entre la hora y el tick, la API devuelve `pending` y la UI puede mostrarlo; el job es la verdad; el recuento del día trata la vencida como no hecha |
| R17 | **Tope de avisos** | El `tick` corta el lote a 400 avisos contando destinatarios y deja el resto para el siguiente tick; nunca revierte por volumen |
| R18 | **Dos personas del mismo dispositivo Android** | La app tiene una sesión activa; el snapshot y las alarmas son de la sesión activa; al cambiar de usuario se cancela la cola local y se sincroniza la nueva |
| R19 | **Alarma tipo `none` con teléfono bloqueado** | No se programa nada para esa persona; la toma sigue en la lista de hoy y los demás participantes suenan igual |
| R20 | **Desinstalación del módulo con avisos encolados** | El outbox descarta/falla por módulo inexistente; Android cancela al sincronizar; puede quedar una alarma local residual en un dispositivo sin red hasta sincronizar (documentado) |

## 16. Fuera de alcance y backlog

- Widget nativo de pantalla de inicio Android (AppWidget) y Live Activities/WidgetKit de iOS.
- Alarma nativa en iOS/PWA (solo push web best-effort); sonido de alarma en la PWA.
- «Para quién» como campo estructurado (derogado por D4; si vuelve, será una etiqueta o un
  participante, no una columna nueva sin decisión).
- Proyección de rutinas en Dates o NotNow; recurrencias «cada N días»/mensuales; plantillas.
- Fotos, adjuntos o notas de cada toma; estadísticas y rachas; exportación del historial.
- Silenciar una rutina concreta por tiempo (solo pausa).
- Tool MCP para compartir o quitar participantes (interfaz, aditiva si se pide).
- `setAlarmClock`/`USE_EXACT_ALARM` (solo apps de reloj/alarma de calendario; no aplica).
- Recordatorios previos a la toma (la alarma es a la hora; «X minutos antes» no está en v1).

## 17. Desglose de tareas

El desglose completo, con objetivo, alcance, archivos y criterios de hecho por tarea, está en el
[README del sprint](README.md): T01 paleta de iconos compartida y migración de Fechas, Papeles y
Finanzas · T02 paquete, manifest, migración, RLS y catálogo · T03 motor de ocurrencias, estados, DST
e idempotencia (dominio) · T04 servicio, API, jobs, outbox, Web Push, OpenAPI y MCP · T05 Android ·
T06 panel y PWA · T07 branding, i18n, demo, landing y docs · T08 QA/E2E, dispositivo físico,
auditoría de seguridad y cierre.

Cada tarea declara sus tres superficies ([`client-parity.md`](../../conventions/client-parity.md)) y
sus cadenas en los nueve idiomas. El orden es de dependencia: T01 y T02 pueden ir en paralelo; T03
depende de T02; T04 de T03; T05 y T06 de T04; T07 de T04–T06; T08 al final.

## 18. Decisiones técnicas del orquestador (resumen)

Todas las decisiones de producto del propietario están en §3 y no se reabren. El orquestador
resolvió por convención del repositorio los detalles menores listados en §3.1 (DT1–DT16). Resumen
para revisión rápida:

| ID | Decisión | Por qué |
|---|---|---|
| DT1 | El mockup manda en forma y estados; su «Para» y sus etiquetas de rol quedan derogados | D4 elimina «para quién» y D7 iguala permisos; el mockup es anterior a esas decisiones |
| DT2 | Tipo de aviso por defecto `full_screen`; preferencia personal `inherit` | Una rutina es una alarma; el propietario la describe como «pantalla completa tipo alarma» |
| DT3 | El creador añade y quita participantes; cualquiera edita, borra y sale; el creador no sale | «Permisos como Fechas»: en Dates solo el creador gestiona participantes |
| DT4 | Sonido y vibración de la rutina (no por persona) | El propietario pide «por rutina y por persona» solo para el tipo de aviso |
| DT5 | Zona fijada al crear; horas locales; `scheduled_at` derivado con reglas DST explícitas | ADR 0008 y el precedente de `tz` de Dates |
| DT6 | 1..12 horas, 1..7 días ISO, máximo configurable a 24 | Límites razonables de producto; máximo en ajuste |
| DT7 | `DELETE` físico con cascada; sin retención posterior | «Sin caducidad mientras exista la rutina»: si no existe, no hay historial |
| DT8 | Las lecturas proyectan y no escriben; el `tick` materializa y marca vencidas | Evita escrituras en GET y una única fuente de vencimiento |
| DT9 | Resolver una vencida es corrección salvo `marked_at` dentro de la ventana de 60 min (`late_sync`, gracia 7 días) | Respeta el uso offline real sin saltarse la auditoría |
| DT10 | Dos tipos (`routines.take`, `routines.courtesy`); Android ignora `routines.take` | Evita doble alarma en Android; la PWA sí lo necesita |
| DT11 | Cuatro canales de alarma por sonido/vibración + canal de cortesía | Android fija sonido/vibración por canal |
| DT12 | Los números del propietario son los defectos de ajustes (10 min, 3 veces, 60 min, 12 horas) | Ajustables sin reabrir la decisión |
| DT13 | El historial registra transiciones de tomas; edición de rutina en `last_edited_by/at` | «Guarda resultado, persona y momento»; sin historial completo (como Dates) |
| DT14 | Sin estado `cancelled`; pausar/editar borra pendientes | Simplicidad de estados del propietario (4 estados) |
| DT15 | Paleta en `packages/core/src/icons/` con generadores TS y Kotlin | Un solo registro para panel/PWA y Android, con check en CI |
| DT16 | El ajuste de privacidad existente de la app se extiende a Rutinas | Reutilizar el interruptor que ya oculta importes en pantalla bloqueada |
