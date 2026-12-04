---
id: sprint-19-task-02
titulo: Dominio: grupos, miembros y grupo personal
area: core
estado: finalizada
plan: docs/superpowers/plans/2026-11-27-todo.md
spec: docs/superpowers/specs/2026-11-27-todo.md
fuente: docs/tasks/sprint-19-todo/README.md
---

**Objetivo:** Grupos con dueño y miembros, más la grupo personal idempotente de cada usuario, con la matriz de permisos cerrada.

**Ficheros:** `src/domain/groups.ts` (+ test), `src/domain/permissions.ts` (+ test)

**Hecho cuando:** La matriz de grupos pasa entera, incluidos los negativos; echar libera tareas y caduca solicitudes; la grupo personal no admite miembros ni power.

**Cierre (2026-12-04):** aceptada por el propietario en staging y publicada en v0.23.0–v0.23.1.
