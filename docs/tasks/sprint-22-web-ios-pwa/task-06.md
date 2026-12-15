---
id: sprint-22-task-06
titulo: OweNo — grupos y detalle
area: web
estado: finalizada 2026-12-07 · excepción: verificado en simulador de iOS, no en iPhone físico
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

**Decisión (2026-12-07): sin websocket en el navegador, pero con SSE en la tarea 14.** El realtime
de Supabase exige el token de sesión en JavaScript, y el cliente web se construyó justo al revés: la
sesión es una cookie HttpOnly y el servidor resuelve todo. El propietario aprobó un canal SSE propio
para el vivo. Mientras la 14 llega, esta pantalla revalida al volver el foco y después de cada
mutación, así que el dato nunca está rancio por más de un toque.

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
participantes marcados. La edición queda para cualquier miembro activo del grupo (actualizado
2026-12-15; antes, autor o creador); gastos y pagos se editan en su formulario correspondiente.

Tests nuevos: vacío sin listas; balance cero como «All settled» y nunca como `0,00`; color por signo;
pagador por defecto; formato de moneda y fecha por idioma; sin sesión no se llega; 404 de id inválido
o grupo no legible; el alta llama al caso de uso y a `refresh()` (aparición sin recarga); y
`visibilitychange` revalida solo al volver a visible. Verificado: `pnpm lint` (0 errores, avisos
previos), `pnpm tsc`, `pnpm --filter admin test` (227 ficheros, 1677 tests), `pnpm --filter admin
build` (con `/app/owe-no` y `/app/owe-no/[id]` en la tabla de rutas) y `pnpm i18n:check` (1298
cadenas, 9 idiomas).

**Corrección (2026-12-07): reparto exacto al editar.** La primera entrega repartía a partes iguales
al guardar cualquier gasto, así que abrir y guardar un gasto importado de Splitwise cambiaba quién
debía qué sin que nadie lo pidiera. Ahora `isEqualSplit` compara el reparto guardado con el que
produce `splitEqual` (la misma regla del servidor): si coincide, el formulario abre en modo igual y
no manda importes; si no, abre en modo exacto con los importes reales precargados y los conserva si
el usuario no toca el reparto. El formulario permite cambiar a igual o editar los importes exactos, y
la acción rechaza un reparto exacto que no suma el total. Un pago (settlement) sigue sin ofrecer
edición y nunca se reparte.

Tests de la corrección: `isEqualSplit` reconoce el reparto igual del servidor (residuo incluido) y
rechaza un reparto importado; editar un gasto importado sin tocar importes envía las mismas
participaciones y `computeBalances` da el mismo balance antes y después; un reparto exacto cambiado
se respeta; un reparto que no suma se rechaza; un pago no muestra «Editar». Cadenas nuevas de esta
corrección: «Split equally», en los nueve idiomas.

**Pendiente:** comprobación en un iPhone real a 390 px (claro y oscuro, hoja de gasto, teclado y
`100dvh`) y auditoría de seguridad del DoD.

**Verificación del coordinador (2026-12-07):** 46 tests de OweNo (`lib/app`, componentes y ambas
rutas) ejecutados a mano en verde, `pnpm i18n:check` con 1298 cadenas en 9 idiomas. El reparto exacto
se conserva al editar y un reparto que no suma se rechaza en la acción, no solo en la UI.

**Nota de proceso:** los commits `a58ae547` y `9b4df527` mezclaron este código con documentación
porque el coordinador hizo `git add -A` mientras el worker escribía. El historial se reescribió sin
cambiar un byte del árbol: `0c0a36f2` (código) y `d343cd55` (docs). La lección: en un worktree con
un worker dentro, nunca se añade todo.
