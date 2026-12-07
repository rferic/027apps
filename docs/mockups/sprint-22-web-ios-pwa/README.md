# Mockup — Web de iPhone como PWA

**Sprint:** 22 · **Tarea:** [01](../../tasks/sprint-22-web-ios-pwa/task-01.md)
**Spec:** [`2026-12-06-web-ios-pwa-design.md`](../../superpowers/specs/2026-12-06-web-ios-pwa-design.md)
**Plan:** [`2026-12-06-web-ios-pwa.md`](../../superpowers/plans/2026-12-06-web-ios-pwa.md)
**Estado:** pendiente de aprobación del propietario (puerta del sprint). Esta revisión sustituye el
lenguaje visual de la primera entrega por el de la app Compose; el historial queda en git.

## Cómo verlo

Abrir [`index.html`](index.html). No carga fuentes, scripts ni hojas externas: todo vive en el
fichero y funciona sin red.

- **En el móvil:** selector nativo de pantalla agrupado (App, OweNo, NotNow, Entrada y estados), dos
  flechas de 44 px y el botón de tema. Cada pantalla se alcanza en dos toques como mucho.
- **En el escritorio:** todas las pantallas como chips; las flechas izquierda/derecha del teclado
  también cambian de pantalla.
- **Enlace directo:** `index.html?screen=owe-detalle&theme=dark` (también `#owe-detalle`). Tema:
  `system` (defecto), `light` o `dark`.
- Cada marco mide **390 × 844**. En un móvil el marco ocupa el ancho disponible y el contenido se
  desplaza dentro del teléfono.
- La barra inferior navega de verdad: Inicio, Módulos y Ajustes. Las tarjetas abren su pantalla y
  ‹ vuelve. El selector de tema de Ajustes cambia el mockup; el switch «Mostrar hechas» enseña las
  tareas completadas.
- El **FAB** de Inicio abre **Inicio · añadir**, el estado con la hoja de acciones de los módulos
  abierta. También se puede abrir directamente desde el selector de revisión.
- **Sin red** y **Vacío** se abren desde la barra de revisión: son estados, no destinos. La barra de
  revisión no es UI del producto; el teléfono sí.

Los textos de demo están en español porque es el idioma de revisión; en producto salen de
`packages/i18n` (9 idiomas, inglés como clave). La familia y los importes son inventados.

## Qué se alineó con Compose

La primera entrega usaba los tokens del admin y una composición propia: radios 12/8, tipografía de
13/14 y una barra inferior de estilo iOS. Esta revisión deriva del código Android y cambia cuatro
cosas de raíz: **radios, tipografía y alturas de línea, densidad y barra inferior**. También añade el
lavado de fondo de `appGradient` y el **FAB de Inicio con su hoja de acciones**.

Las líneas citadas son las del árbol de este sprint; cuando importa, la frase de código acompaña a
la referencia para que siga siendo verificable.

### Tipografía

`Theme.kt:88-97` parte de la tipografía M3 por defecto y recorta cinco alturas de línea. El mockup
usa esa escala y aplica a cada tamaño el line height de su estilo:

| Estilo | Tamaño / línea | Uso en el mockup | Fuente |
|---|---|---|---|
| `bodyLarge` | **16 / 20** | Texto base, nombre de grupo, mensajes | `Theme.kt:91` |
| `bodyMedium` | **14 / 18** | Títulos de fila, selects, campos | `Theme.kt:92` |
| `labelLarge` | **14 / 20** | Botones M3 (M3 por defecto, sin recorte) | `Theme.kt` (base M3) |
| `bodySmall` | **12 / 16** | Secundarios, subtítulos, tabs | `Theme.kt:93` |
| `labelSmall` | **11 / 14** | Metadatos, tags, etiquetas y nav | `Theme.kt:94` |
| `titleLarge` | **22 / 26** | Referencia de título de sección | `Theme.kt:95` |

Los tamaños explícitos de cada pantalla se conservan: 20 para la cabecera de módulo, 24 para
«Módulos», 26 para «Ajustes», 30 para el valor de un widget, 38 para el total del resumen, 15 para la
tarjeta de tarea, 13 para el título de un movimiento, 11 para un tag y 9 para la acción de la tarjeta
de tarea. No se inventó una escala nueva.

> **Límite del navegador:** un valor de 30 sp con la caja de línea de 20 sp del código se recorta en
> CSS. Los números grandes y los títulos de 24/26 usan cajas propias (30/30, 24/28 y 26/26); el resto
> de estilos sí lleva las alturas exactas. Véase «Lo que no es trasladable».

### Radios

Recuento real en `ui/`: 16 dp es el dominante en tarjetas; 14, 12 y 10 en controles. El mockup los
aplica así:

| Radio | Piezas | Código |
|---|---|---|
| **16** | Tarjetas, grupos, widgets, tareas, ajustes | `OweNoScreen.kt:1113`, `TodoTaskCard.kt:98`, `HomeScreen.kt:318` |
| **14** | Botones con shape explícito, caja de tabs, tarjetas de solicitud | `OweNoScreen.kt:1430`, `TodoRequestsScreen.kt:64`, `TodoGroupScreen.kt:386` |
| **12** | Movimientos, selects, ranking, botón de actualización | `OweNoScreen.kt:1971`, `SettingsScreen.kt:425`, `TodoPowerScreen.kt:322` |
| **10** | Tiles, píldoras, tab seleccionado, chip «+ Gasto» | `OweNoScreen.kt:1166`, `TodoShared.kt:76`, `OweNoScreen.kt:334` |
| **18** | Tarjeta de módulo | `ModulesScreen.kt:117` |
| **24** | Tarjetas del resumen de OweNo | `OweSummaryScreen.kt:155` |
| **28** | Hoja modal, arriba | `AppSheet.kt` (M3 `ModalBottomSheet`) |
| **999** | Avatares, badges, anillos | — |

`apps/admin/tokens.json` declara radios 12/8, pero no son los de la app: el mockup sigue el código
Compose, no el JSON del panel. Dos `Button` no pasan `shape` y conservan la forma **pill** de M3:
«Añadir gasto» (`OweNoScreen.kt:1350`) y el reintento de `FailureScreen` (`AppRoot.kt:593`). El resto
de botones usa 14.

### Barra inferior M3

`AppRoot.kt:732-771`: `NavigationBar` con `tonalElevation = 0`, contenedor `surface`, etiqueta de
**11 sp**, iconos de 24 (el de Módulos, 20) y un **indicador pill de 64 × 32** en `muted` detrás del
icono. Seleccionado en `accent`; no seleccionado en `mutedForeground`.

El mockup reproduce los 80 dp de alto, el pill, la etiqueta y los colores. No dibuja el borde
superior que tenía la versión anterior ni elevación tonal. La fila de actualización va encima de la
barra, dentro del `bottomBar` de Compose: fondo `accent` al 14 %, padding 20/10 y texto de 12.

### FAB y hoja de acciones

`AppRoot.kt` es el único sitio de la app con un `FloatingActionButton` (no hay ninguno en
`ui/screens/`). Las acciones se juntan en **`AppRoot.kt:656`** con
`state.modules.flatMap { it.appActions }`. El FAB se pinta en el `Scaffold` (**690-704**) solo si
`actions.isNotEmpty() && openModule == null && tab == 0`; es de 56, forma 16, `containerColor =
accent` y `contentColor = background`.

Al pulsarlo abre un `ModalBottomSheet` (**890-941**) con una fila por acción: tile de 36/10 en
`successSubtle` con un `+` accent de 18, y etiqueta de 14/20 semibold, con 12 de padding vertical.
Los manifiestos aportan `add_expense` (OweNo) y `new_task` (NotNow), que en la app se traducen como
«Añadir gasto» y «Nueva tarea». El mockup los enseña en **Inicio · añadir**; cada fila lleva al
módulo, porque el formulario de alta no está en el inventario.

### Densidad

| Pieza | Valor Compose | Dónde |
|---|---|---|
| Padding lateral de pantalla | **20** | `HomeScreen.kt:67`, `ModulesScreen.kt:73`, `SettingsScreen.kt:113` |
| Separación de pantalla | **14** (Home, Módulos, Ajustes) · **12** (OweNo, listas) | `HomeScreen.kt:68`, `OweNoScreen.kt:614` |
| Padding de tarjeta | **16** | `HomeScreen.kt:320`, `ModulesScreen.kt:119`, `TodoModuleScreen.kt` |
| Fila de grupo | **84 mínimo**, tile 36/10 | `OweNoScreen.kt:1116`, `:1166` |
| Avatar de perfil / miembros | **44** / **32** | `HomeScreen.kt:124`, `OweNoScreen.kt:1510` |
| Tarjeta de tarea | **16**, estado 48, acción 66 | `TodoTaskCard.kt:98`, `:274`, `:313` |
| Movimiento | Tarjeta 12, padding 12, tile 30/10 | `OweNoScreen.kt:1971-1980` |
| Lista de tareas | Separación **8**, lateral 20 | `TodoMyTasksScreen.kt:59-62` |
| Solicitudes | Lateral **16**, tarjeta 14/12 | `TodoRequestsScreen.kt:53-66` |
| Hoja modal | Padding **20**, asa **36 × 4**, título **17** | `AppSheet.kt:88-94` |

### Fondo

`AppRoot.kt:690-691` pinta `appGradient` (`Theme.kt:100-104`); la línea 691 del árbol actual es
`modifier = Modifier.background(appGradient(palette))`. Acento al **24 %** arriba, `background` al
**45 %**. El mockup usa ese lavado en las 14 pantallas y el estado del FAB. En claro
tiñe de verde casi la mitad superior; en oscuro, de verde profundo.

## Inventario

| # | Pantalla | Se lee como | Qué fija | Tarea |
|---|---|---|---|---|
| 1 | **Inicio** | `HomeScreen` | Saludo 13/20, avatar 44, `OweNoHomeCard` y `WidgetCard` | 04, 05 |
| 1b | **Inicio · añadir** | `Scaffold` FAB + `ModalBottomSheet` | FAB 56 accent, hoja con las acciones de los módulos | 04, 05 |
| 2 | **Módulos** | `ModulesScreen` | Título 24, rejilla 2×, tarjeta 18/16, tile 52/14 | 04, 05 |
| 3 | **OweNo · grupos** | `OweNoScreen → Groups` | Fila 84, saldo como tercera línea, «Nuevo grupo» TextButton | 06 |
| 4 | **OweNo · detalle** | `OweNoScreen` | BalanceStrip, 4 tabs 14/10, actividad, saldos, resumen | 06 |
| 5 | **OweNo · miembros** | `MembersTab` | Una tarjeta 16, filas 14/8, avatar 32, salir TextButton | 07 |
| 6 | **OweNo · ajustes** | `AppSheet` (no hay pantalla) | Hoja 28, asa, título 17, campos y destructiva | 07, 08 |
| 7 | **NotNow · listas** | `TodoHeader` + `TodoModulePane` | Cabecera 20/48, «Mis tareas» primero, anillo 34/3 | 09 |
| 8 | **NotNow · mis tareas** | `TodoMyTasksPane` + `TodoTaskCard` | Switch, tarjeta 16, estado 48, acción 66, tags 11 | 09 |
| 9 | **NotNow · tarea** | `TodoTaskDetailSheet` | Hoja, título 17, filas 104/12/13, acciones 48 | 09 |
| 10 | **NotNow · peticiones** | `TodoRequestsPane` + `TodoPowerPane` | Pills 10/44, tarjeta 14/12, podio 128/100/80 | 10 |
| 11 | **Ajustes** | `SettingsScreen` | Título 26, tarjetas 16, selects 12/44, versión | 11 |
| 12 | **Instalar en Safari** | Pantalla web | URL, hoja de compartir, guía de tres pasos | 02, 03, 13 |
| 13 | **Sin red** | `FailureScreen` + cascarón PWA | Marca 26, mensaje 16/20, reintento | 02, 04 |
| 14 | **Estado vacío** | `LoadingState` | Texto 13 sin tarjeta ni icono | 04, 05 |

## Lo que no es trasladable

1. **La fuente.** Compose pinta Roboto en Android. Sin dependencias externas no se puede incrustar;
   el mockup usa la pila del sistema, que en iPhone es SF Pro. Los tamaños y las líneas coinciden; los
   glifos y algunos anchos, no.
2. **El dispositivo.** El marco sigue siendo un iPhone de 390 × 844 con indicador de inicio, como pide
   el brief. Android no tiene ese indicador: tiene barras o gesto del sistema. Ni las safe areas ni
   `100dvh` son iguales.
3. **Botones y ripple.** Un `Button` M3 mide 40 dp visibles con un objetivo táctil de 48. El mockup
   usa 40 visibles y un `::after` que lleva el área a 48; no hay ripple, elevación ni háptica.
4. **Cajas de texto.** Un valor de widget de 30 sp hereda la caja de 20 sp de `bodyLarge` en Compose.
   En CSS eso se recorta; los números grandes y los títulos de 24/26 usan 30/30, 24/28 y 26/26. Son
   desviaciones de render, no de escala.
5. **Color de módulo.** NotNow es índigo en su `branding.color`; el índice no está en
   `apps/admin/tokens.json`. El mockup lo deja monocromo para no inventar un token.
6. **Actualización.** En Android la fila ofrece instalar un APK; aquí representa el service worker en
   espera y ofrece «Instalar/Actualizar». El sitio y el tamaño son los mismos.
7. **Ajustes de grupo de OweNo.** No existe una pantalla Compose: se edita con hojas. La pantalla 6
   reproduce la forma de `AppSheet` —28, asa, 17, cuerpo 20—; los campos son una propuesta, no una
   pantalla existente. El import es el selector de fichero del navegador.
8. **Peticiones y power.** El brief pide una sola pantalla para las dos cosas; Compose las separa en
   `TodoRequestsPane` y `TodoPowerPane`. Se apilan con su propio lenguaje (pills 10/44 y podio
   128/100/80); en la app serían dos paneles.
9. **El panel de una lista de NotNow.** La app abre un grupo con sus tareas, su switch y «Nueva
   tarea»; ese panel no está en el inventario aprobado. Por eso las tarjetas de lista son estáticas y
   la tarea se abre desde «Mis tareas».
10. **La guía de Safari.** Es una pantalla web, no Compose. Conserva la URL, la hoja de compartir y
    la barra de Safari porque es lo que verá el iPhone; imitarla con Material sería mentir.
11. **El estado sin red.** Compose tiene una `FailureScreen` sin barra; la PWA debe enseñar el
    cascarón cacheado. Se combinan: lenguaje de la FailureScreen dentro del cascarón navegable.
12. **Ajustes web.** «Instalar en iPhone» y «Dispositivos» son propios de la PWA. Compose usa una
    fila de migración a un teléfono nuevo que aquí no tiene sentido.
13. **Logos e imágenes.** Los módulos reales traen logos; el mockup usa glifos del sprite. No se
    descargan activos.
14. **Las acciones del FAB.** «Añadir gasto» y «Nueva tarea» abren el alta real en la app; el mockup
    lleva al módulo porque el formulario de alta de cada módulo no está en el inventario aprobado.

## Contraste y accesibilidad

- Texto sobre superficie: `mutedForeground` 5,98:1 en claro y 5,9:1 en oscuro. Acento 5,37:1 (claro)
  y 8,46:1 (oscuro). Píldoras de estado entre 4,52:1 y 5,12:1 tras ajustar el tinte.
- El acento sobre el lavado del gradiente (arriba) baja a ~3,6:1 en claro. Es el resultado de aplicar
  el 24 % del código; el texto sobre tarjetas y hojas sí cumple AA. Si se exige AA también sobre el
  lavado, hay que bajar el gradiente en la app, no solo en el mockup. Queda anotado, no oculto.
- Foco visible con `:focus-visible` y `aria-current`/`aria-selected` donde aplica.
- Revisado con render headless a **390 px y 1200 px**: `scrollWidth == clientWidth` en las 15
  superficies (14 pantallas + el estado del FAB), sin scroll horizontal, y ningún objetivo táctil
  por debajo de **44 px**, contando el área extendida de los botones. La navegación, las tabs, el
  switch y el selector de tema se probaron con eventos reales.

## Qué no cubre, a propósito

- Login, alta por invitación y migración por QR: reutilizan `/invite/[token]`.
- El asistente completo de importación de Splitwise (tarea 08), más allá de su entrada.
- El panel de tareas de una lista de NotNow y la temporada archivada; la clasificación vive dentro
  de peticiones.
- Push web (tarea 12, puerta aparte), notificaciones del sistema y widgets de iOS.
- Administración de la instancia: en iPhone se usa el panel; no hay pantalla admin en `/app`.
- Android y escritorio: en Android se va a la app; el escritorio conserva la landing.
- Capturas PNG: el HTML navegable es el artefacto de revisión.

## Cómo se aprueba

1. Abrir `index.html` desde el móvil y recorrer las 14 pantallas y el estado del FAB con el selector, en claro y oscuro.
2. Anotar los cambios sobre el HTML; cualquier cambio de este documento o de las pantallas exige una
   nueva aprobación.
3. El propietario aprueba por escrito. Solo entonces empieza la tarea 02.
