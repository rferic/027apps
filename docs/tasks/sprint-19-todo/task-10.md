---
id: sprint-19-task-10
titulo: OweNo: carga, saldo en la lista, emojis, renombrar y arrastrar para ordenar
area: app + owe-no
estado: finalizada
plan: docs/superpowers/plans/2026-11-27-todo.md
spec: docs/superpowers/specs/2026-11-27-todo.md
fuente: docs/tasks/sprint-19-todo/README.md
---

**Objetivo:** Cerrar los huecos de OweNo señalados por el dueño, reutilizando lo que ya existe en el módulo (y en NotNow donde aplica): estados de carga, saldo por grupo con su frase, paleta de emojis, renombrar el grupo y reordenarlo.

**Ficheros:** `OweNoScreen.kt` · `OweDtos.kt` · `ApiClient.kt` · `packages/owe-no/src/service.ts`, `requests.ts`, `sql/008-group-order.sql` · `apps/admin/src/app/api/v1/owe-no/groups/{order,[id]}` · `packages/core/src/openapi/{registry,owe-requests,schemas}.ts`.

**Hecho cuando:** Las listas muestran spinner al cargar; la fila de cada grupo dice «Te deben / Debes / Todo en paz» con su color; el 🙂 abre la paleta en el nombre del grupo (crear y renombrar) y en la descripción del gasto; el creador renombra; y el orden propio se cambia **manteniendo pulsado un grupo y arrastrándolo** (sin modo «Ordenar» ni flechas), guardándose al soltar.

**Notas:** el orden vive en `owe_no_members.position` (módulo 1.9.0, aplicado en staging). El arrastre mueve en local y guarda una sola vez al soltar; las filas se quedan en un alto mínimo para que el paso por fila sea estable y la tarjeta que arrastras **sigue al dedo** (traslación, sombra y 3 % de escala, por encima del resto), y el desplazamiento se corrige al cruzar cada fila para que nunca se escape del dedo; háptico al empezar.

**Cierre (2026-12-04):** aceptada por el propietario en staging y publicada en v0.23.0–v0.23.1.
