# Lote 1 — OweNo utilizable desde `/app`

**Fecha:** 2026-12-08 · **Rama:** `sprint/23-paridad-web` · **Referencia:** `OweNoScreen.kt` e
`OweImportScreen.kt` de la app Android.

Cierra las cuatro primeras altas de OweNo de la
[auditoría de paridad](../../qa/parity-audit-2026-12-08.md): crear grupo, ver y responder
invitaciones, registrar pagos y liquidar, y borrar/editar/paginar movimientos.

## Superficies

| Superficie | Cambio |
|---|---|
| Panel (`/panel`) | No cambia. Este lote es el cliente web (`/app`); el panel conserva sus vistas de administración e importación. |
| App Android | No cambia. Es la referencia de comportamiento (crear grupo, invitaciones, pago manual, plan, liquidar todo, borrar, editar pago y paginar). |
| PWA (`/app`) | Crear grupo con emoji y divisa; lista de invitaciones con Aceptar/Rechazar; pago manual, plan de liquidación y «liquidar todo»; borrar movimiento con confirmación, editar un pago y «cargar más» en el historial. |
| i18n (9 idiomas) | 10 cadenas nuevas en `ca, de, es, eu, fr, gl, it, pt` y `catalog.en.json`. |
| Contrato/OpenAPI | No cambia. La web usa los mismos casos de uso en servidor que `/api/v1`; no se tocó el contrato. |
| Landing | No cambia. El módulo ya estaba `available` y no cambia de estado. |

## Qué se hizo

- **01 Crear grupo.** `createGroupAction` valida con `createGroupSchema` y crea el grupo con los
  mismos campos que la app (nombre con el emoji dentro y divisa ISO 4217, por defecto `EUR`); el
  idioma de la petición siembra las categorías por defecto. Hoja `NewGroup` en el listado.
- **02 Invitaciones.** `loadOweGroups` deja de filtrar `role === "active"`: el listado separa los
  grupos activos (arrastrables) de las invitaciones. `acceptInvitationAction` y
  `declineInvitationAction` usan `acceptInvitation`/`declineInvitation`; aceptar convierte la fila en
  grupo y rechazar la retira. El orden guardado sigue nombrando todos los grupos (los invitados viajan
  como `lockedIds`), como exige el dominio.
- **03 Pagos y liquidación.** `savePaymentAction` registra un pago manual (pagador, receptor, importe
  y fecha; pagador ≠ receptor) o edita uno existente sin repartirlo. `SettlementPanel` pinta el plan
  (`settlementPlan`), permite liquidar la parte propia de una transferencia y, al creador, «liquidar
  todos los saldos» con una liquidación por transferencia, igual que `settleAll` de la app.
- **04 Movimientos.** `deleteMovementAction` borra en blando con confirmación dentro de la hoja;
  las liquidaciones ahora se editan con la hoja de pago (antes solo los gastos tenían lápiz). El
  historial pide `OWE_MOVEMENTS_PAGE = 50` y `loadMoreMovementsAction` añade la página siguiente por
  `offset`; el cliente deduplica por id y la página se remonta cuando cambia la primera rebanada, así
  que un refresco no repite filas.

Todas las mutaciones pasan por `appWriteBlock` y por `requireAppSession`, como el resto de `/app`.

## Verificación

Ejecutado y leído:

- `pnpm lint` — sin errores (solo avisos previos).
- `pnpm tsc` — 8 proyectos en verde.
- `pnpm --filter admin test` — 269 ficheros, 2003 tests.
- `pnpm --filter admin build` — compilado.
- `pnpm i18n:check` — 1481 cadenas, 9 idiomas, OK.
- `scripts/verify-local.sh` — instancia local, módulos, panel y API en verde.

Navegador real a 390 × 844, claro y oscuro, sin scroll horizontal (medido en cada captura). Las
capturas están en [`docs/qa/sprint-23-lote-1/`](../../qa/sprint-23-lote-1/):

| Captura | Qué prueba |
|---|---|
| `01-list-light`, `16-list-dark` | Listado de grupos y botón «New group» en ambos temas. |
| `02-new-group-sheet-light` | Alta con emoji y divisa, valores por defecto de la app. |
| `03-list-after-create-light` | El grupo creado aparece en la lista. |
| `04-activity-light`, `17-activity-dark` | Historial y hoja de gasto. |
| `05-activity-load-more-light` | «Cargar más» añade la página siguiente sin duplicar. |
| `06-expense-sheet-light`, `07-delete-confirm-light`, `08-activity-after-delete-light` | Borrar con confirmación y verlo desaparecer del historial. |
| `09-balances-plan-light`, `18-balances-dark` | Balances y plan de liquidación. |
| `10-payment-sheet-light`, `11-balances-after-payment-light` | Pago manual y balances movidos. |
| `12-edit-payment-sheet-light`, `13-activity-after-payment-edit-light` | Editar un pago desde el historial. |
| `14-settle-all-confirm-light`, `15-balances-settled-light` | «Liquidar todo» deja todos los saldos a cero. |
| `19-invitation-light` | Invitación con Aceptar/Rechazar. |
| `20-invitation-accepted-light` | Tras aceptar, el grupo ya es un grupo normal. |

## Revisión independiente (2026-12-08)

Cinco hallazgos cerrados en un segundo commit, con su test:

| # | Hallazgo | Cambio | Test |
|---|---|---|---|
| 1 | La paginación podía omitir filas | `listMovements` ordena por `occurred_on, created_at, id` (desempate estable). | `packages/db-tests/src/modules/owe-no-settle.test.ts` → «pages 500 rows with the same date and creation instant without repeating or skipping one»: 500 filas con el mismo `occurred_on` y `created_at`, páginas de 50, ninguna falta ni se repite. |
| 2 | «Liquidar todo» podía duplicar pagos | `settleAllBalances` escribe todo en una transacción y cada liquidación lleva clave de idempotencia. | Mismo fichero → «writes nothing when a movement fails halfway, and a retry makes no duplicates»: un fallo en la segunda transferencia revierte la primera y el reintento no duplica. |
| 3 | El plan lo calculaba el cliente | La acción ya no acepta transferencias; `settleAllBalances` recalcula el plan desde los balances dentro de la transacción. | Mismo test: las liquidaciones creadas coinciden con `settlementPlan` del servidor; y `actions.test.ts` → «asks the server to recompute and settle every balance». |
| 4 | Acciones sin idempotencia | Hoja de pago, transferencia suelta y «liquidar todo» envían clave; `addOweSettlement` la pasa al dominio. | `actions.test.ts` → «records a settlement … with its key» y «sends the same key again on a retry»; `owe-no.test.ts` → «records a manual payment … with its idempotency key». |
| 5 | «Liquidar todo» solo-creador en la UI | `settleOweAll` comprueba `created_by` en servidor y `settleAllBalances` exige `requireCreator`. | `owe-no.test.ts` → «refuses settle-all to a member who is not the creator»; `owe-no-settle.test.ts` → «is creator-only on the server». |

Re-verificado tras el cambio: `pnpm lint`, `pnpm tsc`, `pnpm --filter admin test` (2006 tests),
`pnpm --filter admin build`, `pnpm i18n:check`, `scripts/verify-local.sh`, los `db-tests` de OweNo
(57 tests) y un recorrido real de «registrar pago» + «liquidar todo» en el navegador.

## Revisión final (2026-12-08)

Tres medios y tres bajos cerrados en un tercer commit:

| # | Hallazgo | Cambio | Test |
|---|---|---|---|
| 1 | «Liquidar todo» sin cerrojo por grupo | `settleAllBalances` toma `lockGroup` antes de leer los balances; dos confirmaciones se serializan. | `owe-no-settle.test.ts` → «two confirmations queue on the group lock and write the plan once»: dos transacciones reales esperan el lock y solo se escribe un plan. |
| 2 | El plan confirmado podía no ser el escrito | La acción envía las transferencias pintadas y el dominio compara con el plan recalculado; si difiere lanza `plan_changed`, no graba y pide confirmar de nuevo. | `owe-no-settle.test.ts` → «refuses to write when the confirmed plan no longer matches the balances»; `actions.test.ts` → «asks for a new confirmation when the plan changed, and refreshes it». |
| 3 | Filas viejas al cargar más | Las páginas extra viven en `movementListReducer`; cualquier escritura correcta las tira (`mutated`) y el refresco del servidor repinta la primera página. | `owe-no-movements.test.ts` → «drops the extra pages after a write, so stale rows cannot be edited or stay deleted». |
| 4 | Sin idempotencia al crear gasto | La hoja de gasto envía una clave estable y `saveExpenseAction` la pasa a `addOweMovement`; sin clave, un alta se rechaza. | `actions.test.ts` → «sends the chosen category…» con clave, «refuses a create with no idempotency key»; `expense-fields.test.tsx` comprueba el `input[name=idempotency]`. |
| 5 | El conflicto de idempotencia se aplanaba | `idempotency_key_reused` se traduce a `failure: "idempotency"` y la hoja muestra un mensaje propio. | `actions.test.ts` → «names a reused idempotency key instead of a plain save failure»; `expense-fields.test.tsx` → «names an idempotency conflict instead of a generic failure». |
| 6 | Emoji sin nombre y dentro de un `label` | Cada chip lleva `aria-label`; la paleta es hermana del input, no descendiente del `label`. | `emoji-palette.test.tsx` → «gives every chip a name of its own»; `expense-fields.test.tsx` y `group-title.test.tsx` comprueban que la paleta queda fuera del `label`. |

Re-verificado: `pnpm lint`, `pnpm tsc`, `pnpm --filter admin test` (2015 tests), build, `i18n:check`,
`verify-local`, los `db-tests` de OweNo (59 tests) y un recorrido real en el navegador que cambia el
plan a espaldas de la confirmación y comprueba que el servidor la rechaza.

**Nota de intención (no cambiar):** borrar un movimiento importado deja su hash en
`owe_no_import_rows`; una reimportación no lo resucita. Es el comportamiento querido, no un defecto.

## Pendiente

- Promoción a `staging` mediante el PR del sprint y prueba en móvil (puerta del README).
- Los cuatro commits por tarea no se separaron porque `actions.ts`, `lib/app/owe-no.ts`, el catálogo
  i18n, el CSS y la página del listado son compartidos por las cuatro tareas; separarlos dejaría
  commits intermedios que no compilan. Van dos commits: el lote y la revisión.
