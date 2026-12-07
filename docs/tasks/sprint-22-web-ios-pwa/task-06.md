---
id: sprint-22-task-06
titulo: OweNo — grupos y detalle
area: web
estado: test 2026-12-07 · implementado; pendiente iPhone real y auditoría de seguridad
spec: docs/superpowers/specs/2026-12-06-web-ios-pwa-design.md
plan: docs/superpowers/plans/2026-12-06-web-ios-pwa.md
fuente: docs/tasks/sprint-22-web-ios-pwa/README.md
---

**Objetivo:** llevar a la web el corazón de OweNo: listas, movimientos y balances.

**Ficheros:** `apps/admin/src/app/app/owe-no/page.tsx` · `apps/admin/src/app/app/owe-no/[id]/page.tsx` ·
`apps/admin/src/app/app/owe-no/actions.ts` · `apps/admin/src/components/app/owe-no/`.

**Alcance:** listas con balance propio y color (te deben / debes / sin deudas); detalle con
movimientos, balance por miembro y saldo; alta y edición de gasto con pagador por defecto correcto;
realtime por grupo.

**Decisión (2026-12-07): sin websocket en el navegador en esta entrega.** El realtime de Supabase
exige el token de sesión en JavaScript, y el cliente web se construyó justo al revés: la sesión es
una cookie HttpOnly y el servidor resuelve todo. Las dos salidas honestas son un canal SSE propio o
abrir un cliente de Supabase en el navegador; ninguna es gratis. Mientras se decide, la pantalla
revalida al volver el foco y después de cada mutación, así que el dato nunca está rancio por más de
un toque. Queda anotado para el propietario, no escondido.

**TDD:** lista sin movimientos muestra «sin deudas» y no cero; el pagador por defecto es quien
registra; un gasto nuevo aparece sin recargar; el canal se cierra al salir del grupo.

**Hecho cuando:** dos dispositivos ven el mismo movimiento al instante y el balance cuadra con el
panel.

**Estado (2026-12-07):** implementado. Rutas reales `/app/owe-no` y `/app/owe-no/[id]` dentro del
grupo `(tabs)`: misma URL, barra inferior y guard de sesión, sin duplicar el cascarón. La lista
muestra el balance propio con color (`positive`/`negative`/`zero`) y el vacío explica que el primer
grupo se crea desde la app; el detalle lleva cabecera, tira de balance, pestañas Actividad y Saldos
(miembros y ajustes son la tarea 07) y alta/edición de gasto. El título conserva el emoji que ya
forme parte del nombre del grupo.

Datos por `oweDeps()` y los casos de uso del módulo (`listGroups`, `listMembers`, `listMovements`,
`balances`, `addMovement`, `updateMovement`); las mutaciones van por acciones de servidor con
`refresh()` y no hay `fetch` a `/api/v1` desde el navegador. Sin websocket, como fija esta tarea: al
volver el foco, `visibilitychange` llama a `router.refresh()`, y cada mutación revalida en su propia
respuesta. Importes con `Intl.NumberFormat` y fechas de calendario formateadas en UTC (ADR 0008); el
pagador por defecto es el miembro que registra y el alta reparte a partes iguales entre los
participantes marcados. La edición queda para el autor o el creador del grupo y solo para gastos (los
pagos no se editan desde esta pantalla).

Tests nuevos: vacío sin listas; balance cero como «All settled» y nunca como `0,00`; color por signo;
pagador por defecto; formato de moneda y fecha por idioma; sin sesión no se llega; 404 de id inválido
o grupo no legible; el alta llama al caso de uso y a `refresh()` (aparición sin recarga); y
`visibilitychange` revalida solo al volver a visible. Verificado: `pnpm lint` (0 errores, avisos
previos), `pnpm tsc`, `pnpm --filter admin test` (227 ficheros, 1664 tests), `pnpm --filter admin
build` (con `/app/owe-no` y `/app/owe-no/[id]` en la tabla de rutas) y `pnpm i18n:check` (1297
cadenas, 9 idiomas; 8 claves nuevas traducidas).

**Pendiente:** comprobación en un iPhone real a 390 px (claro y oscuro, hoja de gasto, teclado y
`100dvh`) y auditoría de seguridad del DoD. La edición de un gasto con reparto exacto importado lo
recalcula a partes iguales, que es el único reparto que ofrece esta entrega.
