---
id: sprint-22-task-06
titulo: OweNo — grupos y detalle
area: web
estado: pendiente
spec: docs/superpowers/specs/2026-12-06-web-ios-pwa-design.md
plan: docs/superpowers/plans/2026-12-06-web-ios-pwa.md
fuente: docs/tasks/sprint-22-web-ios-pwa/README.md
---

**Objetivo:** llevar a la web el corazón de OweNo: listas, movimientos y balances.

**Ficheros:** `apps/admin/src/app/app/owe-no/page.tsx` · `apps/admin/src/app/app/owe-no/[id]/page.tsx` ·
`apps/admin/src/app/app/owe-no/actions.ts` · `apps/admin/src/components/app/owe-no/`.

**Alcance:** listas con balance propio y color (te deben / debes / sin deudas); detalle con
movimientos, balance por miembro y saldo; alta y edición de gasto con pagador por defecto correcto;
realtime por grupo, con la misma topología de canales que la app.

**TDD:** lista sin movimientos muestra «sin deudas» y no cero; el pagador por defecto es quien
registra; un gasto nuevo aparece sin recargar; el canal se cierra al salir del grupo.

**Hecho cuando:** dos dispositivos ven el mismo movimiento al instante y el balance cuadra con el
panel.
