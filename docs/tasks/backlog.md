# Backlog — trabajo anotado y no planificado

Ideas y mejoras aceptadas por el propietario que **no** entran en el sprint en curso. Cada entrada
dice qué se quiere, por qué, qué decisiones faltan y qué toca (app, servidor o panel). Cuando una
entrada entra en un sprint se convierte en `docs/tasks/sprint-NN-<slug>/task-MM.md` y se borra de
aquí.

| # | Título | Área | Anotado | Origen |
|---|---|---|---|---|
| 1 | El importador del panel anuncia 2 MB y corta en 1 MB | panel | 2026-12-07 | Recheck de la auditoría del sprint 22 |
| 2 | El widget de NotNow dice «Nothing pending» con tareas pendientes sin fecha | core + sql | 2026-12-07 | Verificación en el simulador del sprint 22 |
| 3 | La guía de instalación promete «sin las barras de Safari» | web | 2026-12-07 | iOS 27.2 muestra una barra compacta en la app instalada |

## 1 · El importador del panel anuncia 2 MB y corta en 1 MB

**Qué pasa.** El importador de Splitwise del panel sube el CSV por una server action que declara
aceptar 2 MB, pero el límite real de Next para server actions es 1 MB desde que la tarea 08 devolvió
`bodySizeLimit` a su valor por defecto. Un fichero entre 1 y 2 MB se rechaza con un error que no
explica el motivo.

**Por qué no se arregla en el sprint 22.** Es preexistente al sprint y del panel, no del cliente web.
**Qué toca.** Panel: alinear el texto a 1 MB o mover la subida a un route handler como el de `/app`.

## 2 · El widget de NotNow dice «Nothing pending» con tareas pendientes sin fecha

**Qué pasa.** `packages/todo/sql/003-widgets.sql:18` elige `Nothing pending` cuando ninguna tarea
pendiente tiene fecha, aunque haya seis pendientes. La tarjeta enseña «6 pendientes» y debajo
«Nothing pending». Contradice el número.

**Qué toca.** SQL del widget (clave nueva, por ejemplo `No due dates`) y sus traducciones; afecta a
la app Android y a la web por igual. No es del sprint 22: el cliente web solo traduce la clave.

## 3 · La guía de instalación promete «sin las barras de Safari»

**Qué pasa.** En iOS 27.2 la app instalada dibuja una barra compacta con el origen y Compartir, así
que el texto «It opens without Safari's bars» (`apps/admin/src/app/app/(tabs)/layout.tsx:49`) promete
de más.

**Qué toca.** Cambiar la cadena por una cierta («se abre desde su icono, como cualquier app») y sus
nueve traducciones. Se deja fuera del cierre para no mover diez ficheros de i18n en la última tarea.
