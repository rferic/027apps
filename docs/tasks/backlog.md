# Backlog — trabajo anotado y no planificado

Ideas y mejoras aceptadas por el propietario que **no** entran en el sprint en curso. Cada entrada
dice qué se quiere, por qué, qué decisiones faltan y qué toca (app, servidor o panel). Cuando una
entrada entra en un sprint se convierte en `docs/tasks/sprint-NN-<slug>/task-MM.md` y se borra de
aquí.

| # | Título | Área | Anotado | Origen |
|---|---|---|---|---|
| 1 | Importadores de OweNo con origen (Splitwise o Tricount) | core + app + panel | 2026-12-07 | Petición del propietario |

## 1 · Importadores de OweNo con origen

**Qué se quiere.** Elegir el origen del import en el asistente de OweNo: hoy solo Splitwise, mañana
también Tricount.

**Estado de la investigación (2026-12-07).** Tricount **ya no exporta** de forma autoservicio: su FAQ
oficial lista «Export tricount in CSV and PDF» entre las funciones retiradas y remite a
`support@bunq.com`. Es decir, el flujo de Splitwise (descargar CSV y subirlo) no se puede replicar, y
**no conocemos el formato** del fichero que manda el soporte. Detalle, opciones y recomendación en
[`2026-12-07-owe-no-import-sources.md`](../superpowers/specs/2026-12-07-owe-no-import-sources.md).

**Por qué no se empieza ya.** La tarea 03 tiene una puerta real: una muestra del export oficial.
Pedirla a soporte es acción del propietario y puede tardar días, así que conviene pedirla antes de
abrir el sprint, no dentro.

**Qué toca.** Core (contrato de origen y registro de parsers), app y panel (selector y
instrucciones), documentación. Cinco tareas propuestas en la spec. Será el **sprint 23** cuando el
propietario lo confirme.

