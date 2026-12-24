# Botones de acción al pie (estándar único)

Fecha: 2026-12-23 · Aprobado por el propietario a partir del mockup de acciones al pie.

Un solo estándar para las acciones de pantalla del **panel** (`/panel`) y la **PWA** (`/app`).
Las acciones en línea de una fila o tarjeta (editar/borrar de una fila, iconos de una lista)
siguen en línea; este contrato aplica a las zonas de acciones de pantalla, formularios y
diálogos/hojas.

## Reglas

1. **Una sola acción primaria por pantalla**: botón relleno (`primary`) en el extremo derecho del
   grupo de acciones.
2. **Secundarias agrupadas a la izquierda de la primaria**, con separación de 8 px. Hasta dos
   secundarias suaves/outline; si hay más de tres acciones en el grupo, las extra van a un menú
   **«Más»** (`ActionOverflowMenu`).
3. **Destructivo separado al inicio**: eliminar/borrar/desactivar va aislado en el extremo
   izquierdo como botón outline rojo suave (`danger-soft` en la PWA, `destructive` en el panel),
   nunca pegado a la primaria, y pide confirmación.
4. **Dock inferior fijo** para formularios y detalles: fondo `surface`, borde superior sutil,
   `padding` de área segura, `sticky bottom: 0` mientras el contenido hace scroll; no flota sobre
   el contenido. En la PWA se coloca por encima de la barra de pestañas (que ya lleva el
   safe-area) y ocupa el ancho de la página.
5. **Formularios**: «Cancelar» como texto/ghost a la izquierda (o en el slot `start`) y la
   primaria a la derecha. Ningún botón estirado a ancho completo en columna.
6. **Diálogos y hojas**: acciones alineadas a la derecha, «Cancelar» como texto antes del
   confirmar; el confirmar es relleno primario o relleno rojo (`danger`) si es destructivo.
7. **Accesibilidad y tamaño**: objetivo táctil mínimo 44×44 px, foco visible, contraste AA en
   claro y oscuro, sin truncar a 360 px ni scroll horizontal, y orden lógico en RTL (se usan
   propiedades lógicas y el flujo flex respeta `dir`).
8. **Traducciones**: toda cadena nueva (como «Más» / `More`) va a los nueve idiomas del catálogo
   (`packages/i18n/locales/*.json` y `catalog.en.json`).

## Componentes compartidos

Los primitivos viven en `apps/admin/src/components/ui/action-dock.tsx` y su CSS en
`apps/admin/src/app/globals.css` (`.action-dock`, `.action-dock--card`, `.action-dock__start`,
`.action-dock__actions`, `.action-row`, `.action-dialog-actions`, `.action-overflow`). Se usan
tanto desde componentes React del panel como desde las páginas de módulo de `packages/*/admin`
(que aplican las mismas clases CSS) y desde la PWA.

| Pieza | Uso |
| --- | --- |
| `ActionDock` + `ActionDockStart` + `ActionDockActions` | Pie fijo de formularios y detalles: destructivo/cancelar al inicio, secundarias y primaria agrupadas al final. `className="action-dock--card"` lo integra en una tarjeta del panel. |
| `ActionRow` | Fila de acciones al final de una sección o tarjeta, alineada a la derecha. En el panel, `FormActions` la conserva como alias con las clases históricas. |
| `DialogActions` | Pie de diálogo/hoja: `Cancelar` (texto/ghost) antes del confirmar (`primary` o `danger`). |
| `ActionOverflowMenu` | Menú «Más» con `<details>` nativo; conserva formularios/enlaces de cada acción y se cierra con Escape, clic fuera o al elegir un elemento. |
| `Button` (`danger`) | Variante rellena roja reservada al confirmar acciones destructivas; `destructive` sigue siendo el outline rojo suave para el disparador aislado. |

En la PWA, las clases de apoyo son `.app-btn--text` (cancelar en texto), `.app-btn--danger-soft`
(destructivo aislado) y `.app-btn--icon` (objetivo de 44 px para un icono). `.app-fin-actions`,
`.app-fin-budget-actions` y `.action-dock` alinean a la derecha y `.app-fin-edit-actions` dejó de
repartir botones a ancho completo.

## Dónde se aplicó

- **Papeles**: formulario de crear/editar, detalle (dock con eliminar al inicio; editar/archivar
  como secundarias; renovar/fin de renovación como primaria; en renovación en curso las acciones
  extra pasan por «Más») y panel del módulo (formulario y detalle).
- **Fechas**: formulario de evento, detalle, calendario/listado de la PWA, Google Calendar
  (ajustes y bloque del detalle de evento con acción secundaria compacta y tarjeta de estado),
  acciones del detalle y formulario del panel, y filas de próximos eventos.
- **OweNo**: hojas de gasto, pago, nuevo grupo, miembros, enlace, salir y borrado; acciones del
  grupo y formularios del panel de grupos.
- **Finanzas**: altas y edición de movimientos/cuentas/presupuestos, importación (pasos y
  confirmación), filtros, acciones del panel (cuentas, cuentas bancarias, reglas, presupuestos,
  recurrencia, importación) y configuración de IA de finanzas.
- **NotNow/Todo**: crear/editar tarea y lista, ajustes del grupo, detalle de tarea, poder,
  borrado con confirmación, hoy/listas y peticiones.
- **Ajustes y administración**: dispositivos, conexiones, notificaciones, cierre de sesión,
  formularios de claves, invitaciones, miembros, categorías, módulos, ajustes y diálogos de
  confirmación; panel del módulo de ajustes.
- **Landing/AI**: los diálogos y botones de la guía de conexión mantienen la alineación a la
  derecha y los 44 px.
- **Panel y PWA**: el panel renderiza en cliente las ramas condicionales de Papeles (fecha →
  alertas → editor de días; modo de número → nuevo número) y la PWA conserva el descarte
  protegido, el foco modal y los anuncios de éxito con `role="status"`.
- **Google Calendar**: la vuelta del consentimiento en Android distingue espera, comprobación,
  conectado y no completado con cancelar/reintentar; la PWA muestra la última sincronización en
  la zona del perfil, pide confirmación al desconectar y anuncia el resultado con `role="status"`.
- **Contraste**: el lavado del degradado claro baja al 6 % en Android y web para que el acento
  (4,61:1) y el texto secundario (5,13:1) cumplan AA; el resto de pares mantiene su contraste.
- **Login PWA**: mostrar/ocultar contraseña con etiqueta dinámica y 44 px, manteniendo el foco,
  y errores/avisos en regiones `role="alert"`/`status`.

## Pruebas

- `apps/admin/src/components/ui/action-dock.test.tsx`: orden primario al final, destructivo al
  inicio, fila de sección, pie de diálogo y menú «Más».
- `apps/admin/src/components/ui/action-dock.css.test.ts`: contrato CSS del dock fijo, objetivo de
  44 px, fila de acciones, pie de diálogo y dock de la PWA por encima de las pestañas.
- `apps/admin/src/components/ui/button.test.tsx`: variante `danger` rellena y objetivo de 44 px.
- `apps/admin/src/components/ui/form.test.tsx`: `FormActions` conserva alineación a la derecha,
  altura mínima y separación.
- Comportamiento por pantalla en los tests existentes de PWA, panel y páginas de módulo; los
  tests de `apps/admin` se ejecutan con `pnpm --filter admin test`.
- `login-form.interaction.test.tsx`, `google-forms.interaction.test.tsx`,
  `document-form-fields.interaction.test.tsx` y
  `paper-detail-actions.interaction.test.tsx` cubren el interruptor de
  contraseña, la confirmación de desconexión, las ramas condicionales del panel
  y los avisos `role="status"` de Papeles.
