# OweNo — reparto entre activos y acciones de miembro en `/app`

**Fecha:** 2026-12-08 · **Rama:** `sprint/23-owe-no-pendientes` · **Referencia:**
`apps/android/app/src/main/java/com/rferic/zero27apps/ui/screens/OweNoScreen.kt` (`ExpenseDialog`,
`MembersTab`, `LinkDialog`).

Cierra las dos últimas altas de OweNo de la
[auditoría de paridad](../../qa/parity-audit-2026-12-08.md):

1. **El reparto por defecto incluye miembros invitados**; la app usa solo los activos
   (`OweNoScreen.kt:2163`).
2. **Faltan bloquear/desbloquear, vincular y salir del grupo.**

## Superficies

| Superficie | Cambio |
|---|---|
| Panel (`/panel`) | No cambia. El panel ya tenía administración de miembros (bloquear, vincular, quitar) desde sprint 22 en `packages/owe-no/admin/groups/page.tsx`; esta tarea es el cliente web (`/app`). |
| App Android | No cambia. Es la referencia: `ExpenseDialog` filtra `state == "active"`; la hoja de cada miembro ofrece liquidar primero, vincular un nombre sin cuenta, bloquear/desbloquear, cancelar invitación o quitar, y «Salir del grupo» aparece a quien es miembro. |
| PWA (`/app`) | El gasto nuevo reparte solo entre miembros activos (pagador y casillas). La pestaña Miembros abre una hoja por miembro con las acciones de la app y ofrece «Salir del grupo» a cualquier miembro activo. |
| i18n (9 idiomas) | 12 cadenas nuevas en `ca, de, es, eu, fr, gl, it, pt` y `catalog.en.json`. |
| Contrato/OpenAPI | No cambia. La web llama los mismos casos de uso del dominio que sirven `/api/v1` (`blockMember`, `unblockMember`, `linkMemberAsCreator`, `leaveGroup`); no se añadió ni cambió ningún endpoint. |
| Landing | No cambia. OweNo ya estaba `available` y no cambia de estado. |

## Qué significa cada acción (y de dónde sale)

Se replicó el dominio y la app, sin inventar reglas nuevas:

- **Bloquear** (solo el creador, solo una cuenta registrada, activa y con saldo cero). El miembro
  deja el grupo (`state = 'removed'`) y se guarda el bloqueo: no puede volver a ser invitado
  (`member_blocked`). Sus gastos siguen en el historial y su fila permanece visible en Miembros
  marcada como «Bloqueado», que es por donde se levanta el bloqueo. **La web no deja añadir gastos
  con una cuenta bloqueada** porque no pertenece al grupo y no entra en el reparto; la app tampoco
  la ofrece.
- **Desbloquear** (solo el creador). Retira el bloqueo; la cuenta puede volver a ser invitada, pero
  no es miembro por sí sola: la fila desaparece de la lista hasta que se la invite de nuevo.
- **Vincular** (solo el creador). Une un nombre sin cuenta a una cuenta real manteniendo el id del
  miembro, así que **su saldo y su historial se quedan donde están** (D31). El dominio rechaza un
  nombre que ya tiene cuenta, una cuenta bloqueada y una cuenta que ya es miembro; por eso vincular
  **no duplica a nadie**. El buscador solo lista cuentas que todavía no son miembros.
- **Salir del grupo** (cualquier miembro activo). El dominio exige saldo cero, impide que se vaya el
  último miembro activo y, si sale el creador, traspasa el grupo a la siguiente cuenta activa; sin
  otra cuenta disponible, lo rechaza con «Add another account before leaving». **Tus gastos se
  quedan en el historial del grupo**; tu fila pasa a `left`, que es lo que la app hace.
- **Liquidar primero** aparece en la hoja de un miembro con saldo pendiente y lleva al plan de
  liquidación.

## Qué se hizo

- `expenseMembers` sustituye a `eligibleMembers`: el gasto nuevo reparte y elige pagador **solo
  entre miembros activos**, como `ExpenseDialog`. Un invitado que aún no ha aceptado, uno que se fue
  y uno bloqueado quedan fuera del reparto por defecto. `defaultPayerId` y `defaultParticipantIds`
  usan la misma regla.
- Cuatro casos de uso en `src/lib/app/owe-no.ts` (`blockOweMember`, `unblockOweMember`,
  `linkOweMember`, `leaveOweGroup`) sobre las funciones del dominio, y cuatro acciones de servidor
  (`blockMemberAction`, `unblockMemberAction`, `linkMemberAction`, `leaveGroupAction`) con
  `requireAppSession`, `appWriteBlock` y validación zod, como el resto de `/app`. Nada de `fetch` a
  `/api/v1` desde el navegador.
- `MembersPanel` pasa de una única hoja de revocar a la hoja de la app: liquidar primero, vincular,
  desbloquear, cancelar invitación, quitar y bloquear, con confirmaciones dentro de la hoja y los
  errores del dominio traducidos (`balance`, `blocked`, `last`, `no_other_account`, `already`).
  «Salir del grupo» se ofrece a cualquier miembro activo con su nota de saldo cero.
- Las reglas de qué acción ofrece cada fila viven en `memberFlags` (`canManage`, `canLink`,
  `canBlock`, `canRevoke`) y tienen test propio a través de la página.

## Tests

| Regla | Test |
|---|---|
| El reparto nuevo no incluye invitados (ni bloqueados) | `src/lib/app/owe-no-form.test.ts` → «leaves an invited account out of the new split, as the app does» y «leaves a blocked or removed member out of the split»; `src/app/app/(tabs)/owe-no/[id]/page.test.tsx` → «splits a new expense among the active members only, never an invitee» (comprueba las casillas y el selector de pagador renderizados). |
| Bloquear se refleja en la lista y en el reparto | `actions.test.ts` → `blockMemberAction` (caso de uso, saldo pendiente y validación); `members/page.test.tsx` → «keeps a blocked member visible so the creator can lift the block» (fila con «Blocked» y su botón de gestionar); el reparto ya no la incluye en el test de la página del grupo. |
| Desbloquear se refleja en la lista | `actions.test.ts` → `unblockMemberAction`; la fila desaparece porque el dominio borra el bloqueo y deja de devolverla (cubierto en `packages/db-tests/src/modules/owe-no-members.test.ts`, «lists a blocked member so the creator can lift the block»). |
| Salir deja tus gastos y balances como la app define | `actions.test.ts` → `leaveGroupAction` (usa `leaveGroup`, exige saldo cero, último miembro y cuenta de reemplazo); el dominio ya está fijado en `packages/db-tests/src/modules/owe-no-members.test.ts` («lets a member leave with a zero balance», «refuses to leave with a pending balance», «hands the group to another account when the creator leaves»). |
| Vincular no duplica miembros | `actions.test.ts` → `linkMemberAction` («refuses an account that is already a member, so nobody is duplicated»); el dominio rechaza el conflicto y conserva el id del miembro (`packages/db-tests/src/modules/owe-no-members.test.ts`, «lets the creator link a fictitious name to a real account, refusing others»). |

## Verificación

Ejecutado y leído:

- `pnpm lint` — sin errores (solo avisos previos).
- `pnpm tsc` — todos los proyectos en verde.
- `pnpm --filter admin test` — 281 ficheros, 2131 tests.
- `pnpm --filter admin build` — compilado.
- `pnpm i18n:check` — 1526 cadenas, 9 idiomas, OK.
- `scripts/verify-local.sh` — instancia local, módulos, panel y API en verde.

Navegador real (Chromium) a 390 × 844, claro y oscuro, con una sesión y un grupo reales del stack
local: sin scroll horizontal en la lista, en las hojas de gestionar, bloquear, vincular y salir
(`scrollWidth === 390` en cada una). Flujo ejecutado de punta a punta: bloquear deja la fila marcada
como «Bloqueado», desbloquear la retira, vincular Marta a su cuenta la deja como una sola fila
(3 → 2 filas tras desbloquear a Luis, sin duplicar), y la hoja de salida muestra la nota de saldo
cero. Capturas en [`docs/qa/sprint-23-owe-no-pendientes/`](../../qa/sprint-23-owe-no-pendientes/):

| Captura | Qué prueba |
|---|---|
| `01-expense-split-active-light` | El gasto nuevo reparte solo entre Ana y Marta; Luis, invitado, no aparece. |
| `02-members-light` | Lista con miembro activo, invitado y nombre sin cuenta; «Salir del grupo» visible. |
| `03-manage-sheet-light` | Hoja de un miembro activo con «Quitar del grupo» y «Bloquear cuenta». |
| `04-block-confirm-light` | Confirmación de bloqueo con la nota de que no se puede volver a invitar. |
| `05-members-blocked-light` | Tras bloquear: la fila sigue, marcada «Bloqueado», con su acción para desbloquear. |
| `06-members-after-unblock-light` | Tras desbloquear: la fila ya no es miembro y sale de la lista. |
| `07-link-sheet-light` | Buscador de cuentas para vincular el nombre sin cuenta. |
| `08-members-linked-light` | Marta queda vinculada a su cuenta con el mismo historial y una sola fila. |
| `09-leave-sheet-light` | Salida del grupo con la nota de gastos y saldo cero. |
| `10-members-dark` | La misma lista en oscuro, sin scroll horizontal. |
