---
id: sprint-22-task-05
titulo: Inicio y módulos
area: web
estado: test 2026-12-07 · implementado y verificado; falta la comprobación en iPhone real (puerta de cierre)
spec: docs/superpowers/specs/2026-12-06-web-ios-pwa-design.md
plan: docs/superpowers/plans/2026-12-06-web-ios-pwa.md
fuente: docs/tasks/sprint-22-web-ios-pwa/README.md
---

**Objetivo:** que la primera pantalla diga lo mismo que la app Android: quién eres, qué módulos
tienes y qué hay pendiente.

**Ficheros:** `apps/admin/src/app/app/page.tsx` · `apps/admin/src/app/app/modules/page.tsx` ·
`apps/admin/src/components/app/home/` · `apps/admin/src/components/app/modules/`.

**Alcance:** perfil y saludo desde `/me`, tarjetas de resumen de `/me/dashboard` y rejilla de
`/me/modules` con apertura por clave. Los «widgets» del servidor se muestran como tarjetas, no como
widgets de iOS. Estado vacío cuando no hay módulos instalados.

**TDD:** sin módulos muestra el vacío y no una rejilla vacía; un módulo desactivado no aparece; una
clave desconocida devuelve 404 con estado legible.

**Hecho cuando:** con una cuenta real se ven los dos módulos y el orden que fija el panel.

**Estado (2026-12-07):** implementado en `d327fad6`. Inicio resuelve `/me`, `/me/dashboard?surface=app`
y `/me/modules?limit=100` en proceso, pinta el saludo del perfil, una tarjeta por widget de los
módulos activos y el FAB con la hoja de acciones (`add_expense` y `new_task`, traducidas). Módulos
pinta solo `state = active` en el orden del panel. `/app/<clave>` responde un 404 legible desde
`(tabs)/[module]` y `(tabs)/not-found.tsx`: OweNo y NotNow quedan así hasta las tareas 06 y 09, sin
pantallas intermedias.

Verificado: `pnpm lint` (0 errores, solo avisos previos), `pnpm tsc`, `pnpm --filter admin test`
(219 ficheros, 1613 tests), `pnpm --filter admin build` y `pnpm i18n:check` (1289 cadenas, 9
idiomas). Tests nuevos: vacío sin módulos y no rejilla vacía, módulo desactivado oculto, orden del
panel, 404 legible para una clave desconocida y FAB solo con acciones.

**Pendiente:** comprobación en un iPhone real de la composición a 390 px en claro y oscuro, la hoja
del FAB y los enlaces a OweNo/NotNow cuando sus pantallas existan. Puerta de cierre (tarea 13).

**Hallazgo del simulador (2026-12-07):** con la app en español, la tarjeta de NotNow mostraba
«Nothing pending» en inglés. El servidor manda una clave («Nothing pending», «With a date») y
`widget-cards.tsx` solo traducía la segunda; con tareas pendientes sin fecha se veía la primera en
inglés. Corregido en `fix(app): translate the todo widget detail key`, con test que fija las dos
claves y que un detalle desconocido pasa intacto.

**Queda anotado, no corregido:** el SQL del widget manda `Nothing pending` aunque haya tareas
pendientes sin fecha (contradice el número que enseña al lado). Es servidor y afecta también a la
app Android; va al backlog.
