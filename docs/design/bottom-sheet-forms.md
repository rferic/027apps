# Formularios de alta y edición en hoja inferior (Android)

Patrón único de la app Android para los formularios de creación y edición
(NotNow/Todo, OweNo, Finanzas y, desde el item 257, también Fechas y Papeles):
el formulario no navega a una pantalla ni sustituye a la lista o la ficha, sino
que se abre como **hoja inferior modal** (`AppFormSheet`, la misma familia que
`AppSheet`) deslizándose sobre la pantalla que sigue debajo.

## Reglas

1. **La pantalla subyacente se conserva.** Abrir «Nuevo…» o «Editar» solo
   activa el estado de la hoja; la lista o la ficha siguen compuestas detrás.
2. **Título fijo y cuerpo desplazable.** La hoja lleva el título de la acción
   («Nuevo evento» / «Editar evento» en Fechas; «Nuevo documento» / «Editar
   documento» en Papeles), un cuerpo con `verticalScroll` que aloja todos los
   campos actuales (tipos, fechas, horas, recordatorios, participantes,
   categorías, alertas y días de recordatorio, adjuntos pendientes) y una fila
   de acciones fija al pie.
3. **Fila de acciones estándar.** «Cancelar» como texto a la izquierda y una
   única acción primaria rellena a la derecha («Crear evento» / «Guardar
   evento»; «Crear documento» / «Guardar cambios»), reutilizando
   `DialogDismissButton` / `DialogConfirmButton` dentro de `AppFormSheet` para
   no duplicar estilos ni tamaños táctiles.
4. **Cierre sin efectos y con cambios protegidos.** Sin cambios, descartar la
   hoja (arrastrar, tocar el fondo, atrás del sistema o «Cancelar») cierra el
   formulario sin enviar la petición ni perder el estado de la pantalla
   subyacente; los borradores pendientes se descartan al cerrar. Si el borrador
   difiere del inicial, arrastrar, tocar el fondo, atrás o «Cancelar» pide
   confirmación («Descartar cambios» / «Seguir editando») antes de cerrar. Con
   el guardado en curso la hoja no se puede cerrar y «Cancelar» se muestra
   deshabilitado; el botón primario queda inerte y muestra «Guardando…».
5. **Validación y errores dentro de la hoja.** Los errores de validación
   local (falta de título o categoría, fechas inválidas) y los errores del
   servidor se muestran en una banda fija encima del pie de acciones además de
   la asociación de campo en web; la hoja permanece abierta con los valores y
   archivos introducidos para corregir y reintentar, y nunca se limpia un valor
   inválido del editor de días de alerta.
6. **Guardado con éxito.** Cierra la hoja, aterriza en la ficha del evento o
   documento guardado con los datos persistidos y recarga las listas en
   segundo plano.
7. **Diálogos y selectores por encima.** Los selectores de tipo/categoría
   (`AppSheet`), los diálogos de fecha/hora, los avisos y la captura de cámara
   a pantalla completa se apilan sobre la hoja sin cerrarla; la cámara usa su
   propia ventana de diálogo para no quedar detrás de la hoja.
8. **Inset y teclado.** `AppFormSheet` ya aplica `imePadding`,
   `navigationBarsPadding`, ancho de 360 dp, RTL y los tokens de tema claro y
   oscuro; la hoja no añade colores ni tamaños propios.

## Controles y diálogos de la misma familia

- **Opciones excluyentes (renovación)**: `PaperRenewalSheet` usa grupos
  `selectableGroup` con `Role.RadioButton` y un `RadioButton` visible (no solo
  color) para número, origen de archivos y archivos del ciclo anterior; las
  acciones de foto/archivo van apiladas a ancho completo y el resumen final
  sigue igual.
- **Recordatorios (Fechas)**: cada fila respira en dos líneas (valor + unidad en
  radios en la primera, eliminar con objetivo de 48 dp en la segunda) y cabe a
  360 dp.
- **Días de alerta (Papeles)**: los prefijados anuncian `Días antes: {days}` y
  su estado seleccionado, eliminar mide 48 dp, un valor inválido permanece en el
  campo con foco y el error es una región viva.
- **Participantes (Fechas)**: búsqueda e invitado usan `label` visible (no
  `placeholder`), la ayuda del invitado va como `supportingText` y el número de
  coincidencias/seleccionados se anuncia.
- **Frase de paso**: `PaperPassphraseDialog` es un `Dialog` modal (foco inicial,
  atrás y scrim cierran, retorno de foco), con mostrar/ocultar en cada campo y
  error anunciado en región viva.
- **Resultado de restauración**: `PaperImportProgressCard` (spinner + región
  viva) y `PaperImportResultCard` (éxito, parcial o fallo con contador,
  mensaje de error y reintento que vuelve a pedir la frase de paso o el
  archivo).

## Implementación

- `ui/dates/DatesScreen.kt`: `DatesFormSheet` (antes `DatesFormPane`) se
  muestra cuando `formOpen` es true, sobre la lista (`Próximos`/calendario) o
  la ficha, y desmonta su borrador al cerrarse. Los selectores
  `DatesCategoryPickerSheet`, `DatesDateField` y `DatesTimeField` se abren como
  diálogos sobre ella.
- `ui/screens/PapersScreen.kt`: `PapersFormSheet` se muestra cuando `formOpen`
  es true, sobre `PaperPane.LIST` o `PaperPane.DETAIL` (se elimina
  `PaperPane.FORM`). `PaperCategoryPickerSheet`, `PaperDateField`,
  `PaperAlertDaysField`, `PaperPendingAttachmentsSection` y la cámara siguen
  dentro o encima de la hoja.
- Las pantallas de lista y ficha permanecen como pantallas completas con su
  `BottomActionDock`; solo cambia el formulario.

## Pruebas

- `ui/screens/DatesFormTest.kt`: campos, selectores y reglas del formulario en
  la hoja.
- `ui/screens/DatesScreenFormSheetTest.kt`: apertura sobre lista o ficha,
  cierre por «Cancelar» y por atrás sin peticiones, error de validación dentro
  de la hoja y guardado que aterriza en la ficha.
- `ui/screens/UxBatchAndroidTest.kt`: confirmación de descarte con borrador
  sucio (atrás y «Cancelar»), error de carga con «Reintentar» en próximos y en
  el mes, flechas del calendario con nombre y día seleccionado anunciado, y
  etiquetas de rol traducidas.
- `ui/screens/PapersScreenTest.kt`: apertura sobre lista o ficha, «Cancelar» y
  atrás sin peticiones, error de servidor dentro de la hoja y guardado que
  aterriza en la ficha con la lista recargada.
- `ui/papers/PaperPassphraseDialogTest.kt`: validación de frase y confirmación,
  foco/atrás modal, mostrar/ocultar con etiqueta anunciada.
- `ui/papers/PaperImportResultCardTest.kt` y `ui/papers/PaperExportImportMessagesTest.kt`:
  tarjetas de progreso, éxito, parcial y fallo con reintento y clasificación
  del resumen.
- `ui/papers/PaperAlertDaysFieldTest.kt`: prefijados con nombre completo,
  selección, objetivo de 48 dp y valor inválido conservado.
- `ui/screens/DatesFormTest.kt`: reflujo del recordatorio a 360 dp y etiquetas
  visibles/anuncios de participantes.
