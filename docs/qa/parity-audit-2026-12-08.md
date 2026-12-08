# Auditoría de paridad — `/app` (web) frente a la app Android

**Fecha:** 2026-12-08 · **Origen:** el propietario encontró que los iconos de módulo no se veían en
`/app` porque la web pintaba un sustituto local en vez del icono real, y pidió buscar más casos del
mismo tipo antes de dar el bug por cerrado.
**Método:** tres auditorías de solo lectura, comparando pantalla a pantalla el código Android
(`ui/screens/*.kt`) con el cliente web (`apps/admin/src/app/app/**`, `components/app/**`,
`lib/app/**`). Sin cambios de código.

## Resumen

| Área | Altas | Medias | Bajas |
|---|---|---|---|
| Inicio, Módulos, Ajustes | 1 | 2 | — |
| OweNo | 9 | 6 | — |
| NotNow | 9 | 12 | 6 |

**Conclusión honesta:** el sprint 22 entregó las pantallas y la arquitectura, pero **no toda la
funcionalidad** de la app. La palabra «paridad» era optimista: en OweNo y NotNow faltan acciones
completas, no detalles.

## Altas por área

### Inicio, Módulos, Ajustes
- **Inicio sin widgets no pinta nada.** Si ningún módulo aporta widget, la web deja la pantalla vacía;
  la app cae a la rejilla de módulos (`HomeScreen.kt`).
- El FAB de acciones lleva a la raíz del módulo en vez de al formulario de gasto o tarea.
- La tarjeta de OweNo en Inicio pierde balances y última actividad.

### OweNo
- **No se puede crear un grupo.**
- **Las invitaciones no se ven**: se filtran por `role === "active"` (`lib/app/owe-no.ts:45`), así que
  no hay forma de aceptar ni rechazar.
- **No hay forma de registrar un pago**: ni plan, ni pago manual, ni «liquidar todo». Es la acción más
  importante que falta.
- Falta la pestaña Resumen (total del mes, por categoría, pagado/consumido, 6 meses).
- El historial se corta en 200 movimientos, sin paginación.
- Un pago no se puede editar; un movimiento no se puede borrar.
- El reparto por defecto incluye miembros invitados; la app usa solo los activos.
- No hay bloquear/desbloquear, vincular ni salir del grupo.

### NotNow
- **Sin ajustes de lista**: ni miembros, ni renombrar, ni power, ni salir ni borrar.
- **Los powers no se pueden activar ni puntuar desde la web**: una familia que solo use la web no
  puede jugar.
- No se puede asignar titular al crear una tarea, ni ponerle power.
- No se puede borrar una tarea, ni soltarla una vez reclamada.
- «Mostrar finalizadas» no existe en la lista del grupo: las hechas no se ven nunca.

## Medias destacadas
Recordatorio por flechas, contador y barra de progreso, chips planned/due separados, vencimiento en
rojo, buscar movimientos, total del mes, impacto personal por movimiento, renombrar o archivar
categorías, revocar sin modo fantasma, opt-in para importar duplicados, confirmación al cerrar
sesión.

## Qué no cuenta como bug
Administración fuera de la web, sin websocket (revalidación al volver el foco), sin widgets de iOS,
push pendiente de la tarea 12, import solo Splitwise, y las diferencias ya decididas en la spec del
sprint 22.

## Plan propuesto
Tres lotes, de lo que rompe el uso a lo cosmético:

1. **OweNo utilizable**: crear grupo, ver y aceptar invitaciones, registrar pagos (manual y liquidar),
   borrar y editar movimientos, paginación del historial.
2. **NotNow utilizable**: ajustes de lista, powers (activar y puntuar), titular y power al crear,
   borrar y soltar tarea, mostrar finalizadas.
3. **Inicio y resto de medias**: respaldo de Inicio sin widgets, FAB al formulario, tarjeta de OweNo
   completa y las medias de cada área.
