# Tarea 05 — Resumen del grupo de OweNo en `/app`

**Fecha:** 2026-12-08 · **Rama:** `sprint/23-owe-no-resumen` · **Referencia:** `OweSummaryScreen.kt`
(la cuarta pestaña de `OweNoScreen.kt`) y `packages/owe-no/src/summary.ts`.

Cierra el alta «Falta la pestaña Resumen (total del mes, por categoría, pagado/consumido,
6 meses)» de la [auditoría de paridad](../../qa/parity-audit-2026-12-08.md), tarea 05 del
[README del sprint](README.md).

## Superficies

| Superficie | Cambio |
|---|---|
| Panel (`/panel`) | No cambia. El panel ya pinta el resumen del grupo desde sprint 22 (`packages/owe-no/admin/groups/page.tsx`); esta tarea es el cliente web (`/app`). |
| App Android | No cambia. Es la referencia: `OweSummaryScreen.kt` y su orden de pestañas (Actividad · Balances · Miembros · Resumen). |
| PWA (`/app`) | Cuarta pestaña **Resumen** en `/app/owe-no/[id]?tab=summary`: total del mes con la variación frente al anterior y las transferencias pendientes; gasto por categoría con conmutador «Este mes / Todo el histórico»; pagado y consumido por persona con su balance neto; y la serie de los últimos seis meses. |
| i18n (9 idiomas) | 2 cadenas nuevas (`1 pending payment`, `{count} pending transfers`) en `ca, de, es, eu, fr, gl, it, pt` y `catalog.en.json`. El resto reutiliza las cadenas del resumen del panel. |
| Contrato/OpenAPI | No cambia. La web llama `groupSummary` y `settlementPlan` en servidor, los mismos casos de uso que sirven `/api/v1`; nada nuevo en el contrato. |
| Landing | No cambia. OweNo ya estaba `available` y no cambia de estado. |

## Qué se hizo

- **Mismos datos que la app, sin recalcular.** `loadOweSummary` valida la membresía activa y llama
  `groupSummary(owe, groupId)` y `settlementPlan`; el total del mes, las categorías, las personas y
  los seis meses son los agregados del servidor. Ningún total se recompone desde una página de
  movimientos (la cabecera de Actividad ya usaba el mismo `groupSummary`).
- **El neto de cada persona es su balance.** Se lee de `detail.balances`, la misma fuente que la
  pestaña Balances; no se deriva de pagado − consumido del mes (que la app tampoco usa para el neto).
- **Resumen visual, no copia de Compose.** `SummaryReportPanel` reproduce la estructura de la app
  (tarjeta del mes, tres paneles y el conmutador del histórico) con las clases y tokens de `/app`.
  Los importes y el porcentaje se formatean en servidor, como el resto de `BalanceList` y
  `SettlementPanel`.
- **Categoría sin gastos fuera.** Una categoría con total 0 no se pinta como fila con «0»; el modelo
  de vista la descarta tanto en el mes como en el histórico.
- **Sin scroll horizontal a 390 px.** Rejilla de cuatro pestañas con `minmax(0, 1fr)`, nombres con
  elipsis y cifras `tabular-nums`; medido en las capturas (`scrollWidth === innerWidth`).

## Tests

| Regla | Test |
|---|---|
| El resumen cuadra con los balances (suma por persona = balance) | `apps/admin/src/lib/app/owe-summary.test.ts` → «takes each person's net from the balances, so the row and the tab add up». |
| El total del mes coincide con la suma de movimientos del mes | `packages/db-tests/src/modules/owe-no-admin.test.ts` → «sums every movement of the month and drops a category with no expenses» (dos gastos del mes suman 1500) y `owe-summary.test.ts` → «keeps the server's month total, equal to the sum of its categories». |
| Una categoría sin gastos no aparece con cero | Mismo `db-tests` (categoría «Ocio» sin movimientos fuera de `category_totals`) y `owe-summary.test.ts` → «leaves a category without expenses out instead of drawing a zero». |
| La pestaña lee el agregado del servidor | `apps/admin/src/app/app/(tabs)/owe-no/[id]/page.test.tsx` → «paints the summary tab from the server aggregate, not from a page», con `loadOweMonthTotal` sin llamar. |
| Pendientes y los tres paneles | Mismo fichero → «word the pending line as settled, one payment or a count» y comprobaciones de People/Evolution. |
| Acceso | `apps/admin/src/lib/app/owe-no.test.ts` → `loadOweSummary` lee el grupo activo y no lee una invitación. |

## Verificación

Ejecutado y leído:

- `pnpm lint` — sin errores (solo avisos previos).
- `pnpm tsc` — 8 proyectos en verde.
- `pnpm --filter admin test` — 281 ficheros, 2115 tests.
- `pnpm --filter admin build` — compilado.
- `pnpm i18n:check` — 1514 cadenas, 9 idiomas, OK.
- `scripts/verify-local.sh http://127.0.0.1:3004` — instancia local, módulos, panel y API en verde.
- `packages/db-tests` (owe-no-admin) — 12 tests, incluido el nuevo del mes y la categoría vacía.

Capturas a 390 × 844, sin scroll horizontal, en [`docs/qa/sprint-23-resumen/`](../../qa/sprint-23-resumen/):

| Captura | Qué prueba |
|---|---|
| `01-summary-categories-light.png` | Total del mes, variación, pendientes y gasto por categoría en claro. |
| `02-summary-people-light.png` | Pagado/consumido por persona con el neto del balance. |
| `03-summary-evolution-light.png` | Serie de los últimos seis meses. |
| `04-summary-categories-dark.png` | La misma pestaña en oscuro. |
| `05-summary-people-dark.png` | Personas en oscuro. |
