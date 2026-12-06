---
id: sprint-22-task-07
titulo: OweNo — miembros y ajustes
area: web
estado: pendiente
spec: docs/superpowers/specs/2026-12-06-web-ios-pwa-design.md
plan: docs/superpowers/plans/2026-12-06-web-ios-pwa.md
fuente: docs/tasks/sprint-22-web-ios-pwa/README.md
---

**Objetivo:** administrar una lista de gastos desde la web: quién está, cómo se llama y cómo se
ordena.

**Ficheros:** `apps/admin/src/app/app/owe-no/[id]/members/page.tsx` ·
`apps/admin/src/app/app/owe-no/[id]/settings/page.tsx` · `apps/admin/src/app/app/owe-no/actions.ts` ·
`apps/admin/src/components/app/owe-no/members/`.

**Alcance:** miembros con email bajo el nombre, invitar y revocar, título editable, paleta de emojis
en título y en descripción de gasto, categorías y reordenación por pulsación larga y arrastre con la
tarjeta levantada.

**TDD:** reordenar persiste el orden; el emoji se guarda y se ve en el listado; un miembro sin email
no rompe la fila; revocar impide el acceso pero no borra sus gastos.

**Hecho cuando:** el orden y el título cambiados en la web se ven igual en la app.
