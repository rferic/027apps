# Backlog — trabajo anotado y no planificado

Ideas y mejoras aceptadas por el propietario que **no** entran en el sprint en curso. Cada entrada
dice qué se quiere, por qué, qué decisiones faltan y qué toca (app, servidor o panel). Cuando una
entrada entra en un sprint se convierte en `docs/tasks/sprint-NN-<slug>/task-MM.md` y se borra de
aquí.

| # | Título | Área | Anotado | Origen |
|---|---|---|---|---|
| 1 | Finanzas: alta y edición de sobres | panel + API | 2026-12-15 | cierre sprint 26: `GET /envelopes` existe y el informe, la revisión y los filtros usan sobres, pero `POST/PATCH /envelopes` del §11.1 no se implementaron; los sobres llegan por la semilla/demo |
| 2 | Finanzas: alta manual de reglas | panel + API | 2026-12-15 | cierre sprint 26: `POST /rules` del §11.1 no existe en v1; las reglas nacen de la confirmación y se editan/silencian/borran por `PATCH`/`DELETE` |
| 3 | Dates: capturas reales para la landing | docs/landing | 2026-12-21 | cierre sprint 27 (T14): la ficha de Dates usa logo y texto sin maqueta; faltan capturas reales de panel/app/PWA para la tanda conjunta |
| 4 | Papers: capturas reales para la landing | docs/landing | 2026-12-21 | cierre sprint 28 (T15): la ficha de Papers usa logo y texto sin maqueta; faltan capturas reales de panel/app/PWA para la tanda conjunta |
