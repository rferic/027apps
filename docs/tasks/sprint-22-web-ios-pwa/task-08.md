---
id: sprint-22-task-08
titulo: OweNo — import CSV
area: web
estado: pendiente
spec: docs/superpowers/specs/2026-12-06-web-ios-pwa-design.md
plan: docs/superpowers/plans/2026-12-06-web-ios-pwa.md
fuente: docs/tasks/sprint-22-web-ios-pwa/README.md
---

**Objetivo:** importar gastos desde un CSV en la web, con la misma idempotencia que la app.

**Ficheros:** `apps/admin/src/app/app/owe-no/[id]/import/page.tsx` ·
`apps/admin/src/app/app/owe-no/actions.ts` · `apps/admin/src/components/app/owe-no/import/`.

**Alcance:** selector de fichero del navegador, previsualización con recuento y avisos, confirmación
explícita y clave de idempotencia para que reintentar no duplique gastos. Los miembros se crean
después de confirmar, nunca antes.

**Requisito de forma (2026-12-07):** el parser va detrás del **contrato de origen** que describe
[`2026-12-07-owe-no-import-sources.md`](../../superpowers/specs/2026-12-07-owe-no-import-sources.md),
aunque hoy solo exista Splitwise. El sprint 23 añade Tricount como segundo origen y no debe tener
que reescribir esto: el asistente ya pregunta el origen (con un único valor disponible, si hace
falta) y el import recibe su parser por clave.

**TDD:** confirmar dos veces no duplica; una fila inválida se señala sin romper el fichero entero;
cancelar no escribe nada; un CSV vacío se rechaza con mensaje.

**Hecho cuando:** el mismo fichero importado en la app y en la web produce el mismo resultado.
