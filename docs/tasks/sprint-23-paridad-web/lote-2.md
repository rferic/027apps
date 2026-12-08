# Lote 2 — NotNow utilizable desde `/app`

**Fecha:** 2026-12-08 · **Rama:** `sprint/23-lote-2-notnow` · **Referencia:** `TodoGroupScreen.kt`,
`TodoModuleScreen.kt`, `TodoTaskSheet.kt`, `TodoTaskCard.kt` y `TodoMyTasksScreen.kt` de la app Android.

Cierra las altas 06–09 de NotNow de la [auditoría de paridad](../../qa/parity-audit-2026-12-08.md)
—ajustes de lista, powers, crear tarea completa y ciclo de la tarea— y los bajos de su área.

## Superficies

| Superficie | Cambio |
|---|---|
| Panel (`/panel`) | No cambia. El lote es el cliente web (`/app`); la administración de NotNow del panel sigue donde estaba. |
| App Android | No cambia. Es la referencia de comportamiento (ajustes de lista, powers, titular y rango, reclamar/soltar/borrar, «mostrar finalizadas», emoji y contador de peticiones). |
| PWA (`/app`) | Ajustes de lista con miembros, renombrar, power y periodo, salir y borrar; power al crear la lista y puntuar 1–5 al editar; crear tarea con titular, power, «mantener el mismo titular» y rango del periodo; reclamar, soltar, borrar con confirmación y «mostrar finalizadas»; emoji en tarea y lista; volver al grupo de origen; contador de peticiones en el grupo; sin chip «Yours» en Mis tareas. |
| i18n (9 idiomas) | 20 cadenas nuevas en `ca, de, es, eu, fr, gl, it, pt` y `catalog.en.json`. |
| Contrato/OpenAPI | No cambia. La web llama los mismos casos de uso que `/api/v1` en servidor; no se tocó el contrato. |
| Landing | No cambia. NotNow ya estaba `available` y no cambia de estado. |

## Qué se hizo

- **06 Ajustes de lista.** Ruta nueva `/app/todo/groups/[id]/settings`. El dueño renombra con emoji,
  enciende o apaga el power y elige su periodo; todos leen los miembros, el dueño añade por búsqueda
  de nombre (mínimo dos letras, como el dominio) y quita a quien no es dueño; el dueño borra la lista
  y cualquier otro sale de ella. Borrar y salir piden confirmación y vuelven a `/app/todo`. Cada
  mutación es una acción de servidor con `requireAppSession` y `appWriteBlock`; el dominio decide
  quién puede (no el navegador).
- **07 Powers.** Al crear una lista se puede activar el power y su temporada (sin power por defecto,
  como la app). La hoja de tarea pinta los cinco valores de power cuando la lista juega y los guarda
  al editar; completar la tarea ya reparte esos puntos, así que una familia solo-web puede jugar.
- **08 Crear tarea completa.** El formulario de alta lleva titular con paleta de emoji, notas,
  titular inicial (libre o una persona de la lista), power, recurrencia, «mantener el mismo titular»
  en periódicas y la fecha final del periodo; en las de una sola vez, planificación y vencimiento con
  su hora. La ficha de la tarea muestra el rango del periodo abierto junto a la recurrencia.
- **09 Ciclo de la tarea.** La lista del grupo reclama una tarea libre, completa o deshace la propia,
  pide la de otro, borra con confirmación lo que puede borrar (libre o propia) y alterna «mostrar
  finalizadas», que mantiene las hechas al final. La ficha ofrece soltar al titular y borrar con
  confirmación; al cerrar o borrar vuelve al grupo de la tarea, no a Mis tareas.
- **Bajos.** Mis tareas ya no pinta «Yours» en cada fila (la app no lo hace); tarea y lista tienen
  selector de emoji (la paleta es hermana del input, cada chip con nombre); la ficha vuelve al grupo
  de origen; y el grupo enseña el contador de peticiones entrantes en su icono de correo.

Todas las mutaciones pasan por `appWriteBlock` y por `requireAppSession`, y el navegador nunca llama
`/api/v1`.

## Verificación

Ejecutado y leído:

- `pnpm lint` — sin errores (solo avisos previos).
- `pnpm tsc` — todos los proyectos en verde.
- `pnpm --filter admin test` — 275 ficheros, 2047 tests.
- `pnpm --filter admin build` — compilado.
- `pnpm i18n:check` — 1503 cadenas, 9 idiomas, OK.
- `scripts/verify-local.sh` — instancia local, módulos, panel y API en verde.

Capturas a 390 × 844, claro y oscuro, sin scroll horizontal, en
[`docs/qa/sprint-23-lote-2/`](../../qa/sprint-23-lote-2/):

| Captura | Qué prueba |
|---|---|
| `01-todo-list-light` | La puerta de NotNow con lista y sin chip «Yours» en Mis tareas. |
| `02-new-list-power-light` | Alta de lista con emoji, power encendido y temporada. |
| `03-group-light` | Lista del grupo con correo contado, power, ajustes y «mostrar finalizadas». |
| `04-new-task-full-light` | Alta con titular, power, mantener titular y rango del periodo. |
| `05-task-detail-light` | Ficha con rango del periodo, soltar y borrar. |
| `06-delete-task-confirm-light` | Confirmación de borrado de tarea. |
| `07-group-done-light` | «Mostrar finalizadas» con las hechas al final. |
| `08-list-settings-light` | Ajustes: renombrar con emoji, power/periodo y miembros. |
| `09-member-search-light` | Búsqueda de personas para añadir. |
| `10-delete-list-confirm-light` | Confirmación de borrar la lista. |
| `11-group-dark` | La lista del grupo en oscuro. |
| `12-list-settings-dark` | Los ajustes en oscuro. |
| `13-my-tasks-no-yours-dark` | Mis tareas en oscuro, sin el chip «Yours». |

## Tests

| Tarea | Test |
|---|---|
| 06 | `src/app/app/todo/actions.test.ts` → alta/renombrado/borrado/salida y miembros; `groups/[id]/settings/page.test.tsx` → dueño y miembro, 404; `groups/[id]/page.test.tsx` → puertas y contador. |
| 07 | `actions.test.ts` → lista con power y temporada, power al editar; `task-form.test.tsx` → píldoras 1–5 solo con power. |
| 08 | `task-form.test.tsx` → titular, «mantener el mismo titular» y fechas de periódicas; `actions.test.ts` → titular/power/keep al crear. |
| 09 | `groups/[id]/page.test.tsx` → reclamar, borrar, «mostrar finalizadas»; `[id]/page.test.tsx` → soltar, borrar y vuelta al grupo. |
| Bajos | `my/page.test.tsx` → sin «Yours»; `task-form.test.tsx` y `list-create.test.tsx` → emoji; `[id]/page.test.tsx` → vuelta al grupo; `groups/[id]/page.test.tsx` → contador. |
