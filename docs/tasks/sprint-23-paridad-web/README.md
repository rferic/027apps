---
id: sprint-23-paridad-web
titulo: Cerrar la paridad del cliente web con la app Android
area: web + core
estado: cerrada 2026-12-08 · 19 de 19 altas cerradas · medias fuera de alcance listadas en el cierre
spec: docs/qa/parity-audit-2026-12-08.md
plan: docs/qa/parity-audit-2026-12-08.md
---

# Sprint 23 — Paridad del cliente web

El sprint 22 entregó las pantallas de `/app` y su arquitectura, pero no todas las acciones de la app.
La auditoría del 2026-12-08 encontró **19 hallazgos altos**: cosas que en la app se pueden hacer y en la
web no. El propietario aprobó atacarlos en tres lotes.

La referencia es la app Android, no una spec nueva: cuando algo no esté claro, manda
`apps/android/app/src/main/java/com/rferic/zero27apps/ui/screens/*.kt`.

## Puertas

- [x] Auditoría hecha y aceptada ([`parity-audit-2026-12-08.md`](../../qa/parity-audit-2026-12-08.md)).
- [ ] Lote 1 en `staging` y probado en móvil.
- [ ] Lote 2 en `staging` y probado en móvil.
- [ ] Lote 3 en `staging` y probado en móvil.

## Lotes y tareas

| # | Tarea | Lote | Entregable |
|---|---|---|---|
| 01 | Crear grupo | 1 | Alta con emoji y divisa desde `/app` |
| 02 | Invitaciones | 1 | Ver, aceptar y rechazar invitaciones; no filtrarlas fuera |
| 03 | Pagos y liquidación | 1 | Registrar pago manual, ver plan y «liquidar todo» |
| 04 | Movimientos | 1 | Borrar, editar un pago y paginar el historial |
| 05 | Resumen del grupo | 1 | [Total del mes, por categoría, pagado/consumido y 6 meses](task-05-resumen.md) |
| 06 | Ajustes de lista (NotNow) | 2 | Miembros, renombrar, power, salir y borrar |
| 07 | Powers | 2 | Activar power al crear la lista y puntuar 1–5 |
| 08 | Crear tarea completa | 2 | Titular, power, mantener titular y rango del periodo |
| 09 | Ciclo de la tarea | 2 | Reclamar, soltar, borrar y «mostrar finalizadas» |
| 10 | Inicio | 3 | Respaldo a la rejilla sin widgets; FAB al formulario; tarjeta de OweNo completa |
| 11 | Medias | 3 | Buscar movimientos, total del mes, chips planned/due, vencimiento en rojo, confirmación al cerrar sesión |
| 12 | Cierre | — | Capturas, pruebas en móvil, docs y promoción |

Orden: 01 → 02 → 03 → 04 → 05, luego 06 → 07 → 08 → 09, luego 10 → 11, y 12 al final.

Las dos altas de OweNo que la tabla no numeró —el reparto por defecto entre activos y las acciones
de miembro (bloquear/desbloquear, vincular y salir)— se cerraron aparte, en
[`owe-no-reparto-y-miembros.md`](owe-no-reparto-y-miembros.md).

**Por qué en serie y no en paralelo:** casi todas las tareas añaden cadenas a
`packages/i18n`, y dos workers sobre el mismo catálogo se pisan. Dentro de un lote, cuando dos tareas
no compartan catálogo ni ficheros, se pueden solapar.

## Reglas

- Paridad significa **mismas acciones y mismos datos**, no copiar el Compose. La web puede resolverlo
  con su propio patrón (casos de uso en servidor y acciones de servidor).
- Cada tarea declara las tres superficies (`docs/conventions/client-parity.md`).
- Toda cadena nueva, en los nueve idiomas.
- Nada de `fetch` a `/api/v1` desde el navegador.
- Cada tarea se prueba en el navegador a 390 px, claro y oscuro, con capturas en el PR.

## Bajos: no se dejan atrás

Los seis bajos de la auditoría en NotNow entran en el lote 2 junto a sus altas y medias, no después:

- El chip «Yours» que la app no enseña en Mis tareas.
- Selector de emoji al crear tarea y al crear lista.
- Volver al grupo de origen al salir de una tarea, en vez de a Mis tareas.
- El contador de la pestaña de peticiones entrantes.

Y los tres bajos que salieron de la revisión del lote 1 (idempotencia al crear gasto, mensaje
honesto cuando se reutiliza una clave, y los emojis como botones con nombre fuera de un `label`) se
cierran dentro del propio lote 1.

Regla: un lote no se da por cerrado si deja bajos de su área sin decisión escrita.

## Cierre (2026-12-08)

Desplegado en producción y aceptado por el propietario.

| PR | Qué cerró |
|---|---|
| #284 y #287 | OweNo utilizable: crear grupo, invitaciones, pagar y liquidar, borrar/editar/paginar; y las correcciones de dinero que encontró la revisión independiente (orden estable, transacción con idempotencia, plan recalculado, cerrojo por grupo, filas viejas al paginar) |
| #289 | NotNow utilizable: ajustes de lista, powers, alta completa de tarea, reclamar/soltar/borrar, mostrar finalizadas y cuatro bajos |
| #290 y #294 | Instalación de la PWA en Android, y después la corrección de criterio: **en Android `/app` lleva a la app**, sin web; la PWA es solo iOS |
| #292 | Inicio con respaldo a la rejilla, FAB al formulario, tarjeta de OweNo con saldos y las medias de Inicio |
| #295 | Pestaña Resumen del grupo |
| #296 | Reparto solo con miembros activos, y bloquear, vincular y salir |
| #297 | Promoción a producción |

**Verificado por mí, no solo reportado:** `tsc` y build de producción antes de cada promoción; en
producción, UA de Android en `/app` devuelve 307 a `/`, iPhone sin sesión 307 a `/login`, y el
service worker y el manifiesto responden 200.

**Fuera de alcance, con motivo escrito:** flechas y barra de progreso en las listas, impacto personal
por movimiento, renombrar y archivar categorías, revocar sin modo fantasma y opt-in para importar
duplicados. Siguen en la lista del sprint 22 pendientes: push web y consumo del proveedor.
