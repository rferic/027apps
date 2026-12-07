# Backlog — trabajo anotado y no planificado

Ideas y mejoras aceptadas por el propietario que **no** entran en el sprint en curso. Cada entrada
dice qué se quiere, por qué, qué decisiones faltan y qué toca (app, servidor o panel). Cuando una
entrada entra en un sprint se convierte en `docs/tasks/sprint-NN-<slug>/task-MM.md` y se borra de
aquí.

| # | Título | Área | Anotado | Origen |
|---|---|---|---|---|
| 1 | El importador del panel anuncia 2 MB y corta en 1 MB | panel | 2026-12-07 | Recheck de la auditoría del sprint 22 |

## 1 · El importador del panel anuncia 2 MB y corta en 1 MB

**Qué pasa.** El importador de Splitwise del panel sube el CSV por una server action que declara
aceptar 2 MB, pero el límite real de Next para server actions es 1 MB desde que la tarea 08 devolvió
`bodySizeLimit` a su valor por defecto. Un fichero entre 1 y 2 MB se rechaza con un error que no
explica el motivo.

**Por qué no se arregla en el sprint 22.** Es preexistente al sprint y del panel, no del cliente web;
el cliente web ya usa su propio handler con tope de 2 MB y mismo origen. Mezclarlo aquí ensancha un
cierre que ya toca su puerta.

**Qué toca.** Panel (`apps/admin/src/components/owe-no/import-wizard.tsx` y su acción): o se alinea
el texto a 1 MB, o se mueve la subida a un route handler como el de `/app`. La segunda es la que no
miente.
