# Pantalla Módulos: lista viva (dirección B)

Aprobada por el propietario a partir del mockup `modules-redesign` (dirección **B · Lista viva**).
Es el mismo patrón en Android (`ModulesScreen`) y en la PWA (`/app/modules`): una sola columna en
el orden del panel, una fila por módulo activo, estado en vivo y un dock **Añadir** que abre las
acciones de los módulos. Sustituye a la cuadrícula de dos columnas con la versión `v1.x`; la
cuadrícula antigua (`ModuleGrid`) solo queda como respaldo de Inicio cuando ningún módulo aporta
widget.

## Estructura

1. **Cabecera**: título «Módulos» y subtítulo con el número de módulos activos («5 módulos
   activos», «1 módulo activo», «Sin módulos activos»).
2. **Lista** (`app-modlist` en la PWA; `LazyColumn` en Android): una fila por módulo activo, en el
   orden del panel. Cada fila lleva el icono del módulo en su tile teñido con su color
   (`branding.color`), el nombre, el estado en vivo, el contador cuando existe y el chevron
   (espejado en RTL). La fila completa abre `/app/<key>` (PWA) o el módulo (Android).
3. **Estado en vivo**: sale del widget de dashboard que el servidor ya resuelve para Inicio
   (`GET /api/v1/me/dashboard?surface=app`), sin peticiones nuevas ni datos inventados:
   - OweNo: número de grupos activos («3 grupos»).
   - NotNow: tareas abiertas («4 tareas abiertas»), con el número como contador; «Nada
     pendiente» si es 0.
   - Finanzas: gasto del mes formateado con la moneda del widget + «Gasto del mes».
   - Fechas: «Próximo: {título}» o «No hay próximos eventos.».
   - Papeles: «Próxima renovación: {documento} · {n} días» (o sin días si vence hoy); en tono de
     aviso cuando quedan 30 días o menos; «Sin caducidad» si no tiene fecha.
   - Un módulo sin widget o con un widget desconocido muestra el detalle, la etiqueta o el valor
     que traiga el widget; si no hay dato, la fila queda con nombre e icono, sin estado.
   En la PWA el widget se lee con `loadAppModulesWithWidgets` (los módulos son obligatorios y el
   dashboard es best-effort: si falla, la lista se pinta sin estados en vez de ocultar módulos).
   En Android el estado del widget ya viajaba en `AppState.SignedIn.widgets`.
4. **Dock Añadir**: sigue el estándar de [`docs/conventions/action-buttons.md`](../conventions/action-buttons.md)
   (una primaria rellena a la derecha, 44 px, sobre la barra de pestañas, sin flotar sobre el
   contenido; en Android `BottomActionDock(navigationBarsPadding = false)`, en la PWA
   `ActionDock` con las clases `.app-tabs-layout .action-dock`). Solo aparece si hay al menos un
   módulo activo con `app_actions`; abre la hoja compartida de acciones (`ModuleActionsSheet` en
   Android, `ActionSheet` en la PWA), la misma que usa el FAB de Inicio. Buscar o filtrar la lista
   no recorta las acciones de la hoja.
5. **Estados**: sin módulos activos se muestra el estado vacío con icono, título, explicación y la
   nota de que la app no tiene tienda (sin buscador ni dock). Con 8 o más módulos y un filtro o
   búsqueda sin coincidencias se muestra «Sin resultados», su explicación y el botón
   **Borrar filtros** (44 px), que limpia búsqueda y filtro.

## Escala (umbral aprobado: 8 módulos activos)

Con **menos de 8 módulos activos** no hay buscador ni filtro y las filas son cómodas: mínimo
76 px, tile de 46 px, icono 24 px, nombre 15,5 px/20, estado 12,5 px/17 (máximo 2 líneas).

Desde **8 módulos activos**:

- **Densidad compacta**: filas de mínimo 62 px, tile de 40 px, icono 21 px, nombre 14,5 px/18,
  estado 12 px/16 con máximo 2 líneas (el texto largo se recorta con puntos suspensivos). El
  objetivo táctil sigue siendo la fila completa, muy por encima de 44 px. Con 12 módulos no se
  comprime más: se prefiere el scroll a una fila ilegible.
- **Buscador sticky** en la parte superior de la lista, bajo la cabecera (que se desplaza): campo
  de 44 px, `input type="search"` / `BasicTextField` con `ImeAction.Search`, texto de 16 px en la
  PWA para evitar el zoom de iOS, botón de borrar de 44 px y contador vivo (`role="status"` /
  `liveRegion`) con el formato «{mostrados} de {total} módulos». Filtra por nombre **o** por el
  texto del estado visible, ignorando mayúsculas y acentos; nunca reordena.
- **Chip «Con novedades»**: aparece solo si hay algún módulo con noticias (contador o aviso), con
  su recuento entre paréntesis y estado pulsado (`aria-pressed` / `toggleable`). Deja los módulos
  con contador o con renovación próxima (30 días o menos). Se combina con la búsqueda; no
  reordena por urgencia para que la lista no salte cuando cambia un contador.
- **Orden**: siempre el del panel (`sort_order`); ni el buscador, ni el chip, ni la densidad
  cambian el orden. Si el catálogo crece más allá de 12 módulos, la siguiente palanca sería un
  campo de grupo en el manifest para secciones, no decisiones locales.

## Lógica de módulos que no cambia

Solo se muestran los módulos activos que el servidor entrega a la app (`/me/modules` y
`activeModules`); los desactivados siguen sin aparecer ni ofrecer acciones. No se tocan permisos,
concesiones ni el orden del catálogo. En el panel, los módulos desactivados siguen su regla
actual (fila atenuada que abre sus Ajustes).

## Tokens, accesibilidad e idiomas

- Identidad D: `--background`, `--surface`, `--border`, `--foreground`, `--muted-foreground`,
  `--warning`, `--accent`; el color de cada módulo entra por `--tile-tone` desde
  `moduleToneStyle`/`moduleAccentFor`, con tinte al 14 % en el tile y al 16 % en el contador.
- Claro y oscuro con los mismos tokens; el estado urgente no depende solo del color (el texto del
  estado lo explica).
- Objetivos táctiles de 44 px como mínimo en filas, buscador, borrar, chip, botón de filtros y
  dock; iconos decorativos con `aria-hidden`/`contentDescription = null`, contador oculto a
  lectores (el estado ya lo dice).
- RTL: propiedades lógicas en CSS y chevron espejado; en Android `Icons.AutoMirrored`.
- 9 idiomas (`en`, `es`, `ca`, `gl`, `eu`, `pt`, `fr`, `it`, `de`): las cadenas nuevas de la PWA
  viven en `packages/i18n/catalog.en.json` y sus 8 ficheros de locale; las de Android en
  `ui/i18n/Strings.kt`. Los textos de los widgets de Fechas y Papeles se traducen con los locales
  del propio módulo, como en Inicio. El estado vacío y el de sin resultados también están en los
  nueve idiomas.

## Archivos

- PWA: `apps/admin/src/app/app/(tabs)/modules/page.tsx`,
  `apps/admin/src/components/app/modules/module-list.tsx`,
  `apps/admin/src/lib/app/module-status.ts`, `apps/admin/src/app/app/app.css`,
  `apps/admin/src/lib/app/modules.ts` (`loadAppModulesWithWidgets`).
- Android: `apps/android/app/src/main/java/com/rferic/zero27apps/ui/screens/ModulesScreen.kt`,
  `.../ui/screens/ModuleStatus.kt`, `.../ui/components/ModuleActionsSheet.kt`,
  `.../ui/AppRoot.kt`, `.../ui/i18n/Strings.kt`.
- Pruebas: `apps/admin/src/app/app/(tabs)/modules/page.test.tsx`,
  `apps/admin/src/lib/app/module-status.test.ts`,
  `apps/admin/src/components/app/modules/module-list.interaction.test.tsx`,
  `apps/android/app/src/test/java/com/rferic/zero27apps/ui/screens/ModulesScreenTest.kt`,
  `.../ui/screens/ModuleStatusTest.kt`, `.../ui/i18n/AppStringsTest.kt`.
