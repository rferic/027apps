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
