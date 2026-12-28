---
id: sprint-30-routines
titulo: Rutinas (Routines): un módulo de rutinas diarias con varias tomas al día, alarma Android, tomas compartidas, historial y paleta de iconos compartida
area: core + web + app + docs
estado: implementación completa · T01–T08 en `test` · cierre de T08 pendiente solo de prueba en dispositivo físico; auditoría de seguridad mergeada (#656)
spec: docs/tasks/sprint-30-routines/spec.md
plan: docs/tasks/sprint-30-routines/spec.md
---

# Sprint 30 — Rutinas (Routines)

La familia tiene cosas que no son una fecha ni una tarea: **rutinas** que ocurren **varias veces al
día** —la medicación del bebé cada 6–8 horas, la vitamina de la mañana, el puré de mediodía, la
lavadora, el baño y el pijama, el paseo con el perro—. Este sprint diseña un **módulo nuevo**,
`routines`, con nombre público **Routines** (no se traduce), color ámbar e icono A1 «ciclo» estilo
OweNo, que guarda rutinas con varias horas al día, días de la semana, inicio y fin opcional, las
suena en Android como una alarma, deja marcarlas hecha / no hecha / posponer / cerrar aviso **para
todos** cuando se comparten, guarda el historial con correcciones auditadas y estrena la **paleta de
iconos compartida** del producto.

**Este sprint es de diseño.** El entregable es la [spec](spec.md) aprobable y el desglose de tareas.
No hay código, ni migraciones aplicadas, ni pantallas. El número 30 se asigna con este directorio
(regla de [`docs/tasks/README.md`](../README.md)); la rama de documentación es
`sprint-30-routines-docs` (base `origin/staging`) y la de implementación será `sprint/30-routines`.

## Las decisiones del propietario (2026-12-28, cerradas)

Todas están recogidas en la spec §3 (D1–D11) y no se reabren. En corto:

- **Identidad**: `key: "routines"`, nombre «Routines» en las nueve lenguas, ámbar, icono A1 (anillo
  macizo, flecha y check), `packages/routines`, `module_routines`, `/panel/routines`,
  `/api/v1/routines`, scopes `routines:read` / `routines:read_write`, tools MCP `routines_*`.
- **Superficies**: Android, PWA, panel, API y MCP. **Alarma nativa solo en Android**; en la PWA,
  push web *best-effort* cuando está instalada con permiso, sin sonido de alarma ni puntualidad
  garantizada.
- **Motor propio**: Rutinas tiene su motor de ocurrencias y alarmas; **Dates se queda solo con
  eventos**; las rutinas no se proyectan en Dates.
- **La rutina**: título; varias horas/tomas al día (cada toma se marca por separado; al menos una
  hora y un día); días de la semana (por defecto todos, se pueden quitar); inicio (por defecto hoy) y
  **fin opcional** (último día incluido; sin fin = para siempre); pausar/reanudar (pausada no suena
  ni genera tomas, conserva historial); categoría del catálogo cerrado (medicación/salud,
  bebé/cuidados, higiene, hogar, comida, ejercicio, mascotas, otros; color e icono); notas libres
  opcionales. **No hay campo «para quién».**
- **Aviso Android**: por rutina y por persona (cada participante sobrescribe para sí: pantalla
  completa tipo alarma / solo notificación / nada); sonido del sistema y vibración configurables;
  si faltan permisos, degradar y explicar con acceso a Ajustes.
- **Acciones sobre una toma**: Hecha / No hecha (actor y hora) / Posponer 10 min (máx. 3, personal) /
  Cerrar aviso (queda pendiente); a los 60 min sin atender pasa a **vencida**. Estados: pendiente,
  hecha, no hecha (`skipped`), vencida (`missed`).
- **Compartir**: la toma es **global** —cualquiera la marca hecha/no hecha para todos y queda quién
  fue—; permisos como Fechas (todos editan, borran y salen; el creador no sale); añadir/quitar
  participantes por selector de usuarios del módulo; **push de cortesía** al resto al marcar
  Hecha/No hecha, configurable por persona y rutina (por defecto activado).
- **Historial**: sin caducidad mientras exista la rutina; resultado, persona y momento; correcciones
  explícitas y auditadas.
- **Widgets de portada** en app y panel: próxima rutina y pendientes de hoy (sin widget nativo
  Android).
- **Paleta de iconos compartida**: registro único (nombre + `path` SVG, `viewBox` 24,
  `currentColor`) para Android/PWA/panel; Rutinas lo estrena con sus iconos de categoría y se migran
  Fechas, Papeles y Finanzas.
- **Transversales**: privacidad en pantalla bloqueada (texto genérico sin título ni notas), 9
  idiomas, claro/oscuro, dock estándar, selectores con búsqueda, mockup aprobado
  (<http://192.168.0.22:8765/routines-mockup/>), TDD, auditoría de seguridad/QA por un agente
  distinto, MCP/OpenAPI/demo/landing.

Las decisiones menores que el propietario no fijó las resolvió el orquestador por convención del
repositorio; están marcadas como **[decisión técnica del orquestador]** en la spec (§3.1 DT1–DT16 y
§18). Las más visibles: el mockup manda en forma y estados pero su campo «Para» y sus etiquetas de
rol quedan derogados (D4/D7); tipo de aviso por defecto `full_screen`; el creador gestiona
participantes como en Fechas; sonido y vibración son de la rutina y la preferencia personal cubre el
tipo de aviso y el push de cortesía; las horas son locales en la `tz` de la instancia fijada al
crear, con reglas DST explícitas; borrar es borrar en cascada con el historial; las lecturas no
escriben y el job `tick` (cada 5 min) materializa, vence y notifica; resolver una vencida es
corrección salvo `marked_at` dentro de la ventana de 60 min (`late_sync`, gracia de 7 días); dos
tipos de notificación `routines.take` (Android lo ignora: su alarma es local) y
`routines.courtesy`; cuatro canales Android por sonido/vibración; los números del propietario son
los valores por defecto de ajustes (10 min, 3 veces, 60 min, 12 horas); la paleta vive en
`packages/core/src/icons/` con generadores TS y Kotlin.

## Lo que ya existe (no se reinventa)

- El **sistema de módulos** con manifest, DDL versionado, RLS por esquema, scopes, ajustes, páginas
  de panel, widgets, jobs, eventos e i18n: [`docs/ai/module-system.md`](../../ai/module-system.md).
- El **camino de notificaciones**: un caso de uso encola con `enqueueEvent` en su transacción; un job
  de módulo devuelve `notices` y el despachador los encola en la misma transacción (§2). El catálogo
  de tipos silenciables vive en `packages/core/src/notifications/catalog.ts`.
- El **push web de la PWA** (sprint 22, tarea 12): `platform = 'web'` en `devices`, VAPID y
  `aes128gcm` en `packages/core/src/push/web-push.ts`, handlers `push`/`notificationclick` del
  service worker de `/app` y `apps/admin/src/lib/pwa/push.ts` para el destino del clic.
- Los **precedentes de módulo compartido y categorías**: Dates (`packages/dates`) para
  participantes, `participant-candidates`, catálogo cerrado con color e icono, widgets de panel y
  app y textos de notificación en nueve idiomas; NotNow para jobs idempotentes.
- La **idempotencia de escrituras** (`public.api_idempotency`, 0047), el **outbox**
  (`packages/core/src/realtime/service.ts`) y la **auditoría de administración** (`admin_actions`,
  0050).
- El **patrón de fechas** del ADR [0008](../../adr/0008-fechas-y-moneda.md) y el ADR
  [0007](../../adr/0007-manejo-de-errores.md) para errores; la paridad de clientes
  ([`client-parity.md`](../../conventions/client-parity.md)) y la definición de terminado
  ([`definition-of-done.md`](../../conventions/definition-of-done.md)).
- La **landing**: [`docs/ai/landing.md`](../../ai/landing.md) y `landing-content.ts`.

## Tareas

El estado de cada tarea está en la columna **Estado** de la tabla (o en el
`**Estado:**` de su sección). El detalle de cada una (objetivo, alcance,
archivos y criterios de hecho) está debajo de la tabla. La aceptación de
producto está en la [spec](spec.md) §14. Ninguna tarea se marca `finalizada`
mientras dependa de T08.

| # | ID | Tarea | Área | Estado |
|---|---|---|---|---|
| T01 | `sprint-30-task-01` | Paleta de iconos compartida y migración de Fechas, Papeles y Finanzas | core + web + app | test |
| T02 | `sprint-30-task-02` | Paquete, manifest, migración `1.0.0`, RLS service-only y catálogo de categorías | core + db | test |
| T03 | `sprint-30-task-03` | Motor de ocurrencias y estados: dominio, DST, idempotencia y concurrencia | core + domain | test |
| T04 | `sprint-30-task-04` | Servicio, API v1, job `tick`, outbox, Web Push, OpenAPI y MCP | core + web | test |
| T05 | `sprint-30-task-05` | App Android: snapshot local, alarmas, receptores, acciones, offline, UI, historial, compartir y widget | app | test |
| T06 | `sprint-30-task-06` | Panel y PWA: listas, marcar, editar, compartir, widget y push web | web | test |
| T07 | `sprint-30-task-07` | Branding (logo A1 ámbar), i18n, demo, landing y docs | web + docs | test |
| T08 | `sprint-30-task-08` | QA/E2E, prueba en dispositivo físico, auditoría de seguridad y cierre | qa + seguridad | test |

### T01 — Paleta de iconos compartida y migración de Fechas, Papeles y Finanzas

- **ID:** `sprint-30-task-01` · **Estado:** `test` · **Depende de:** nada (puede ir en paralelo
  con T02).
- **Objetivo:** un único registro de iconos (`nombre` + `path` SVG, `viewBox` 24, `currentColor`) para
  Android, PWA y panel; Rutinas lo estrena y Fechas, Papeles y Finanzas (y cualquier otra lista de
  iconos duplicada por módulo) se migran a él sin cambiar el glifo que se ve.
- **Alcance:**
  - `packages/core/src/icons/registry.json` (fuente de verdad) y `@027apps/core/icons` con `ICONS`,
    `ICON_NAMES`, `IconName`, `iconPath(name)`.
  - Generador `pnpm icons:generate` → `registry.generated.ts` y
    `apps/android/.../ui/icons/AppIcons.kt`; `pnpm icons:check` en CI (nombres únicos, paths
    válidos, artefactos al día, ningún icono de categoría fuera del registro).
  - Componente `Icon` compartido en panel y PWA (`apps/admin/src/components/ui/icon.tsx`); painter
    de Android sobre `AppIcons`.
  - Migración de los catálogos de iconos de `packages/dates`, `packages/papers` y `packages/finances`
    (TS y Kotlin) al registro; borrar listas/enums duplicados. Los nombres de icono de navegación
    del DS que usa el manifest quedan fuera en v1.
  - Iconos nuevos de Rutinas: `routines-cycle` (A1) y las 8 categorías (`pill`, `baby`, `droplet`,
    `home`, `utensils`, `dumbbell`, `paw`, `tag`).
- **Archivos:** `packages/core/src/icons/*`, `scripts/` (generador y check), `package.json` raíz
  (`icons:generate`, `icons:check`), `apps/admin/src/components/ui/icon.tsx`,
  `apps/android/app/src/main/java/com/rferic/zero27apps/ui/icons/AppIcons.kt` y su generador,
  `packages/dates/src/catalogue*.ts`, `packages/papers/src/catalogue*.ts`,
  `packages/finances/src/*catalog*`, componentes de icono de
  `apps/admin/src/components/**` y `apps/android/.../ui/screens/*Icons.kt`, sus tests,
  `docs/ai/module-system.md` §2 si cambia la descripción de `branding.icon`/iconos.
- **Criterios de hecho:**
  - [ ] `pnpm icons:check` falla con nombre duplicado, path inválido o artefacto desincronizado, y
        pasa en verde en el PR.
  - [ ] Panel, PWA y Android pintan el mismo `path` para el mismo nombre (prueba de que el icono
        pintado coincide con el registro).
  - [ ] Fechas, Papeles y Finanzas no tienen listas de iconos propias; sus pantallas se ven iguales
        (capturas de referencia de la app y del panel).
  - [ ] Rutinas tiene sus 9 iconos en el registro y el componente `Icon` los resuelve.
  - [ ] `pnpm test`, `pnpm tsc`, `pnpm lint` y `./gradlew :app:testDebugUnitTest` en verde; si toca
        el APK, sube `versionName`/`versionCode` con entrada en `Changelog.kt` en español e inglés.
  - Superficies: panel (componente `Icon`), PWA (mismo componente), Android (`AppIcons`) — las tres.

### T02 — Paquete, manifest, migración `1.0.0`, RLS service-only y catálogo de categorías

- **ID:** `sprint-30-task-02` · **Estado:** `test` · **Depende de:** nada (en paralelo con T01);
  puede consumir los iconos de T01 cuando estén.
- **Objetivo:** que el módulo `routines` instale, active y desinstale limpio con todo su esquema:
  tablas, checks, índices, RLS service-only, catálogo de categorías, ajustes, traducciones y
  locales; sin dominio todavía (las funciones SQL mínimas de `1.0.0` incluidas en el contrato).
- **Alcance:**
  - `packages/routines/manifest.json` (key `routines`, name `Routines`, branding ámbar/A1, versión
    `1.0.0`, `contract: 1`, `is_public: false`, `app.visible`, migración `1.0.0`, `settings`
    §5.8, `i18n` 9, `scopes`, `events` `routines.take` y `routines.courtesy`, job `tick`,
    `dashboard_widgets` según §10, `docs` apuntando a los cinco documentos) y `README.md` del
    paquete + `docs/api.md`, `docs/mcp.md`, `docs/settings.md`, `docs/events.md` iniciales.
  - `sql/001-init.sql` / `001-init.down.sql`: las seis tablas de §5.2 con checks, únicos e índices;
    `job_tick` y las cuatro funciones de widget (pueden devolver vacío/0 en esta tarea y
    completarse en T04; **la firma** sí); `routine_scheduled_at(date, time, text)` y
    `routine_weekdays_valid(smallint[])` (usada por el check de `weekdays`);
    RLS habilitada en todas las tablas **sin políticas** (service-only).
  - Catálogo de categorías (`packages/routines/src/catalogue.ts`) con las 8 claves, colores e iconos
    de §5.7 y etiquetas en las 9 locales (`locales/<locale>.json`).
  - Las dos entradas del catálogo de notificaciones del Core (`NotificationKind`: `routines.take`,
    `routines.courtesy`) y sus dos etiquetas en el catálogo i18n; los documentos `docs/events.md`
    los describen.
  - Digests del manifest; `pnpm --filter @027apps/core test` (manifest test) en verde.
- **Archivos:** `packages/routines/{manifest.json,README.md,package.json,tsconfig.json,locales/*.json,sql/001-init*.sql,src/catalogue.ts}`, `packages/routines/docs/{api,mcp,settings,events}.md`, `packages/core/src/notifications/catalog.ts` y su test, `packages/i18n/catalog.en.json` y `packages/i18n/locales/*.json`, `packages/db-tests/src/routines/*` (esquema + RLS), `docs/mcp/catalogue.snapshot.json` solo si esta tarea ya declarase `mcp_tools` (no: se añade en T04).
- **Criterios de hecho:**
  - [ ] `up`/`down` de `1.0.0` con digest; instalar, activar, desactivar y desinstalar dejan cero
        residuos; reinstalar funciona.
  - [ ] Checks e índices únicos de §5.2 probados (weekdays vacío/duplicado, `end_date < start_date`,
        identidad de ocurrencia, una fila `is_creator`, estados coherentes).
  - [ ] Suite de aislamiento: `authenticated` no lee ni escribe ninguna tabla del módulo; la API
        aún no existe en esta tarea, así que se prueba en base.
  - [ ] FK a `profiles` con `on delete set null` en todas las columnas de usuario.
  - [ ] Catálogo de 8 categorías con color e icono de la paleta (nombre del icono validado contra el
        registro de T01 cuando esté) y etiquetas en los 9 idiomas.
  - [ ] `pnpm i18n:check` y el test de manifest del Core en verde.
  - Superficies: panel (sin UI aún: el catálogo y los ajustes se prueban en T06) · Android (sin UI
    aún, DTO no) · PWA (sin UI aún) — se declaran «sin cambio en esta tarea, la UI llega en T05/T06».

### T03 — Motor de ocurrencias y estados: dominio, DST, idempotencia y concurrencia

- **ID:** `sprint-30-task-03` · **Estado:** `test` · **Depende de:** T02.
- **Objetivo:** el dominio puro del módulo (`packages/routines/src/domain/`), con TDD: proyección de
  tomas, instantes con DST, estados y transiciones, validaciones, correcciones, pausa y reproyección,
  todo probado sin base de datos.
- **Alcance:**
  - `scheduledInstant(date, time, tz)` con la tabla de casos de §5.6 (normal, gap, overlap, cambios
    de zona) y la misma tabla exportada para los tests de Android.
  - `projectDay(routine, date)` (pausada, rango, `end_date` inclusivo, `weekdays` ISO, una toma por
    hora) y el estado derivado de una toma no materializada.
  - Máquina de estados: `resolve` (con `marked_at`, ventana 60 min, `late_sync`), `correct` (auditada,
    `note` opcional), vencimiento (`missed`), `snooze` (tope `snooze_max`), `dismiss`; transiciones
    válidas e inválidas; doble marcado (un ganador) y idempotencia natural.
  - Validación de la rutina: título, `times` (1..`max_times_per_routine`, únicas, `HH:MM`),
    `weekdays` (no vacío, 1..7), `startDate`, `endDate` (`>= startDate`), categoría, notas
    (1..2000), `defaultAlarmMode`, booleanos.
  - Reproyección al editar/pausar/reanudar (§6.5, §6.6) como funciones puras: qué ocurrencias
    `pending` se borran, cuáles se crean hoy, qué resueltas no se tocan.
  - Modelo de permisos del dominio: pertenencia, creador no sale ni se quita, solo creador gestiona
    participantes, participante sin acceso rechazado.
- **Archivos:** `packages/routines/src/domain/*.ts` (estados, fechas/DST, proyección, validación,
  acciones), sus `*.test.ts`, tipos `src/types.ts`, errores de dominio (`RoutinesDomainError` con los
  códigos de §9.1), tabla de casos DST compartida.
- **Criterios de hecho:**
  - [ ] Tabla de casos DST en verde en TS (y la tabla exportada para Kotlin lista para T05): gap,
        overlap (una sola vez, la primera), cambio de zona no mueve lo creado.
  - [ ] Todas las transiciones y no-transiciones de §6.2 probadas, con los códigos de error exactos.
  - [ ] Doble marcado concurrente modelado: un ganador y `occurrence_closed` con el estado del
        ganador.
  - [ ] `snooze` suma hasta el tope y devuelve cuántas quedan; `dismiss` no cambia el estado.
  - [ ] JSON de historial (from/to/actor/source/note) testeado para primera transición, vencida,
        corrección y `late_sync`.
  - [ ] `pnpm --filter @027apps/routines test` en verde; sin `any` injustificado, sin `console.log`.
  - Superficies: panel (sin cambio, consume este dominio vía servicio en T04/T06) · Android (la tabla
    de casos DST queda lista; el motor local es T05) · PWA (sin cambio; consume la API).

### T04 — Servicio, API v1, job `tick`, outbox, Web Push, OpenAPI y MCP

- **ID:** `sprint-30-task-04` · **Estado:** `test` · **Depende de:** T03.
- **Objetivo:** exponer el módulo: servicio del módulo con el registro y la pertenencia, todos los
  endpoints de §9.1 con scopes, zod, idempotencia y errores; el job `tick` que materializa, vence y
  notifica; el push `routines.take` (PWA) y el de cortesía; OpenAPI y las ocho tools MCP.
- **Alcance:**
  - `packages/routines/src/service.ts` (y `usecases/`): crear, listar, hoy, detalle, historial,
    editar, borrar, pausar, reanudar, participantes, salir, preferencias, resolver, corregir,
    posponer, cerrar aviso; todas las lecturas filtran por pertenencia; acceso al módulo validado;
    `last_edited_by/at`; auditoría de correcciones en `routine_history`.
  - `apps/admin/src/app/api/v1/routines/**`: rutas con `moduleKey: "routines"`, scopes, zod, envelope,
    `withIdempotency`, rate limits; `GET /categories` y `GET /participant-candidates` (concesiones
    en TS).
  - `sql/`: `job_tick` completo (§8.3: materializar, vencer, notificar con `take_notified_at`,
    tope 400 avisos, `notices`), funciones de widget reales por `user_id`
    (`widget_next`, `widget_pending`, `widget_next_app`, `widget_today_app`), migración `1.1.0`
    solo si alguna función necesita cambios de firma (si no, todo en `1.0.0`); el manifest añade
    `mcp`, `mcp_tools` y `docs.mcp`.
  - `publishPending` en Core: mapeo de `routines.take` y `routines.courtesy` al `data` del push
    (id, title, time, date, state, actor_name; **sin notas**) y descarte de destinatarios sin
    acceso al módulo.
  - `packages/core/src/notifications/catalog.ts` ya los tiene de T02; aquí se prueba la entrega.
  - MCP: registry en `apps/admin/src/lib/mcp/routines.ts` con las 8 tools implementadas sobre los
    mismos casos de uso; `packages/routines/docs/mcp.md` con 8 secciones; `pnpm mcp:catalogue`.
  - `docs/api/openapi.json` regenerado; DTO de Android (`RoutineDtos.kt`) solo si el contrato se
    estabiliza en esta tarea (si no, en T05).
  - `docs/api.md`, `docs/settings.md`, `docs/events.md` del paquete completos.
- **Archivos:** `packages/routines/src/{service.ts,usecases/*,schemas/*,resources/*}`, sus tests;
  `packages/routines/sql/*` (funciones de job y widget); `packages/routines/manifest.json`;
  `apps/admin/src/app/api/v1/routines/**` y sus tests; `apps/admin/src/lib/mcp/routines.ts` y su
  test; `apps/admin/src/lib/module-ports.ts` si aplica; `packages/core/src/realtime/service.ts` y
  test de `publishPending`; `packages/routines/docs/*`; `docs/api/openapi.json`;
  `apps/admin/src/app/api/v1/**` (routing); `packages/db-tests/src/routines/*` (job, RLS de
  servicio, widgets).
- **Criterios de hecho:**
  - [ ] Tabla de endpoints de §9.1 completa y probada (códigos `validation_failed`,
        `insufficient_scope`, `not_found`, `occurrence_not_found`, `occurrence_open`,
        `occurrence_closed`, `owner_cannot_leave`, `owner_protected`, `snooze_limit_reached`,
        `forbidden`).
  - [ ] `Idempotency-Key` en todas las escrituras: crear dos veces con la misma clave no duplica;
        resolver dos veces no escribe dos veces.
  - [ ] `job_tick` dos veces en el mismo minuto = cero tomas, cero vencidas y cero avisos nuevos; si
        la transacción falla, nada cambia; 200 tomas × 3 personas se parten en ticks; `notices` con
        `notify: ["push"]`, `resource` sin notas; `routines.take` no se envía a quien tiene
        `alarm_mode = 'none'`.
  - [ ] `routines.courtesy` a cada otro participante con `courtesy_push = true` (nunca al actor; no se
        emite por posponer/cerrar/vencer/pausar); destinatario sin acceso descartado en la entrega;
        texto sin notas.
  - [ ] Las cuatro funciones de widget devuelven `{ value, label, detail, params }` por `user_id`,
        excluyen pausadas/finalizadas y no rompen el dashboard si fallan.
  - [ ] `pnpm check:openapi` en verde; `pnpm mcp:catalogue` y el snapshot con 8 tools;
        `mcp-contract.test.ts` en verde; `docs/mcp.md` con las 8 secciones `### \`routines_*\``.
  - [ ] `pnpm --filter @027apps/core test` y `pnpm --filter admin test` en verde.
  - Superficies: panel (los endpoints y el servicio que consumirá T06; sin UI aún) · Android (DTO de
    la API y contrato listos para T05) · PWA (consume la API en T06; sin UI aún) — las tres
    declaradas.

### T05 — App Android: snapshot local, alarmas, receptores, acciones, offline, UI, historial, compartir y widget

- **ID:** `sprint-30-task-05` · **Estado:** `test` · **Depende de:** T04.
- **Objetivo:** la app nativa de Rutinas con alarma local fiable, interfaz completa y todo lo que
  el propietario decidió para Android (D2, D5, D6, D7, D9, D11).
- **Alcance:**
  - **Datos**: `RoutineDtos`, cliente API `/api/v1/routines`, snapshot local privado (rutinas,
    horas, participantes, preferencias, estados personales, tomas del día), sincronización al abrir
    y con `WorkManager` (≥ 15 min), cola offline de acciones con `marked_at` + `Idempotency-Key`.
  - **Alarmas**: cálculo con `java.time` en la `tz` de la rutina (tabla DST de T03), cola local de
    48 h, `AlarmManager.setExactAndAllowWhileIdle`, alarma siguiente, reprogramación en
    `BOOT_COMPLETED`, `MY_PACKAGE_REPLACED`, `TIME_SET`, `TIMEZONE_CHANGED`, `DATE_CHANGED` y
    cambio de permiso de alarmas exactas; `RoutineAlarmReceiver`, `RoutineActionReceiver`,
    `RoutineRescheduleReceiver`.
  - **Aviso**: preferencia efectiva (`routine_participants.alarm_mode` → `default_alarm_mode`),
    canales fijos por sonido/vibración, `setFullScreenIntent` + `RoutineAlarmActivity`
    (`setShowWhenLocked`, `setTurnScreenOn`), notificación heads-up con acciones, `none` sin aviso;
    privacidad en pantalla bloqueada (genérico sin título/categoría/notas); `routines.take` FCM
    ignorado; `routines.courtesy` mostrado y cancelación local de la toma.
  - **Acciones**: Hecha / No hecha / Posponer 10 min (máx. 3, personal) / Cerrar aviso; estado
    optimista + reconciliación; `409 occurrence_closed` explicado; lugar para corregir con
    confirmación.
  - **Permisos**: detección y tarjeta con acceso a Ajustes para notificaciones, alarmas exactas y
    pantalla completa (§8.6).
  - **UI**: `RoutinesScreen` (Hoy / Rutinas, resumen, secciones Ahora / Más tarde / Hechas,
    vencidas), ficha y edición (horas múltiples, días, inicio, fin opcional, categoría, notas, aviso
    personal, sonido/vibración, participantes con selector de búsqueda), historial y correcciones,
    hojas inferiores y dock estándar, claro/oscuro, 9 idiomas, icono A1.
  - **Widget de portada** de la app: `routines.next_app` y `routines.today_app` en el dashboard
    (sin AppWidget nativo).
  - `versionName`/`versionCode` y entrada en `Changelog.kt` (español e inglés).
- **Archivos:** `apps/android/app/src/main/java/com/rferic/zero27apps/data/RoutineDtos.kt`,
  `.../ui/screens/RoutinesScreen.kt`, `RoutinesModel.kt`, `RoutinesAlarm*.kt` (receptores,
  scheduler, actividad de alarma), `.../ui/routines/*`, `.../data/` (snapshot/cola),
  `.../widget/*` (dashboard si aplica), `AndroidManifest.xml` (receptores y permisos
  `SCHEDULE_EXACT_ALARM`, `POST_NOTIFICATIONS`, `USE_FULL_SCREEN_INTENT`, `RECEIVE_BOOT_COMPLETED`),
  recursos (`strings.xml` en los 9 idiomas, `Changelog.kt`), tests JVM/unitarios y de receptor,
  `apps/android/app/build.gradle.kts` (versión).
- **Criterios de hecho:**
  - [ ] `./gradlew :app:testDebugUnitTest` en verde, con `scheduledInstant` kotlinés pasando la
        misma tabla DST que TS, cola y reprogramación, canales, decisión de aviso por preferencia,
        acciones del receptor sin abrir la app y cola offline.
  - [ ] `ChangelogTest` en verde con la versión en curso y su entrada en español e inglés.
  - [ ] En dispositivo físico o emulador: alarma a su hora con pantalla bloqueada (pantalla completa
        cuando hay permiso), notificación con acciones, posponer hasta el tope, vencida a los
        60 min, pausa/reanudación, edición, compartir con dos cuentas, historial/corrección.
  - [ ] Modo avión: la alarma suena igual; marcar offline y sincronizar deja `done` con actor
        correcto (o explicación si otra persona la cerró); reinicio del teléfono y cambio de
        hora/zona reprograman.
  - [ ] Permisos denegados: la lista sigue funcionando y la tarjeta explica qué se pierde con botón
        a Ajustes; alarmas exactas denegadas → alarma inexacta avisada; pantalla completa denegada
        → heads-up.
  - [ ] Con privacidad activa, la notificación y la pantalla de alarma muestran texto genérico.
  - [ ] `routines.take` FCM no genera notificación en Android; `routines.courtesy` sí, y cancela la
        alarma local de la toma.
  - Superficies: Android (completa) · panel (sin cambio: widget de panel en T06) · PWA (sin cambio:
        T06).

### T06 — Panel y PWA: listas, marcar, editar, compartir, widget y push web

- **ID:** `sprint-30-task-06` · **Estado:** `test` · **Depende de:** T04 (y T01 para los
  iconos).
- **Objetivo:** las superficies web del módulo: panel (Hoy, Todas, Detalle/edición con historial,
  Ajustes, widget) y PWA (`/app/routines` y `/app/routines/[id]`, widget, push web), con la misma
  experiencia que el mockup y la misma validación que la API.
- **Alcance:**
  - **Panel**: páginas `packages/routines/admin/today/page.tsx` y `admin/all/page.tsx` con
    envoltorios y acciones de servidor; listas de hoy con secciones y progreso, tarjetas con chip de
    categoría (icono de la paleta), marcar Hecha/No hecha, posponer, cerrar aviso, confirmación de
    corrección con nota opcional, historial; alta/edición en hoja/modal con horas múltiples, días,
    inicio, fin opcional, categoría, notas, aviso por defecto, sonido/vibración, mi preferencia y
    mi push de cortesía; participantes con selector de búsqueda (solo creador); ajustes del módulo
    en `/panel/routines/settings`; widgets `routines.next` y `routines.pending`.
  - **PWA**: `/app/routines` (Hoy / Rutinas, mismas acciones, widget de portada de la app) y
    `/app/routines/[id]` (ficha, participantes, historial); `routines.take` en el handler `push` y
    `notificationclick` → `/app/routines` del día (`apps/admin/src/lib/pwa/push.ts`); aviso de
    permisos de push web explicando que es *best-effort*; `routines.courtesy` como cualquier push.
  - `manifest.json`: `admin_pages`, `admin_screens`, `app_actions` (una vez existen las
    páginas/screens).
  - Textos nuevos en el catálogo i18n (`pnpm i18n:scan`, traducir en los 9, `pnpm i18n:check`);
    claro/oscuro con tokens semánticos; dock estándar de acciones; accesibilidad (roles, foco,
    `aria-label`).
- **Archivos:** `packages/routines/admin/{today,all}/page.tsx` y componentes presentacionales del
  paquete; `apps/admin/src/components/routines/*` (envoltorios y acciones `"use server"`);
  `apps/admin/src/app/app/routines/**`; `apps/admin/src/lib/pwa/push.ts` y su test;
  `apps/admin/src/app/app/sw.js/route.ts` si hace falta; `apps/admin/src/lib/landing-content.ts` no
  (T07); `packages/routines/manifest.json`; `packages/i18n/catalog.en.json` y
  `packages/i18n/locales/*.json`; tests de página y componentes.
- **Criterios de hecho:**
  - [ ] Cada ruta del panel y de la PWA abre con sesión; un usuario sin acceso al módulo no la ve;
        un admin no ve rutinas ajenas; un no participante recibe 404; un participante que no es
        creador no ve los controles de añadir/quitar participantes.
  - [ ] Marcar Hecha / No hecha, posponer y cerrar aviso desde el panel y la PWA (mismos casos de
        uso que la API); doble marcado muestra quién la cerró; corregir una toma pide confirmación y
        guarda la nota.
  - [ ] Alta/edición valida igual que la API (1..12 horas, días no vacío, `endDate >= startDate`,
        categoría) y reproyecta (las tomas resueltas de hoy no cambian).
  - [ ] El widget del panel y el de la app/PWA muestran próxima rutina y pendientes de hoy con
        datos del llamante y enlazan a `/panel/routines` y `/app/routines`.
  - [ ] Push web: el `notificationclick` de `routines.take` abre la rutina del día; sin permiso o
        sin suscripción no se envía; la PWA no promete alarma ni puntualidad (texto revisado).
  - [ ] `pnpm --filter admin test`, `pnpm tsc`, `pnpm lint`, `pnpm i18n:check` y
        `pnpm --filter admin build` en verde.
  - Superficies: panel (Hoy, Todas, Detalle, Ajustes, widget) · Android (sin cambio: T05) · PWA
        (listas, detalle, widget, push web) — las tres declaradas.

### T07 — Branding (logo A1 ámbar), i18n, demo, landing y docs

- **ID:** `sprint-30-task-07` · **Estado:** `test` · **Depende de:** T04–T06.
- **Objetivo:** que el módulo se presente bien en la instancia y en la web pública: logo e icono
  definitivos (A1 ámbar), los nueve idiomas revisados y completos, demo idempotente, landing con
  Rutinas en su estado real, y la documentación del paquete y de `docs/ai/landing.md` al día.
- **Alcance:**
  - **Branding**: `packages/routines/assets/icon.svg` (A1: anillo macizo, flecha y check) y
    `assets/logo.svg` si aplica; `ModuleLogo` del panel lo pinta teñido con `amber`; el icono de
    la app Android es el A1; sin hex libre (tokens semánticos).
  - **i18n**: catálogo bilingüe revisado en los 9 idiomas (etiquetas de categorías, estados,
    textos de notificación de §8.5, pantallas, permisos, historial, errores); `pnpm i18n:scan` y
    `pnpm i18n:check`; cadenas Android en los 9 idiomas.
  - **Demo** (migración `1.1.0` + `manifest.demo`): `seed_demo(ids)`/`clear_demo()` con rutinas
    neutras en inglés (medicación 2 tomas, bebé, hogar) compartidas entre Ana/Luis/Marta, algunas
    tomas hechas vencidas y pendientes, historial con una corrección; idempotente y
    `clear_demo` borra solo lo suyo; prueba en `packages/db-tests/src/demo`.
  - **Landing**: `docs/ai/landing.md` (catálogo 2026-12-28, Rutinas en `planned`/`in-development`
    hasta que esté `available`; nunca se anuncia la alarma en la PWA ni el widget nativo); ficha
    en `apps/admin/src/lib/landing-content.ts` con 3–5 características reales; capturas reales de
    emulador y panel en `apps/admin/public/showcase/` cuando el módulo pase a `available`;
    `pnpm check:landing`.
  - **Docs**: `packages/routines/README.md`, `docs/{api,mcp,settings,events}.md` revisados contra
    el código; `docs/ai/landing.md`; el README del sprint con el cierre y el PR.
  - **MCP/OpenAPI**: snapshot al día; `docs/mcp.md` con las 8 tools; `docs/api/openapi.json`
    regenerado.
- **Archivos:** `packages/routines/assets/*`, `packages/routines/locales/*.json`,
  `packages/routines/sql/002-demo*.sql`, `packages/routines/manifest.json` (versión `1.1.0` +
  `demo`), `packages/i18n/catalog.en.json`, `packages/i18n/locales/*.json`, `docs/ai/landing.md`,
  `apps/admin/src/lib/landing-content.ts`, `apps/admin/public/showcase/*`,
  `docs/mockups/showcase/*`, `packages/routines/README.md`, `packages/routines/docs/*`,
  `packages/db-tests/src/demo/*`, `docs/mcp/catalogue.snapshot.json`.
- **Criterios de hecho:**
  - [ ] Logo/icono A1 ámbar visible en la ficha del panel, el listado de módulos, el dock de Android
        y la landing; `pnpm check:landing` en verde.
  - [ ] Los 9 idiomas completos y sin huecos (`pnpm i18n:check`), con la revisión anotada.
  - [ ] Demo `1.1.0` instala, siembra, es idempotente y borra solo lo suyo; el `down` es limpio.
  - [ ] La landing solo afirma lo entregado; Rutinas no se presenta `available` hasta que lo esté
        y no promete alarma en la PWA, widget nativo Android ni recurrencia fuera de la semana.
  - [ ] `packages/routines/docs/mcp.md` y el snapshot con 8 tools; `docs/api/openapi.json` al día.
  - [ ] `pnpm lint && pnpm tsc && pnpm test` en verde.
  - Superficies: panel (logo/ficha/capturas) · Android (icono A1, cadenas) · PWA (cadenas).

**Nota de estado (T07):** la implementación y los docs de T07 están entregados
y en estado `test` (no `finalizada`, porque dependen de T08). Entregado:
branding A1 ámbar (`assets/icon.svg` + icono de paleta `routines-cycle`, sin
hex libre); i18n en 9 idiomas revisada (`pnpm i18n:check` verde), con la
**revisión nativa pendiente** en T08; demo `1.1.0` (`seed_demo`/`clear_demo` en
el manifest, idempotente, `clear_demo` borra solo lo suyo por títulos exactos
en cascada) con su prueba en `packages/db-tests/src/demo`; retirada la marca
`027apps.devOnly` y subido el manifest a `1.1.0` con la migración de demo; la
ficha de landing queda en `in-development` (no `available`) con 3–5
características reales, el logo A1 ámbar y aviso «In development», **sin
capturas ni maquetas**, y sin prometer alarma en la PWA, widget nativo Android
ni recurrencia fuera de la semana; `docs/ai/landing.md` y los docs del paquete
(`README.md`, `docs/{api,mcp,settings,events}.md`) revisados contra el código.

Pendiente de T08 (no bloqueado en T07): QA/E2E, prueba en dispositivo físico
Android, auditoría de seguridad por agente distinto; capturas reales de
emulador y panel y el paso de la ficha a `available` cuando T08 cierre. Hasta
entonces, **ninguna tarea se marca `finalizada`**. En T08 se tomaron ya las
capturas reales (Android y panel) y se guardaron en el showcase; la auditoría
se mergeó en #656 y solo queda pendiente la prueba física para activar la
ficha.

### T08 — QA/E2E, prueba en dispositivo físico, auditoría de seguridad y cierre

- **ID:** `sprint-30-task-08` · **Estado:** `test` · **Depende de:** T05–T07.
- **Objetivo:** la puerta final: pruebas end-to-end y de regresión, prueba real en un dispositivo
  Android, auditoría de seguridad/QA por un agente distinto del autor, verificación local y cierre
  del sprint con la evidencia.
- **Alcance:**
  - **E2E y QA**: recorrido completo en panel, PWA y Android; matriz de estados y acciones; casos
    límite de §15 (DST, teléfono apagado, offline, doble marcado, compartidas, permisos, borrado de
    cuenta, pausa, corrección, tope de avisos, desinstalación); pruebas de regresión nuevas para
    cada fallo encontrado.
  - **Dispositivo físico Android**: crear rutina con dos horas, alarma exacta con el teléfono
    bloqueado (pantalla completa), acciones desde notificación, posponer 3 veces y tope, vencida a
    los 60 min, rutina compartida entre dos cuentas (marcar en una, ver y recibir cortesía en la
    otra), pausa/reanudar, historial y corrección, modo avión + marca + sincronización, reinicio,
    cambio de hora/zona, permiso denegado y recuperación, privacidad activa; resultado anotado en
    el README del sprint y `Changelog.kt`.
  - **Auditoría de seguridad/QA** (agente distinto): informe `security-audit.md` en este
    directorio; superficies de ataque: autorización de pertenencia en cada endpoint y tool,
    `authenticated` contra las tablas (RLS service-only), inyección, fuga de notas en push,
    privacidad en pantalla bloqueada, idempotencia, carreras de doble marcado, rate limits,
    borrado en cascada, `Idempotency-Key` reutilizada, `marked_at` falsificable (ventana), abuso
    de `snooze`, desinstalación, y accesos de administración al panel; hallazgos altos bloquean.
  - **Verificación local**: `scripts/verify-local.sh` ejecutado y salida leída; `pnpm lint &&
    pnpm tsc && pnpm test`, `pnpm --filter admin build`, `./gradlew :app:testDebugUnitTest`;
    `pnpm check:openapi`, `pnpm i18n:check`, `pnpm check:landing`, `pnpm mcp:catalogue` y
    `pnpm icons:check`.
  - **Cierre**: README del sprint con el estado final y la evidencia por tarea; fila del sprint 30
    en `docs/tasks/README.md`; PR del sprint contra `staging` con el detalle.
- **Archivos:** `docs/tasks/sprint-30-routines/security-audit.md`, README del sprint (cierre),
  `docs/tasks/README.md`, pruebas nuevas de regresión en `packages/*`, `apps/admin` y
  `apps/android`, `scripts/verify-local.sh` si amplía cobertura, `Changelog.kt` y versión Android.
- **Criterios de hecho:**
  - [ ] Matriz de §15 ejecutada y anotada; cada fallo con su prueba de regresión en verde.
  - [ ] Prueba en dispositivo físico Android completada con evidencia (fecha, versión, qué se vio).
  - [ ] Informe de auditoría en `security-audit.md` sin hallazgos críticos, altos ni medios
        abiertos; los cerrados con su prueba.
  - [ ] `scripts/verify-local.sh` ejecutado y leído; todas las puertas en verde.
  - [ ] README con el cierre y fila 30 actualizada; PR del sprint contra `staging` en draft hasta
        la orden del usuario.
  - Superficies: panel, Android y PWA verificadas; i18n en los 9 idiomas; contrato/OpenAPI;
        landing revisada — checklist de paridad completo.

**Nota de estado (T08):** QA/E2E, verificación local, capturas reales y cierre documental
ejecutados en la rama `sprint-30-t08-qa-closing` (PR contra `sprint/30-routines`). Estado `test`, no
`finalizada`: falta la **prueba manual en un dispositivo físico Android** (lista de comprobación
más abajo). La auditoría de seguridad/QA del agente distinto ya está mergeada en
`docs/tasks/sprint-30-routines/security-audit.md` (#656). Evidencia:

- **E2E de navegador** (`apps/admin/e2e/routines.spec.ts`, Playwright contra el panel y la PWA
  reales): alta con dos horas y participante compartido, marcar hecha, corrección auditada con
  nota, pausa y borrado en el panel; la PWA recibe la rutina compartida, la marca el miembro, el
  creador ve quién la cerró, un miembro crea su propia rutina desde `/app/routines/new` y un
  usuario sin concesión ve el estado de módulo no disponible (la API responde 403). 5/5 en verde.
- **Regresiones nuevas (fallo primero → verde):**
  - `ModuleStatus.kt` de Android mostraba `{title}` literal en la fila Rutinas de Módulos al no
    tener rama propia; prueba `ModuleStatusTest` «Routines shows the next routine title instead of
    a raw placeholder».
  - La ficha de rutina en Android (`RoutinesForm.kt`) no tenía `verticalScroll`: el formulario se
    recortaba en el alto del sheet y no se llegaba a notas, aviso, participantes ni historial;
    prueba `RoutinesScreenTest` «the routine sheet scrolls down to the alarm, participants and
    history sections».
  - La pantalla de alarma Android usaba el acento global y la letra «R» en vez del icono A1
    ámbar; ahora usa `ModuleTheme("amber")` y `AppIcon("routines-cycle")`.
  - Android R18: `RoutineSync.perform` no limpiaba la cola/snapshot al cambiar de cuenta ni
    `signOut`/cambio de instancia cancelaba alarmas y snapshot; se añadieron
    `RoutineSync.forUser`, `RoutineSync.clear` y `RoutineSnapshotStore.clear`, con pruebas en
    `RoutineOfflineQueueTest`, y se llama desde `AppViewModel.endSession` y `changeInstance`.
  - `job_tick()` materializaba tomas de rutinas huérfanas (sin participantes con `user_id`), en
    contra de R14; se añadió la condición `exists` en `sql/001-init.sql` (digest del manifest al
    día) y una prueba en `packages/db-tests/src/routines/service.test.ts`; también cubre el
    `on delete set null` de participantes e historial al borrar cuentas.
  - `job_tick()` no reenvía avisos retroactivos a un participante añadido después de notificar la
    toma (R6); prueba nueva en `packages/db-tests/src/routines/jobs.test.ts`.
  - Demo: `seedDemo` no concedía acceso a los módulos a las cuentas demo (Ana, Luis y Marta no
    podían abrir Rutinas ni el resto), y `clearDemo` dejaba `user_modules.granted_by` apuntando a
    perfiles borrados; ahora siembra la categoría «Demo family» con los módulos activos y
    materializa las concesiones, y las borra antes de los perfiles. Prueba de regresión en
    `packages/db-tests/src/demo/service.test.ts` (el resto de esa suite sobre la instancia local
    poblada falla por los módulos activos del propietario, como documenta
    `docs/flows/pre-delivery-verification.md`; en CI con base limpia pasa).
  - `scripts/verify-local.sh`: los greps de error de página daban falso positivo con cadenas de
    traducción que contienen «does not exist» (todas las páginas del panel fallaban) y el catálogo
    de Finanzas ya tiene 69 hojas, no 60. Corregido; se añadió el camino feliz de Rutinas
    (instalar/activar si falta, crear con dos horas, idempotencia de `Idempotency-Key`, hoy,
    resolver, 409 de doble marcado, posponer, cerrar aviso, historial, pausa, reanudar y borrar) y
    limpieza de sus restos. Salida real: todas las comprobaciones en verde.
- **Verificación local (salida leída):** `scripts/verify-local.sh` en verde contra
  `http://127.0.0.1:3003`; `pnpm check:openapi`, `pnpm i18n:check`, `pnpm check:landing`,
  `pnpm mcp:catalogue:check` y `pnpm icons:check` en verde; `pnpm --filter @027apps/core test`
  1235/1235; `pnpm --filter @027apps/routines test` 151/151; `pnpm --filter db-tests exec vitest
  run src/routines src/demo/routines.test.ts` en verde (más la prueba nueva de demo aislada);
  `pnpm --filter admin build` y `./gradlew :app:testDebugUnitTest` (194 ficheros, 1330 tests;
  más `assembleDebug`) en verde; `pnpm lint` (0 errores, 21 avisos) y `pnpm tsc` en verde. `pnpm test`: todos los paquetes
  y `apps/admin` en verde (core 1235/1235, routines 151/151, admin 3816/3816, etc.); la suite
  global de `packages/db-tests` da 623/651 (28 fallos en 14 ficheros) en esta instancia local
  poblada por datos/módulos activos preexistentes y por variables de Supabase de pruebas no
  definidas (`supabaseUrl is required`, `SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are not set`),
  como avisa `docs/flows/pre-delivery-verification.md`; `src/routines` (17/17) y
  `src/demo/routines.test.ts` pasan, y la prueba nueva de demo pasa aislada. No es un fallo de
  Rutinas. Android se queda en `0.27.46` (2746) y la entrada de `Changelog.kt` en los nueve
  idiomas fusiona las notas de QA con las de la auditoría (#656).
- **Capturas reales** (inglés, datos neutros de demo, claro y oscuro): Android en emulador Pixel 6
  (`admin21`, 1080×2400) `routines-today`, `routines-detail`, `routines-form` y `routines-alarm`
  (alarma a pantalla completa real disparada por `AlarmManager` con la app en segundo plano y
  pantalla apagada); panel en 1440×900 `panel-routines-today`, `panel-routines-detail` y
  `panel-routines-form`. Originales en `docs/mockups/showcase/` y copias cuantizadas en
  `apps/admin/public/showcase/`. La landing sigue `in-development` (sin bloque `showcase`) hasta
  que se complete la prueba física; las imágenes ya están listas para activarla.
- **Dispositivo físico Android — pendiente de verificación por el propietario.** Lista de
  comprobación manual (marcar al hacerla en teléfono real, con la versión publicada):
  - [ ] Crear una rutina con dos horas y días; se ve en Hoy y en Rutinas.
  - [ ] Alarma exacta con el teléfono bloqueado: pantalla completa tipo alarma (con permiso) y
        notificación/heads-up si se deniega pantalla completa.
  - [ ] Acciones desde la notificación/alarma sin abrir la app: Hecha, No hecha, Posponer 10 min
        (tres veces, la cuarta deshabilitada con tope) y Cerrar aviso (queda pendiente).
  - [ ] A los 60 min sin atender la toma pasa a vencida (`missed`).
  - [ ] Rutina compartida entre dos cuentas: marcar en una, ver quién la marcó en la otra y
        recibir/omitir el push de cortesía según preferencia.
  - [ ] Pausa/reanudación conserva lo resuelto y no crea tomas pasadas de hoy.
  - [ ] Historial y corrección con confirmación y nota quedan auditados.
  - [ ] Modo avión: la alarma suena; marcar sin red y sincronizar deja el estado y el actor
        correctos (o explica el 409 si otra persona la cerró).
  - [ ] Reinicio del teléfono: se reprogaman las alarmas.
  - [ ] Cambio de hora/zona: se reprogaman (la rutina conserva su `tz`).
  - [ ] Permiso denegado (notificaciones/alarmas exactas/pantalla completa): la lista sigue
        funcionando, la tarjeta explica qué se pierde y el botón lleva a Ajustes.
  - [ ] Privacidad activa: la notificación y la pantalla de alarma muestran texto genérico sin
        título, categoría ni notas.
- **Auditoría de seguridad/QA:** `docs/tasks/sprint-30-routines/security-audit.md` ya está
  mergeada en `sprint/30-routines` (#656), sin hallazgos altos ni medios abiertos: cerró R18 en
  Android y el cursor de historial; los dos bajos diferidos restantes (R17, recuperación de avisos
  tras el tope de 400, y `snooze`/`dismiss` en fechas pasadas) siguen documentados como pendientes
  de un sprint posterior. El bajo de la rutina huérfana (R14) queda cubierto por el arreglo de esta
  rama. En este rebase la R18 de la auditoría y la de esta rama se fusionaron en una sola API
  (`RoutineSync.forUser`/`RoutineSyncWorker.clear` + `RoutineSnapshotStore.clear`), con sus tests.
- **Landing:** se mantiene `in-development` (no se anuncia `available`) hasta que el propietario
  complete la prueba física; `docs/ai/landing.md` y los README de showcase recogen las capturas ya
  tomadas.

## Reglas del sprint

- **Módulo independiente.** Cero `requires` a otro módulo y cero lecturas del esquema de otro
  módulo. Dates se queda solo con eventos: no hay proyección de rutinas ni puerto con Dates.
- **Motor propio.** Las ocurrencias, estados, vencimiento y avisos de Rutinas viven en el módulo;
  ni Dates ni NotNow se tocan para esto.
- **La toma es global; lo personal es personal.** El estado (`pending`/`done`/`skipped`/`missed`) y su
  actor son de la rutina; posponer y cerrar aviso son de la persona y no cambian la toma.
- **Toda lectura filtra por pertenencia y la RLS es service-only.** El servicio es el único lector
  y escritor; el panel lee con el llamante, no con permisos de administración.
- **Nada de carreras silenciosas.** Un doble marcado tiene un ganador y un `409` con el estado del
  ganador; resolver dos veces la misma transición no escribe dos veces.
- **Vencida la marca el job, no la lectura.** Las lecturas proyectan; el `tick` (5 min) materializa,
  vence y notifica una sola vez.
- **Avisos sin notas.** Ni `routines.take` ni `routines.courtesy` llevan notas en el push; la
  pantalla bloqueada muestra texto genérico si la privacidad está activa.
- **«Routines» no se traduce**; las etiquetas de tipo de notificación sí, en las tres superficies de
  silencio y en los nueve idiomas.
- **Tres superficies y nueve idiomas** en cada tarea: panel, Android y PWA, con su checklist de
  paridad. Olvidar un cliente es un defecto, no una decisión.
- **La paleta compartida es de todos.** Ningún módulo nuevo define una lista de iconos de categoría
  fuera de `packages/core/src/icons/registry.json`; `pnpm icons:check` lo impide.
- **TDD y puertas.** Test primero (rojo → verde → refactor), zod en los bordes, `pnpm check:openapi`,
  `pnpm i18n:check`, `pnpm check:landing`, `pnpm mcp:catalogue`, `pnpm icons:check` y
  `scripts/verify-local.sh`.
- **Auditoría por un agente distinto** del autor; hallazgos críticos/altos bloquean el cierre.
- **Doc y landing al día en el mismo PR** que la implementación; sin eso la tarea no está
  `finalizada`.

## Antes de arrancar

1. Aprobación de la [spec](spec.md) por el propietario (las decisiones de producto ya están
   cerradas; se aprueba el documento y las decisiones técnicas del orquestador).
2. Confirmar el **mockup aprobado** y que su campo «Para» y sus etiquetas de rol quedan derogados
   (DT1).
3. Crear la rama `sprint/30-routines` desde `staging` cuando se arranque la implementación (este
   PR solo añade la documentación).
