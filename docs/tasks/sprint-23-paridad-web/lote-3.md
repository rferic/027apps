# Lote 3 — Inicio, tarjeta de OweNo y las medias de la auditoría

**Fecha:** 2026-12-08 · **Rama:** `sprint/23-lote-3` · **Referencia:** `HomeScreen.kt`,
`AppRoot.kt` (el FAB y sus `app_actions`) y `TodoTaskCard.kt` de la app Android.

Cierra el último alta y las medias que la [auditoría de paridad](../../qa/parity-audit-2026-12-08.md)
dejó para el final: **Inicio nunca vacío**, el **FAB al formulario**, la **tarjeta de OweNo** completa
y las medias de OweNo, NotNow y Ajustes.

## Superficies

| Superficie | Cambio |
|---|---|
| Panel (`/panel`) | No cambia. El lote es el cliente web (`/app`); el panel ya tenía el total del mes y las búsquedas que aquí se recuperan. |
| App Android | No cambia. Es la referencia de comportamiento (respaldo de Inicio, FAB a la hoja de gasto o tarea, tarjeta de OweNo, chips de plan y vencimiento, confirmación al salir). |
| PWA (`/app`) | Inicio cae a la rejilla de módulos cuando ningún módulo aporta widget; las acciones del FAB abren el formulario correspondiente; la tarjeta de OweNo muestra saldos por divisa, grupos y última actividad; la actividad busca movimientos y enseña el total del mes; las tarjetas de tarea separan plan y vencimiento y pintan en rojo el vencido en la zona del grupo; y salir de la sesión pide confirmación. |
| i18n (9 idiomas) | 6 cadenas nuevas en `ca, de, es, eu, fr, gl, it, pt` y `catalog.en.json`: `Are you sure?`, `Due: {date}`, `This month: {amount}`, `Owed to you`, `You owe` y `Latest: {description}`. |
| Contrato/OpenAPI | No cambia. Todo se resuelve con casos de uso en servidor; el navegador no llama `/api/v1`. |
| Landing | No cambia. Ningún módulo cambia de estado. |

## Qué se hizo

- **10 · Inicio sin widgets.** `page.tsx` decide como `HomeScreen.kt`: sin módulos activos, el estado
  vacío; con widgets, la tarjeta de cada widget; **sin widgets pero con módulos, la rejilla de
  módulos** (`ModuleGrid`, icono, nombre y versión). El FAB sigue apareciendo mientras haya acciones,
  encima de la rejilla o de las tarjetas.
- **10 · FAB al formulario.** `actionHref` traduce la `screen` del manifest: `new_task` abre
  `/app/todo/new`; `owe_expense` y `owe_movement` abren `/app/owe-no?new=expense`. Una acción de una
  pantalla que la web todavía no tiene abre la raíz del módulo, nunca una ruta muerta.
- **10 · Tarjeta de OweNo.** `loadOweHomeSummary` lee los grupos activos (hasta seis, como el worker
  del widget) y el movimiento más reciente de cada uno; `oweHomeSummary` reparte los saldos por
  divisa (nunca se suman euros con libras) y elige la actividad más nueva por `occurred_on`. La
  tarjeta pinta lo que la app: lo que te deben y lo que debes (o el neto por divisa cuando hay más de
  una), los tres primeros grupos con su importe y «Latest: …» con su importe. El «+ Add» abre la
  hoja de gasto.
- **11 · Buscar movimientos.** Filtro local por descripción sobre la página cargada (y las que se
  añadieron con «cargar más»), como hace la actividad de la app; mientras hay búsqueda, «cargar más»
  se oculta. No hay petición al servidor ni `fetch` desde el navegador.
- **11 · Total del mes.** «This month: …» sale del `month_total` de `groupSummary`, el mismo número que
  pinta el panel y sirve `/api/v1/.../summary`: sumar la página de movimientos dejaría corto el mes
  de un grupo importado. Sólo aparece con movimientos, como en la app.
- **11 · Chips de plan y vencimiento.** Las tarjetas dejan de fundir plan y vencimiento en una línea:
  «Planned for …» y «Due: …» son chips propios, también en tareas periódicas si el dato existe.
- **11 · Vencimiento en rojo con la zona del grupo.** `isTaskOverdue` calcula el instante del
  vencimiento en la zona del grupo (día completo si no hay hora, como `coalesce(due_time, '24:00')`
  en SQL) y la tarjeta del grupo lo usa. «Mis tareas» abarca varias listas, así que —igual que
  `TodoMyTasksScreen.kt`, que usa la zona del teléfono— usa la zona del perfil.
- **11 · Confirmación al cerrar sesión.** La fila de Ajustes deja de ser un `form` que cierra la
  sesión al primer toque: abre la hoja de confirmación de la app («Sign out» / «Are you sure?»), y el
  botón destructivo de la hoja es el que envía la acción de servidor.

Todas las mutaciones pasan por las acciones de servidor ya existentes; el lote no añade escrituras
nuevas ni toca `/api/v1`.

## Medias que quedaron fuera (y por qué)

La auditoría lista más medias que las cinco de esta tarea. Estas **no** entran en el lote y no se
tocan; cada una tiene su motivo, no es un olvido:

| Media | Estado | Por qué |
|---|---|---|
| Recordatorio por flechas, contador y barra de progreso | Fuera | Es de NotNow en el grupo: no estaba en el encargo del lote 3, y el contador de pendientes ya se pinta en la cabecera de la lista. |
| Impacto personal por movimiento | Fuera | Requiere pintar el reparto por miembro en cada fila; el dato existe (`shares`), pero no estaba en el encargo. |
| Renombrar o archivar categorías | Fuera | Fuera del encargo; la hoja de gasto ya crea categorías y la gestión vive en ajustes del panel. |
| Revocar sin modo fantasma | Fuera | Fuera del encargo: el dominio decide `ghost` y la web ya lo usa al quitar un miembro. |
| Opt-in para importar duplicados | Fuera | Fuera del encargo; la importación ya precia duplicados con su hash. |

**Nada del lote se apañó con datos inventados.** Las cinco medias implementadas leen datos que ya
estaban en el servidor (`description` de los movimientos, `month_total` del resumen, `planned_on` /
`due_on` / `due_time` de la tarea, `name.currency` del grupo y `profiles.timezone`).

**Fuera de alcance, detectado al pasar:** el alta **05 «Resumen del grupo»** del README del sprint
(«total del mes, por categoría, pagado/consumido y 6 meses») sigue sin pestaña en `/app`: el lote 1
cerró las altas 01–04 y su documento no la reclama. El dato está listo en servidor
(`groupSummary`), pero es un alta, no una media, y no estaba en este encargo.

## Verificación

Ejecutado y leído:

- `pnpm lint` — 0 errores (22 avisos previos de `no-img-element` y otros).
- `pnpm tsc` — todos los proyectos en verde.
- `pnpm --filter admin test` — 280 ficheros, 2104 tests.
- `pnpm --filter admin build` — compilado.
- `pnpm i18n:check` — 1512 cadenas, 9 idiomas, OK.
- `scripts/verify-local.sh` — instancia local, módulos, panel y API en verde.

Navegador real a 390 px, claro y oscuro, sin scroll horizontal (medido en cada captura), con una
cuenta local temporal (borrada al terminar) y datos sembrados por la API real: un grupo con tres
gastos y una lista con cuatro tareas (una vencida ayer, una planificada y con vencimiento, una sólo
con plan, una sólo con vencimiento). Capturas en
[`docs/qa/sprint-23-lote-3/`](../../qa/sprint-23-lote-3/):

| Captura | Qué prueba |
|---|---|
| `01-home-oweno-card-light`, `10-home-oweno-card-dark` | La tarjeta de OweNo con «Owed to you» / «You owe», el grupo y «Latest: Supermercado», y el FAB. |
| `02-expense-picker-light`, `14-expense-picker-dark` | «Add expense» pide el grupo antes de abrir la hoja. |
| `03-expense-form-from-action-light` | Elegir el grupo abre su actividad con el formulario de gasto ya abierto. |
| `04-activity-month-search-light`, `11-activity-month-search-dark` | «This month: €111.35» (los tres gastos, no una página) y el buscador de movimientos. |
| `05-task-chips-overdue-light`, `12-task-chips-overdue-dark` | Plan y vencimiento como chips separados, y «Sacar la basura» con su vencimiento en rojo. |
| `06-my-tasks-chips-light` | Los mismos chips en «Mis tareas». |
| `07-sign-out-confirm-light`, `13-sign-out-confirm-dark` | Salir pide confirmación antes de cerrar la sesión. |
| `08-fab-actions-light` | La hoja del FAB con sus dos acciones. |
| `09-home-module-grid-light` | Sin widgets (los dos módulos con `dashboard_widgets` vacío en la instancia de pruebas), Inicio cae a la rejilla de módulos y el FAB sigue ahí. |

## Tests

| Punto | Test |
|---|---|
| Inicio sin widgets | `src/app/app/(tabs)/page.test.tsx` → «falls back to the module cards…»; `widget-cards.test.tsx` sigue cubriendo el widget genérico. |
| FAB al formulario | `src/lib/app/modules.test.ts` → «opens each action's own form and falls back to the module root». |
| Tarjeta de OweNo | `page.test.tsx` → «renders the server's dashboard summary on a module card» (la tarjeta con saldos y última actividad); `src/lib/app/owe-no.test.ts` → `oweHomeSummary` (divisas, actividad, vacío) y `loadOweHomeSummary` (sólo activos, un movimiento por grupo). |
| Buscar y total del mes | `movement-section.test.tsx` → «shows the server's month total…», «offers the movement search…», «hides Load more…»; `owe-no/[id]/page.test.tsx` → «shows the month total the server's summary reports…» y «has no month total while the group has no movement». |
| FAB a la hoja de gasto | `owe-no/page.test.tsx` → picker (sólo grupos activos, sin grupos, cerrado); `owe-no/[id]/page.test.tsx` → «opens the expense form…»; `movement-section.test.tsx` → «opens the expense form on arrival…». |
| Chips y vencimiento en rojo | `src/lib/app/todo-display.test.ts` → `plannedTag` / `dueTag` / `isTaskOverdue` (fin del día, zonas distintas, zona inválida, tarea hecha); `todo/groups/[id]/page.test.tsx` y `todo/my/page.test.tsx` → chips y tono. |
| Confirmación al salir | `settings/page.test.tsx` → la fila es un botón, no un `form`; `settings/sign-out.test.tsx` → la hoja pide confirmación y sólo su primario envía. |

## Pendiente

- Prueba en móvil y promoción a `staging` con el PR del sprint (puerta del README).
- El alta 05 (Resumen del grupo) sigue abierta: no está en lote 1 (cerró 01–04) ni en este lote.
