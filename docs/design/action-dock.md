# Estándar de botones de acciones al pie (Android)

Referencia visual: [`mockups/action-buttons`](../brand/mockups) y el mockup aprobado por el
propietario (`action-buttons/index.html`). Aplica a toda pantalla, hoja o diálogo de Android que
tenga acciones de nivel de pantalla al pie; la barra de navegación inferior (`AppBottomBar`) queda
fuera de este estándar.

## Reglas

1. **Dock fijo al pie.** Fondo `surface`, filete superior de 1 dp (`border`) y padding para el área
   segura del sistema (`navigationBarsPadding` en pantallas completas y hojas; las pantallas de
   módulo ya viven sobre `AppBottomBar`, que absorbe la barra del sistema). Permanece fijo mientras
   el contenido hace scroll; nunca flota sobre el contenido.
2. **Una sola acción primaria**, rellena con el color de acción del tema (`primary`, que dentro de
   un módulo es el color del módulo) y siempre en el extremo final (derecha en LTR).
3. **Secundarias agrupadas** a su izquierda, como máximo dos, con separación de 8 dp; estilo suave
   (`Secondary`) o neutro (`Ghost`). Si hay más de tres acciones en total, las extra se pliegan en
   un menú **«Más»** (`ActionDockRow` lo hace automáticamente).
4. **Destructivo aislado al inicio**, en el extremo opuesto a la primaria, como botón rojo suave o
   icono con `contentDescription`; siempre con confirmación previa. En diálogos y hojas la
   confirmación destructiva es un botón relleno rojo (`Danger`).
5. **Formularios:** «Cancelar» como acción de texto a la izquierda y la primaria a la derecha. Una
   única acción puede ir a la derecha (el ancho completo solo se reserva a formularios de una sola
   acción cuando el diseño lo pide, como el acceso de Login).
6. **Diálogos y hojas:** fila de acciones alineada a la derecha, «Cancelar»/descarte como texto a
   la izquierda de la confirmación rellena (roja si es destructiva). En hojas con
   `AppSheet`/`AppFormSheet` la fila queda fija bajo el contenido desplazable. Los `AlertDialog`
   de Material conservan su colocación y usan `DialogConfirmButton`/`DialogDismissButton`.
7. **Accesibilidad y tamaño:** objetivo táctil mínimo 44×44 dp, texto etiquetado con icono cuando
   ayuda, sin truncar a 360 dp (las filas usan `FlowRow` y envuelven la línea si no caben), sin
   scroll horizontal, contraste AA en claro y oscuro, y orden reflejado en RTL usando
   inicio/fin (`leading`/`actions`) en lugar de izquierda/derecha fijos.

## Componentes compartidos

`apps/android/app/src/main/java/com/rferic/zero27apps/ui/components/BottomActionDock.kt`:

- `DockAction` + `DockActionStyle`: `Primary`, `Secondary`, `Ghost`, `Text`, `Destructive`,
  `Danger`.
- Constructores cortos: `primaryDockAction`, `secondaryDockAction`, `ghostDockAction`,
  `textDockAction`, `destructiveDockAction`.
- `ActionDockRow`: la jerarquía y maquetación sin la superficie ni el área segura; se usa dentro
  de hojas, diálogos y secciones con acciones.
- `BottomActionDock`: superficie del dock con filete y padding de área segura; envuelve a
  `ActionDockRow`.
- `DockActionButton`: botón individual con los estilos y el objetivo táctil común.
- `DialogConfirmButton` / `DialogDismissButton`: botones para los huecos `confirmButton` y
  `dismissButton` de `AlertDialog`/`DatePickerDialog`.

`AppSheet` y `AppFormSheet` usan la misma fila de acciones y aceptan `footer` para filas propias;
`AppAlertDialog` sigue envolviendo `AlertDialog` con la superficie del producto. Los formularios
de alta y edición de toda la app se abren en una hoja inferior `AppFormSheet` sobre la lista o la
ficha; ver [`bottom-sheet-forms.md`](bottom-sheet-forms.md).

## Qué se queda en línea

Las acciones compactas de una tarjeta o fila (iconos de editar/borrar, enlaces de texto, chips de
selección, acciones de paginación o de selector dentro de un formulario) se quedan dentro del
contenido; solo las acciones de nivel de pantalla (detalle, formulario, resultado, tablero de
acciones) pasan al dock. La barra de navegación inferior no cambia.

## Pruebas

- `ui/components/BottomActionDockTest.kt`: orden primaria/destructiva, agrupación, desbordamiento
  «Más», RTL, diálogo y ancho de 360 dp.
- `ui/screens/BottomActionScreenSmokeTest.kt`: humo de NotNow y OweNo.
- Las suites existentes de Papers, Dates y Finanzas comprueban el dock en sus pantallas y hojas.
