---
id: sprint-22-task-10
titulo: NotNow — peticiones y powers
area: web
estado: test 2026-12-07 · implementado y verificado en local (45 tests nuevos); pendiente iPhone real y auditoría de seguridad
spec: docs/superpowers/specs/2026-12-06-web-ios-pwa-design.md
plan: docs/superpowers/plans/2026-12-06-web-ios-pwa.md
fuente: docs/tasks/sprint-22-web-ios-pwa/README.md
---

**Objetivo:** cerrar la paridad de NotNow: peticiones de tareas y el ciclo de powers y temporadas.

**Ficheros:** `apps/admin/src/app/app/(tabs)/todo/requests/` (bandeja) ·
`apps/admin/src/app/app/(tabs)/todo/groups/[id]/` (lista, `power/` y `seasons/`) ·
`apps/admin/src/app/app/todo/requests/actions.ts` · `apps/admin/src/app/app/todo/power/actions.ts` ·
`apps/admin/src/components/app/todo/requests/` · `apps/admin/src/components/app/todo/power/` ·
`apps/admin/src/lib/app/todo.ts`.

**Alcance:** crear petición, aceptar o rechazar con el estado visible para quien la pidió, powers
con su pantalla de resultados y temporadas con apertura y cierre.

**TDD:** aceptar una petición crea la tarea asignada; rechazarla no la crea y avisa; una temporada
cerrada no admite cambios; quien no es miembro no ve peticiones; el ranking de powers respeta el
orden del servidor.

**Hecho cuando:** el mismo ciclo hecho en la web y en la app produce los mismos estados y las mismas
notificaciones internas.

**Rutas, y por qué no son las del borrador.** El borrador nombraba `todo/[id]/requests` y
`todo/[id]/power`, pero en la 09 `todo/[id]` ya es una tarea. Un panel de lista propio
(`todo/groups/[id]`) evita que un id de lista y uno de tarea compartan segmento, y da la puerta que
faltaba: la bandeja es global (`todo/requests`) porque `listRequests` no se filtra por lista, y el
poder y las temporadas cuelgan de la lista, como en la app. Los cambios en lo entregado por la 09
son los imprescindibles: cada fila de lista enlaza a su panel, la cabecera lleva el correo con el
contador de pendientes y `todoDeps` lee también `todo.request_ttl_hours`, que es la segunda
dependencia que usa `/api/v1/todo`.

**Verificación local (2026-12-07):** `pnpm lint` (0 errores), `pnpm tsc`,
`pnpm --filter admin test` (240 ficheros, 1 759 tests), `pnpm --filter admin build` (las cuatro
rutas nuevas compilan) y `pnpm i18n:check` (1 365 cadenas × 9 idiomas). Commit `2d6510d2`; el
grueso de los ficheros viajó antes en `2348b294`, un commit de documentación de otra tarea que barrió
el árbol de trabajo compartido. Pendiente: comprobación en un iPhone real y auditoría de seguridad.

**Verificación del coordinador (2026-12-07):** 64 tests de NotNow (rutas, componentes y acciones)
ejecutados a mano en verde. Las peticiones, el ranking de powers y el cierre de temporada están
cableados a los casos de uso del módulo, no a HTTP desde el navegador.

**Historial:** `2348b294` volvió a barrer el código del worker (segundo aviso del mismo tipo: `git add
-A` en un worktree compartido). Se reescribió la cola sin cambiar un byte del árbol —verificado con
`git diff`— quedando `4e96ae70` (código) y `112fbdaf` (docs). Desde ahora, en este worktree solo se
añaden rutas explícitas.
