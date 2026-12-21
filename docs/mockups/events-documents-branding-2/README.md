# Fechas y Papeles — propuestas de marca (ronda 2)

Módulos nuevos del repo: `events` (hoy `name: Events`, color provisional `rose`, versión `1.1.0`) y
`documents` (hoy `name: Documents`, color provisional `amber`, versión `1.1.0`). Las **claves
técnicas no cambian**: siguen siendo `events` y `documents`; el nombre canónico vive en el manifest
(`name`) y el de interfaz en español se siembra en `public_names` desde `locales/es.json`, sin tocar
la `key` ni la API (`docs/ai/module-system.md`).

El propietario **decidió los nombres**: `events` = **`Dates`** / «Fechas» y `documents` =
**`Papers`** / «Papeles». El **logo y el color siguen abiertos**. Tras su seguimiento se añadieron
**logos nuevos más elaborados** y **seis opciones de color válidas por módulo**, auditadas con ΔE00,
diferencia de tono y contraste frente a los módulos vivos (OweNo emerald, NotNow indigo, Finanzas
graphite), los tokens semánticos, la marca y entre los dos módulos nuevos. Como el propietario
esperaba un calendario para Dates, **Fechas estrena la familia calendario L–O** (sustituye a H–K en
su hoja) y **Papeles conserva H–K**. Recomendación actualizada: en Fechas, **M · calendario con
reloj**; en Papeles, **H · portapapeles con hoja**; colores recomendados **Fechas fuchsia**
(`#A21CAF` / `#E879F9`) y **Papeles cyan** (`#0E7490` / `#22D3EE`), con `ochre`, `olive`, `copper` y
`magenta` como opciones nuevas y `violet`, `sky` y `amber` solo como referencia histórica marcada.

Sobre la ronda 1 ([`../events-documents-branding/`](../events-documents-branding/), PR #520):

- **Nombres decididos.** `Dates` / «Fechas» y `Papers` / «Papeles» sustituyen a los provisionales
  `Events` / `Documents`.
- **Mockups de verdad.** En vez de elegir el color en una tabla, los módulos están pintados en
  pantallas reales maquetadas: [`mockups.html`](mockups.html), [`mockups.png`](mockups.png) y
  [`mockups-mobile.png`](mockups-mobile.png).
- **Más iconos.** Cuatro propuestas nuevas por módulo (D–G), distintas de las de la ronda 1 y de
  NotNow, OweNo, Finanzas y las pestañas.
- **Logos de calendario y más colores.** En Fechas, juego de calendario L–O (a petición del
  propietario, sustituye a H–K en la hoja limpia); en Papeles se mantienen H–K. Seis colores válidos
  por módulo (fuchsia, cyan, ochre, olive, copper, magenta), todos compatibles por parejas.
- **Más alternativas de color y auditoría.** `fuchsia` y `cyan` se suman a `violet`, `sky` y
  `amber`; cada candidato tiene ΔE00 CIEDE2000, Δh, contraste de icono/texto y veredicto contra
  todos los módulos y semánticos (sección «Colores y auditoría de colisiones»).
- **Imágenes pequeñas por opción.** [`mobile/`](mobile/) tiene diez imágenes ligeras: ocho de color
  (Fechas fuchsia/cyan/violet/sky y Papeles cyan/fuchsia/amber/sky) y dos de iconos D–G, pensadas
  para revisar desde el móvil.

Hoja de iconos, nombres y color: [`proposals.png`](proposals.png) (1600×6227). Fuente:
[`sheet.html`](sheet.html). Este directorio es solo documentación y diseño: no toca manifiestos,
código ni traducciones.

## Hoja de logos y color (aprobación pendiente)

Orden actual: **primero** el propietario acepta logo y color con esta hoja limpia, sin pantallas de
app ni panel; **después** se harán los mockups de módulo con lo aceptado y solo entonces se
implementará. Fuente: [`mobile/logos-colores.html`](mobile/logos-colores.html) (`?only=fechas` o
`?only=papeles`, 760 px, sin scroll horizontal).

| Imagen | Módulo | Qué enseña | Dimensiones | Peso |
|---|---|---|---|---|
| [`mobile/fechas-logo-color.png`](mobile/fechas-logo-color.png) | Fechas (`events`) · `Dates` / «Fechas» | Calendarios L–O (recomendado M · calendario con reloj) en 64 px y a 20 px; seis colores válidos; tira de la familia | 760×1840 | 251 314 B |
| [`mobile/papeles-logo-color.png`](mobile/papeles-logo-color.png) | Papeles (`documents`) · `Papers` / «Papeles» | Logos H–K (recomendado H · portapapeles con hoja) en 64 px y a 20 px; seis colores válidos; tira de la familia | 760×1854 | 250 367 B |

Cada hoja muestra sus cuatro logos en grande (64 px) y a 20 px sobre tile oscuro y fila clara, y
para cada uno de los seis colores su par claro/oscuro, icono a 20 px en ambas superficies,
contraste de icono y texto, ΔE00/Δh mínimos frente a los módulos y ΔE00 mínimo semántico. La tira de
familia usa la pareja recomendada **fuchsia + cyan** y comprueba que los cinco módulos no coinciden
(ΔE00 mínimo 16,9 / 21,0). Los mockups de módulo existentes (`mockups.html`/`mockups.png`), las
imágenes de módulo de `mobile/` y `mobile/papeles-logo-color.png` no se han tocado en este paso.

## Logos de calendario para Fechas (L–O) y logos de Papeles (H–K)

Logos de una tinta (`viewBox="0 0 24 24"`, `fill`/`stroke="currentColor"`), aptos como máscara CSS de
`ModuleIcon`. Evitan las formas de NotNow (nota con esquina y check), OweNo (dos círculos), Finanzas
(monograma F), las pestañas (casa, cuadrícula, engranaje) y las propuestas anteriores (A–G:
calendario/vela; hoja/sello/carné/carpeta; reloj de arena/banderín/despertador/copa; carpeta con
hoja/hoja con reloj/caja/sello de goma). Tras el aviso del propietario («Respecto a Dates esperaba un
logo de calendario o algo así»), **Fechas estrena familia calendario L–O** (sustituye a H–K en su
hoja); **Papeles conserva H–K**. Archivos SVG en este directorio. A 20 px, 1 unidad del `viewBox`
mide 0,833 px.

### Fechas (`events`) · familia calendario L–O

Calendario base de 17,6–18,0 × 16,2 u (14,7–15,0 × 13,5 px) con anillas, ranura de cabecera y
recorte interior; los H–K anteriores (entrada, campana, marcapáginas, regalo) quedan como
referencia en el directorio y en `mobile/options.html`, fuera de la hoja.

| Logo | Nombre | Concepto | Geometría y lectura honesta a 20 px |
|---|---|---|---|
| L | Calendario con corazón — [`events-l-heart.svg`](events-l-heart.svg) | Fecha del corazón: cumpleaños, aniversario o día querido marcado en el calendario. | Calendario de 14,7 × 13,5 px (15,7 px con las dos anillas de 1,7 px); ranura de cabecera de 11,3 × 1,0 px; cuatro casillas de 1,75 px; corazón recortado de 4,75 × 4,9 px. El calendario, las anillas y el corazón se leen; las casillas quedan como textura de días y el corazón destaca sin confundirse con una mancha. |
| **M** | Calendario con reloj — [`events-m-clock.svg`](events-m-clock.svg) | Fecha y hora: calendario de espiral con reloj superpuesto para próximos y recordatorios. | **Recomendado.** Calendario de 15,0 × 13,5 px con tres anillas abiertas de 3,0 px de diámetro y 1,25 px de trazo; ranura de 10,0 × 1,0 px; tres casillas de 1,83 px; reloj de 6,0 px con esfera calada de 3,9 px, agujas de 1,08 px y hueco de separación de 1,04 px. Las anillas, el reloj y el hueco se leen; las agujas se ven dentro de la esfera y el conjunto no se emborrona. |
| N | Calendario con campana — [`events-n-bell.svg`](events-n-bell.svg) | Recordatorio: fecha con campana y badajo. | Calendario de 14,7 × 13,5 px (15,6 px con dos anillas abiertas de 3,25 px y trazo de 1,33 px); ranura de 11,3 × 1,0 px; dos casillas de 1,58 px; campana recortada de 6,8 × 6,0 px con badajo de 1,9 px separado 0,83 px. La campana y el badajo se leen; las dos casillas son detalle fino; las anillas abiertas aportan el espiral. |
| O | Calendario con estrella — [`events-o-star.svg`](events-o-star.svg) | Fecha destacada: día señalado con estrella. | Calendario de 14,7 × 13,5 px (15,7 px con dos anillas de 1,7 px); ranura de 11,3 × 1,0 px; dos casillas de 1,75 px; estrella recortada de 5,75 px de ancho. La estrella y el calendario se leen; las dos casillas quedan como marcas de días. |


### Papeles (`documents`)

| Logo | Nombre | Concepto | Geometría y lectura honesta a 20 px |
|---|---|---|---|
| **H** | Portapapeles con hoja — [`documents-h-clipboard.svg`](documents-h-clipboard.svg) | Documentos ordenados y a mano: tablero, pinza y hoja con líneas. | **Recomendado.** Tablero de 12,7 × 14,5 px con marco de 1,8–2,7 px; ventana de 8,7 × 10,0 px; pinza de 6,0 × 3,7 px con ojo de 1,5 px; tres líneas de 1,0 px separadas 1,3 px. Tablero, pinza y líneas se leen; el ojo de la pinza es pequeño pero aporta el remache. |
| I | Pasaporte con globo — [`documents-i-passport.svg`](documents-i-passport.svg) | Documento oficial de identidad y viaje: libreta con globo. | Libreta de 11,7 × 16,7 px; globo calado de 7,2 px de diámetro con barras de 1,0 px; lomo de 0,83 px y línea inferior de 5,0 × 1,0 px. El globo y la forma de libreta mandan; el lomo de 0,83 px puede perderse en pantallas de baja densidad, pero no hace falta para leer pasaporte. |
| J | Pluma estilográfica — [`documents-j-pen.svg`](documents-j-pen.svg) | Firma, trámite o escritura: pluma y rasgo de firma. | Cuerpo diagonal de 4,0–4,3 px de ancho; plumín de 3,0 px; línea de firma de 1,2 px de grosor y 9,2 px de largo; el corte del plumín mide ≈0,6 px y el respiradero 1,1 px. La pluma y el rasgo se leen; el corte del plumín se integra en la punta a 20 px, pero la silueta diagonal y la firma bastan. |
| K | Maletín de documentos — [`documents-k-briefcase.svg`](documents-k-briefcase.svg) | Los papeles guardados y llevados: maletín con cierre. | Cuerpo de 15,3 × 11,0 px; asa de 1,6 px de trazo y hueco de ≈4,6 px; cierre central calado de 2,2 × 3,5 px con pestillo de 1,1 × 1,5 px; dos remaches de 1,2 px. Maletín, asa y cierre se leen claramente; los remaches son detalle de segundo nivel. |

## Seis opciones de color por módulo

Las seis opciones son válidas para los dos módulos y **compatibles entre sí por parejas**: cualquier
combinación Fechas + Papeles entre ellas cumple ΔE00 ≥ 12 y Δh ≥ 20° en ambos temas. La pareja más
ajustada es `ochre` + `olive` (ΔE00 12,7 / 14,3; Δh 23,3° / 21,6°); la recomendada sigue siendo
**fuchsia + cyan** (ΔE00 37,3 / 47,3; Δh 90,5° / 105,1°; contraste 1,18 / 1,36). No compartir color:
si un módulo elige una, el otro no puede repetirla.

Mismos umbrales que arriba: icono ≥ 3:1 en tile oscuro (color al 14 % sobre `#0E0F11`) y fila
`#ECEEF0`; texto ≥ 4,5:1 (tarjeta `#0E0F11` / fila `#ECEEF0`); ΔE00 ≥ 12 y Δh ≥ 20° frente a cada
otro módulo en ambos temas; ΔE00 ≥ 12 frente a cada semántico (`accent`, `brand`, `destructive`,
`success`, `warning`, `muted-foreground`). `fuchsia` y `cyan` ya existen como slots `--module-*`;
`ochre`, `olive`, `copper` y `magenta` son **tokens nuevos propuestos** que habría que añadir a
`MODULE_COLORS` y `globals.css` si se eligen (cambio de código futuro, fuera de este PR).

| Color | Claro / oscuro | Icono tile / fila | Texto fila | ΔE00 vs OweNo (L/D) | ΔE00 vs NotNow (L/D) | ΔE00 vs Finanzas (L/D) | Δh mín. (L/D) | ΔE00 semánticos (L/D) | Veredicto |
|---|---|---|---|---|---|---|---|---|---|
| **fuchsia** | `#A21CAF` / `#E879F9` | 6,36:1 / 5,44:1 | 5,44:1 | 46,2 / 51,3 | 16,9 / 21,0 | 26,6 / 21,9 | 22,4° / 29,5° (NotNow) | 23,3 / 23,5 (`muted-fg`) | **Recomendado Fechas** |
| **cyan** | `#0E7490` / `#22D3EE` | 8,31:1 / 4,61:1 | 4,61:1 | 25,2 / 27,1 | 21,9 / 31,6 | 20,8 / 21,4 | 36,0° / 48,7° (Finanzas) | 15,6 / 21,7 (`muted-fg` / `accent`) | **Recomendado Papeles** |
| **ochre** | `#806A0F` / `#D4B23A` | 7,37:1 / 4,53:1 | 4,53:1 | 29,2 / 33,7 | 63,3 / 60,3 | 38,4 / 40,9 | 74,2° / 72,0° (OweNo) | 26,8 / 29,1 (`success` / `warning`) | Opción válida |
| **olive** | `#5C6B1E` / `#B6C94A` | 8,09:1 / 5,05:1 | 5,05:1 | 19,2 / 23,1 | 69,5 / 68,2 | 38,5 / 41,4 | 50,9° / 50,3° (OweNo) | 15,3 / 19,0 (`success`) | Opción válida |
| **copper** | `#6F4A28` / `#D8B28E` | 7,63:1 / 6,72:1 | 6,72:1 | 35,6 / 35,6 | 46,2 / 42,6 | 28,6 / 27,0 | 98,8° / 92,3° (OweNo) | 18,7 / 16,7 (`warning`) | Opción válida |
| **magenta** | `#8B045E` / `#EC13A4` | 4,28:1 / 7,93:1 | 7,93:1 | 67,8 / 88,0 | 26,9 / 31,7 | 28,6 / 34,9 | 43,7° / 52,3° (NotNow) | 19,4 / 19,6 (`destructive`) | Opción válida |

**Candidatos nuevos explorados y descartados** (mismos umbrales; claro / oscuro):

| Candidato | Claro / oscuro | Dato que lo descarta |
|---|---|---|
| honey | `#7A5A16` / `#DCB86C` | Se solapa con `ochre`: ΔE00 7,3 / 6,7 y Δh 9,1° / 4,7°. |
| umber | `#5C3A24` / `#C89E7C` | Se solapa con `copper`: ΔE00 6,7 / 5,6 y Δh 7,9° / 4,5°. |
| rosewood | `#6F203A` / `#E8B0C3` | Se acerca a `magenta`: ΔE00 10,5 / 27,1 (claro < 12) y Δh 18,6° / 9,9° (< 20°). |
| mauve | `#7B2C52` / `#DD93B7` | Se solapa con `magenta`: ΔE00 6,4 / 19,8 y Δh 5,9° / 1,8°. |
| petrol | `#04758B` / `#39AEC6` | Se pega a `cyan`: ΔE00 2,6 / 9,7 y Δh 8,6° / 3,6°. |
| periwinkle | `#5865C8` / `#A5B4FC` | Texto en fila 4,39:1 (< 4,5) y se pega a NotNow indigo: ΔE00 9,8 / 11,3 y Δh 8,4° / 6,5°. |
| brick | `#7E3B22` / `#E8926F` | Cae sobre `--warning` en oscuro: ΔE00 5,1 (< 12; en claro 12,2). |
| orchid | `#761966` / `#DF20BF` | Δh 9,5° / 12,1° respecto a `fuchsia` (< 20°), aunque ΔE00 13,5 / 15,4. |
| teal variante | `#0B6F7A` / `#4DC2CC` | Se pega a `cyan`: ΔE00 7,2 / 6,5 y Δh 22,4° / 11,3° (oscuro < 20°). |

## Qué se ha medido

- **Superficies reales.** Tarjeta de módulo de la app en tema oscuro: `--surface` `#0E0F11`; el tile
  es `color-mix(in srgb, <color> 14%, transparent)` sobre esa superficie, como `.app-mod-tile`
  (`apps/admin/src/app/app/app.css`). Fila de la barra lateral del panel en tema claro: `bg-muted`
  `#ECEEF0` de `--muted` (`apps/admin/src/design-tokens.css`), icono de 20 px pintado con
  `var(--module-<color>)` y etiqueta `--muted-foreground` `#5B6472`, como `PanelNav` variant
  `sidebar` (`apps/admin/src/components/panel-nav.tsx`).
- **Icono en una tinta.** `ModuleIcon` pinta el SVG como máscara CSS con el color del módulo; por
  eso todos los SVG son `viewBox="0 0 24 24"`, `fill="currentColor"` (o `stroke="currentColor"` en
  trazos sueltos), sin color propio, degradado ni el verde de marca. La forma es independiente del
  color: en la hoja, la escalera de 64/24/20 px va en tinta neutra y el tile/fila con el color.
- **Umbral.** 4,5:1 para texto y 3:1 para el icono (WCAG 2.1, 1.4.3 y 1.4.11), calculados con la
  fórmula de luminancia relativa `(L1 + 0,05) / (L2 + 0,05)`, no a ojo. El nombre real no se pinta
  con el color: en la tarjeta es `color: inherit` (`#F7F8F8`, **18,0:1** sobre `#0E0F11`) y en la
  fila es `--muted-foreground` (`#5B6472`, **5,1:1** sobre `#ECEEF0`), idéntico en todos los
  colores. La columna «color como nombre» es la hipótesis de pintar la etiqueta con el color.
- **El 20 px es geometría.** A 20 px, 1 unidad del `viewBox` mide 0,833 px. Las medidas de la
  lectura honesta salen de las coordenadas de cada SVG a esa escala.
- **Los mockups usan los tokens y componentes reales.** `design-tokens.css` (claro y oscuro),
  slots `--module-*` de `globals.css`, `.app-mod-card`/`.app-mod-tile`/`.app-tabs`/`.app-btn` de
  `app.css`, `PanelNav` y las tarjetas `rounded-card border bg-surface` del panel. El color del
  módulo se aplica donde el sistema ya lo lleva: tile y tarjeta del módulo, tile de cabecera de la
  página, icono de la fila de `PanelNav`, icono del widget, y como tinte suave (12–16 %) en las
  bandas del calendario y los chips del módulo, siguiendo el patrón de `.fin-slot-tile`. Los
  botones primarios siguen usando `--accent` y las etiquetas de caducidad los tokens semánticos.
- **Móvil sin scroll horizontal.** `mockups.html` se apila en una columna por debajo de 1020 px
  (pantallas) y 760 px (panel sin barra lateral); el ancho de documento a 390 px es exactamente
  390 px. `mockups-mobile.png` es la captura a 390 px de ancho para revisar desde el móvil.
- **Imágenes pequeñas por opción.** [`mobile/options.html`](mobile/options.html) es la fuente de las
  diez imágenes de módulo de `mobile/` (ocho de color y dos de iconos), todas de 760 px de ancho y menos de
  300 000 bytes: app en oscuro, panel en claro y la familia de los cinco módulos para cada color;
  y los iconos D–G de cada módulo en grande (64 px) y a 20 px sobre tile oscuro y fila clara. La
  familia usa la pareja recomendada actualizada (fuchsia + cyan) y marca en la cabecera el
  veredicto de la opción (recomendado, alternativa válida, reserva o cerca de un módulo semántico).
  El documento mide 760 px tanto de `scrollWidth` como de ventana: sin scroll horizontal.
- **Auditoría de color reproducible.** ΔE00 CIEDE2000 con CIELAB D65 (kL = kC = kH = 1), Δh como
  diferencia circular del ángulo de tono CIELAB y contraste WCAG 2.1 con la fórmula de luminancia
  relativa sobre las superficies reales (`#0E0F11`, tile al 14 % del color, `#ECEEF0`). Los
  valores de cada candidato y de cada par están en las tablas de abajo y en la hoja.

## Nombres

Ninguno choca con «Inicio», «Módulos», «Ajustes», «Notas», «Finanzas», «OweNo» ni «NotNow». El
nombre canónico en inglés es el del manifest y el de interfaz se siembra por idioma.

### Fechas (`events`)

**Elegido por el propietario: `Dates` / «Fechas».**

| Canónico | UI en español | Qué evoca | Pros | Contras | Veredicto |
|---|---|---|---|---|---|
| **`Dates`** | **«Fechas»** | Fechas que recordar. | Muy honesto y corto; cubre los tres tipos; fácil de traducir. | Seco y genérico; en inglés «dates» también son citas románticas; no sugiere calendario ni recordatorios. | **Elegido** |
| `Calendar` | «Calendario» | Rejilla del mes y días señalados. | Inmediato y traducible en las 9 locales. | Promete vistas, sincronización e invitaciones que v1 excluye; choca con la app Calendario del sistema; estrecha el módulo a un calendario. | Descartado |
| `Occasions` | «Ocasiones» | Cumpleaños, aniversarios y celebraciones. | Cálido y propio; distinto de cualquier otro módulo. | Deja fuera los recordatorios de una vez y las fechas proyectadas desde Papeles; «Ocasiones» suena raro como entrada de navegación. | Alternativa |
| `Almanac` | «Almanaque» | Almanaque de fechas anuales. | Distintivo y cálido; encaja con lo anual. | Arcaico y literario; sugiere tiempo, astronomía o efemérides; torpe en varias locales (Almanaque/Almanacco/Almanach) y flojo para recordatorios. | Descartado |

**Locales de `Dates`:** en Dates · es Fechas · ca Dates · it Date · fr Dates · pt Datas ·
gl Datas · eu Datak · de Termine/Daten. Se descartan de partida `Reminders`/«Recordatorios»
(promete notificaciones que la PWA no da), `Countdown`/«Cuenta atrás», `Milestones`/«Hitos» y
`Celebration`/«Celebración» (estrechan o prometen de más).

### Papeles (`documents`)

**Elegido por el propietario: `Papers` / «Papeles».**

| Canónico | UI en español | Qué evoca | Pros | Contras | Veredicto |
|---|---|---|---|---|---|
| **`Papers`** | **«Papeles»** | Los papeles importantes de la casa («los papeles del coche», «los papeles de la casa»). | Cálido y honesto: metadatos, sin prometer cifrado ni adjuntos en servidor; natural en español; se traduce bien (Papers/Papeles/Papiers/Papiere/Papéis/Papeis/Paperak). | En inglés «papers» también son artículos académicos o periódicos; informal; puede sonar solo a papel. | **Elegido** |
| `Records` | «Registros» | Registros oficiales con titular, número y fechas. | Institucional; cubre DNI, ITV, escrituras e historial. | En español «Registros» suena a logs, registro civil o historial médico; frío; en inglés también discos o expedientes académicos. | Alternativa |
| `Dossier` | «Dossier» | Carpeta de documentos sobre una persona o un bien. | Distintivo e internacional; suena ordenado. | Corporativo o de investigación; cada documento es una ficha, no un dossier; préstamo poco cálido y desigual entre locales. | Descartado |
| `Cabinet` | «Archivador» | Mueble de archivo con cajones. | Metáfora clara de guardar y ordenar. | Genérico y sin pista de caducidad ni titulares; en inglés «cabinet» también es gobierno; «Archivador» es largo y de mueble; roza el dominio de Backups. | Descartado |
| `Renewals` | «Renovaciones» | Lo que caduca y hay que renovar. | Dice el trabajo por hacer y es distinto de todo. | El módulo no renueva nada por sí mismo; deja fuera los documentos sin caducidad; puede prometer avisos o trámites que no hace. | Descartado |

**Locales de `Papers`:** en Papers · es Papeles · ca Papers · it Documenti/Carte · fr Papiers ·
de Papiere · pt Papéis · gl Papeis · eu Paperak. Se descartan de partida
`Documents`/«Documentos» (rechazado por el propietario), `Archive`/«Archivo» (choca con Backups),
`Vault`/`Safe`/«Caja fuerte» (prometen cifrado o seguridad que el servidor no da),
`Wallet`/«Cartera»/`Portfolio` (dinero) y `Files`/«Ficheros» (sugiere adjuntos en servidor, cuando
los archivos viven solo en la app Android).

## Iconos D–G (ronda anterior, referencia)

Los logos nuevos (calendario L–O en Fechas; H–K en Papeles) están arriba; esta sección conserva la lectura de D–G como referencia. Los ocho SVG de esta ronda están en este directorio. Evitan las formas de las pestañas de la app (casa,
cuadrícula 2×2, engranaje) y las de NotNow (nota maciza con esquina doblada y check recortado),
OweNo (dos círculos superpuestos) y Finanzas (monograma F de dos barras y punto), además de las
cuatro de la ronda 1 (calendario 0/A/B y vela C; hoja 0, sello A, carné B y carpeta C).

### Fechas

| Propuesta | Icono | Concepto | ¿Sobrevive a 20 px? |
|---|---|---|---|
| **D** | Reloj de arena — [`events-d-hourglass.svg`](events-d-hourglass.svg) | El tiempo que corre hacia una fecha; cuenta atrás y próximos. | **Sí, sin reservas.** Tapas de 12,7 × 2,1 px; cuerpo de 8,3 px de ancho y 11,8 px de alto con cintura de 2,3 px que no se rompe. |
| **E** | Banderín en mástil — [`events-e-flag.svg`](events-e-flag.svg) | Una fecha señalada en el calendario; hito o celebración. | **Sí, con claridad.** Mástil de 2,3 px × 16,2 px; banderín de 9,1 × 6,2 px con muesca de 2,3 px y hueco de 1,3 px al mástil. |
| **F** | Despertador — [`events-f-alarm-clock.svg`](events-f-alarm-clock.svg) | Recordatorios con hora y avisos antes del evento. | **Sí, con matices.** Aro de 13,2 px de diámetro y 2,1 px de grosor, hueco de 9 px y agujas de 1,4 px; campanas de 5,1 × 3,6 px y patas. |
| **G** | Copa de brindis — [`events-g-goblet.svg`](events-g-goblet.svg) | Aniversarios y celebraciones; un brindis. | **Sí.** Copa de 10,7 px de ancho por 8,2 px de alto, tallo de 2 px y base de 7,3 × 2,2 px. |

**Lectura honesta a 20 px**

- **D · Reloj de arena.** Es la más limpia de las cuatro. Las dos tapas se leen como remates y el
  cuerpo se estrecha en una cintura de 2,3 px que a 20 px sigue siendo un trazo continuo: no se
  convierte en dos triángulos sueltos ni en una mancha. Evoca tiempo y cuenta atrás, honesto para
  un módulo de fechas y del widget «días hasta el siguiente evento». Su límite es semántico: sin la
  etiqueta «Fechas» puede leerse como «espera», «cargando» o un temporizador, no como calendario
  compartido ni como celebración.
- **E · Banderín.** A 20 px el mástil (2,3 px) y el banderín (9,1 × 6,2 px) quedan separados por
  1,3 px y la muesca del banderín se distingue; no es una mancha. Es la más rotunda después de D y
  dice «fecha señalada». Su riesgo es de significado: un banderín también es una meta u objetivo, y
  no transmite calendario compartido ni recordatorios con hora.
- **F · Despertador.** A 20 px manda el aro (13,2 px de diámetro con un hueco de 9 px) y las agujas
  de 1,4 px se ven dentro. Las dos campanas (5,1 × 3,6 px) y las patas son detalles de segundo nivel
  que se apoyan en el aro y aguantan, pero en pantallas de baja densidad pueden engordar. Dice
  «reloj» y «recordatorio» con más precisión que D, aunque suena a despertador o alarma y no a
  cumpleaños o aniversario.
- **G · Copa.** Muy legible: copa de 10,7 px de ancho por 8,2 px de alto, tallo de 2 px y base de
  7,3 × 2,2 px, sin huecos que se cierren. Es la silueta más propia de las cuatro y no se parece a
  nada del resto de la familia. Su debilidad es la estrechez: puede leerse como trofeo y solo cubre
  celebraciones y aniversarios; no sirve para recordatorios ni citas.

### Documentos

| Propuesta | Icono | Concepto | ¿Sobrevive a 20 px? |
|---|---|---|---|
| **D** | Carpeta con hoja — [`documents-d-open-folder.svg`](documents-d-open-folder.svg) | Los documentos de la familia guardados juntos. | **Sí.** Carpeta de 14 px de ancho con hoja de 7,7 × 8,2 px asomando 2,3 px por arriba. |
| **E** | Documento con reloj — [`documents-e-sheet-clock.svg`](documents-e-sheet-clock.svg) | El documento y su caducidad: lo que guarda y cuándo vence. | **Sí.** Hoja de 9,3 × 14,5 px y reloj de 7 px de diámetro con agujas recortadas de ~1,4 px, separados por ~1,3 px. |
| **F** | Caja de archivo — [`documents-f-archive-box.svg`](documents-f-archive-box.svg) | La caja de la familia con su etiqueta. | **Sí.** Tapa de 15,3 × 3,3 px, cuerpo de 15,3 × 9,2 px con etiqueta recortada de 7,3 × 1,7 px y hueco de 1 px entre tapa y cuerpo. |
| **G** | Sello de goma — [`documents-g-rubber-stamp.svg`](documents-g-rubber-stamp.svg) | Documento oficial validado; sello de la administración. | **Sí.** Pomo de 4,8 px, cuello de 4,5 × 4,2 px, base de 12,7 × 3,8 px y línea de tinta de 9,3 × 1,4 px con 1,6 px de hueco. |

**Lectura honesta a 20 px**

- **D · Carpeta con hoja.** La hoja asoma 2,3 px por encima de la carpeta y la carpeta ocupa
  14 px de ancho: a 20 px se lee como carpeta con un papel dentro, sin detalles finos que se
  pierdan. Es robusta y reconocible, pero genérica de almacenamiento; se acerca a la carpeta C de
  la ronda 1 (allí sin hoja asomando) y no dice caducidad ni titular.
- **E · Documento con reloj.** A 20 px la hoja (9,3 × 14,5 px) y el reloj (7 px de diámetro, con
  agujas recortadas de ~1,4 px) se distinguen y queda ~1,3 px de hueco entre ambos; el reloj se lee
  como badge, no como un segundo documento. Es la más específica del módulo: dice «documento» y
  «cuándo vence» a la vez. No comparte esquina doblada ni check con NotNow. Su riesgo es que el
  reloj de 7 px puede leerse como un sello o una insignia si el contraste baja.
- **F · Caja de archivo.** La tapa (15,3 × 3,3 px) y el cuerpo (15,3 × 9,2 px) quedan separados por
  1 px y la etiqueta recortada (7,3 × 1,7 px) se ve como una ranura limpia; a 20 px no se emborrona.
  Es la más contundente y «de guardar», pero puede leerse como paquete o caja de mudanza y no
  sugiere documento oficial ni caducidad.
- **G · Sello de goma.** El pomo (4,8 px), el cuello (4,5 × 4,2 px), la base (12,7 × 3,8 px) y la
  línea de tinta (9,3 × 1,4 px, a 1,6 px de la base) se leen por separado a 20 px; la silueta es
  claramente un sello. Evoca documento oficial y trámite, distinto del sello de lacre de la ronda 1
  (círculo con cintas). Su matiz es que un sello también significa «aprobado» o «validado», no
  caducidad ni titular.

### Distancia con los iconos que ya existen

| Icono | Forma | 20 px | Qué evoca | Riesgo de parecido |
|---|---|---|---|---|
| NotNow | Nota maciza, esquina doblada, check recortado | Muy bueno | Tarea completada | — |
| OweNo | Dos círculos superpuestos con solape | Muy bueno | Gasto compartido | — |
| Finanzas | Monograma F de dos barras y punto | Excelente | Inicial de Finanzas | — |
| Pestañas | Casa, cuadrícula 2×2, engranaje | Muy bueno | Inicio, Módulos, Ajustes | — |
| Fechas D | Reloj de arena macizo con cintura | Muy bueno | Tiempo, cuenta atrás | Ninguno: silueta vertical simétrica sin relación con nota, círculos, monograma ni pestañas. |
| Fechas E | Mástil y banderín con muesca | Muy bueno | Fecha señalada, hito | Ninguno: mástil + banderín; no se parece a NotNow ni a Finanzas. |
| Fechas F | Aro de reloj con agujas, dos campanas y patas | Bueno | Recordatorio con hora | Ninguno: circular con detalles arriba/abajo; distinto de OweNo (dos círculos superpuestos). |
| Fechas G | Copa maciza con tallo y base | Muy bueno | Brindis, aniversario | Ninguno: silueta de copa única en la familia. |
| Documentos D | Carpeta con hoja asomando | Muy bueno | Documentos guardados | Bajo: misma familia que la carpeta C de la ronda 1; se distingue por la hoja. |
| Documentos E | Hoja con reloj recortado abajo a la derecha | Bueno | Documento + caducidad | Bajo: no tiene esquina doblada ni check como NotNow; el reloj es un círculo con agujas, no dos círculos superpuestos. |
| Documentos F | Caja con tapa y ranura de etiqueta | Muy bueno | Caja de archivo | Ninguno de forma; puede parecer un paquete. |
| Documentos G | Sello de goma con pomo, base y línea de tinta | Muy bueno | Documento oficial validado | Bajo: el sello de lacre de la ronda 1 es un círculo con cintas; este es pomo + base. |

## Colores y auditoría de colisiones (ronda anterior)

Esta sección conserva la auditoría inicial de la ronda; las **seis opciones vigentes** y los cuatro tokens nuevos están en «Seis opciones de color por módulo».

### Lo que usan los módulos vivos

`MODULE_COLORS` (`packages/core/src/modules/manifest.ts`) tiene nueve colores: `teal`, `indigo`,
`violet`, `amber`, `rose`, `emerald`, `sky`, `slate` y `graphite`. Los pares claro/oscuro salen de
los slots `--module-*` de `apps/admin/src/app/globals.css` (`light-dark()`).

| Módulo | key | manifest `branding.color` | Claro | Oscuro | Nota |
|---|---|---|---|---|---|
| OweNo | `owe-no` | `emerald` | `#047857` | `#34D399` | módulo vivo |
| NotNow | `todo` | `indigo` | `#4F46E5` | `#818CF8` | módulo vivo |
| Finanzas | `finances` | `graphite` | `#334155` | `#94A3B8` | módulo vivo |
| Demo | `fixture` | `indigo` | `#4F46E5` | `#818CF8` | fixture de desarrollo; repite `indigo` |

`globals.css` ya define además los slots `--module-cyan` (`#0E7490 / #22D3EE`), `--module-orange`
(`#C2410C / #FB923C`), `--module-fuchsia` (`#A21CAF / #E879F9`), `--module-blue`
(`#1D4ED8 / #60A5FA`), `--module-red` (`#B91C1C / #F87171`) y `--module-lime`
(`#4D7C0F / #A3E635`). **`fuchsia` y `cyan` son los nuevos recomendados**, pero todavía no están en
el enum `MODULE_COLORS` del manifest: si el propietario los elige, el cambio de código futuro tiene
que añadirlos al enum; este PR es solo documentación y diseño.

Tokens semánticos y de marca de `apps/admin/src/design-tokens.css` (claro / oscuro):

| Token | Claro | Oscuro |
|---|---|---|
| `--accent` | `#09795F` | `#1CC29F` |
| `--brand` | `#0F9B7D` | `#1CC29F` |
| `--destructive` | `#BE123C` | `#FB7185` |
| `--success` | `#15803D` | `#4ADE80` |
| `--warning` | `#B93815` | `#FF8A5C` |
| `--muted-foreground` | `#5B6472` | `#8A8F98` |

Los neutros (`background`, `surface`, `muted`, `border`, `foreground`, `primary`) no se usan como
color de módulo; la auditoría compara los seis anteriores.

### Método y umbral

- **Contraste de icono:** ≥ 3:1 (WCAG 2.1, 1.4.11) en el **tile oscuro** (color del módulo al 14 %
  sobre `#0E0F11`) y en la **fila clara** (`#ECEEF0`), calculado con la fórmula de luminancia
  relativa `(L1 + 0,05) / (L2 + 0,05)`.
- **Color como nombre:** el nombre real no se pinta con el color (`inherit` en la tarjeta,
  `--muted-foreground` en la fila: 18,0:1 / 5,1:1). La columna «color como nombre» es la hipótesis
  de pintarlo con el color: si se usara como texto exigimos ≥ 4,5:1 en tarjeta `#0E0F11` y fila
  `#ECEEF0`; `amber` (4,32) y `lime` (4,29) no llegan en fila clara.
- **Separación entre módulos:** CIEDE2000 (sRGB → CIELAB D65, kL = kC = kH = 1) **ΔE00 ≥ 12 en los
  dos temas** y **Δh CIELAB ≥ 20° en los dos temas**. El JND de CIEDE2000 ronda 2,3 y ~5 ya es
  claramente distinto, pero a 20 px sobre fondos tintados y en dos temas exigimos 12 con margen: el
  par más ajustado de la familia viva es NotNow indigo vs Finanzas graphite, con ΔE00 19,2 (claro) /
  12,0 (oscuro) y Δh 32,1° / 26,9°. 12 acepta esa referencia y rechaza cualquier color nuevo que se
  acerque más que el par vivo más cercano; 20° obliga a cambiar de familia de tono y no solo de
  luminancia (fuchsia vs NotNow tiene contraste 1,01:1 en claro pero ΔE00 16,9 y Δh 22,4°: pasa;
  violet queda en ΔE00 7,2 y Δh 7,5°: no pasa).
- **Separación frente a semánticos y marca:** **ΔE00 ≥ 12 en los dos temas** contra los seis tokens
  de la tabla anterior. Por debajo se marca «cerca» o se descarta; una coincidencia exacta (ΔE00
  0,0) es descarte directo.
- **Contraste entre pares de módulos:** se publica el ratio WCAG entre ambos colores, pero no se usa
  como criterio único porque dos tonos pueden tener luminancia parecida y separarse bien por tono y
  ΔE (fuchsia vs NotNow: 1,01:1 en claro y aun así ΔE00 16,9 / Δh 22,4°).

### Candidatos para Fechas (`events`)

| Candidato | Claro / oscuro | Icono 20 px · tile / fila | Nombre tarjeta / fila | ΔE00 mín. módulos (claro / oscuro) | ΔE00 mín. semánticos (claro / oscuro) | Δh mín. (claro / oscuro) | Veredicto |
|---|---|---|---|---|---|---|---|
| **fuchsia** | `#A21CAF` / `#E879F9` | 6,36:1 / 5,44:1 | 7,79:1 / 5,44:1 | 16,9 / 21,0 (NotNow) | 23,3 / 23,5 (`muted-fg`) | 22,4° / 29,5° (NotNow) | **Recomendado** |
| **cyan** | `#0E7490` / `#22D3EE` | 8,31:1 / 4,61:1 | 10,61:1 / 4,61:1 | 20,8 / 21,4 (Finanzas) | 15,6 / 21,7 (`muted-fg` / `accent`) | 36,0° / 48,7° (Finanzas) | Alternativa válida |
| violet | `#7624F4` / `#9D6CFF` | 4,70:1 / 5,42:1 | 5,50:1 / 5,42:1 | 7,2 / 11,4 (NotNow) | 20,6 / 20,3 (`muted-fg`) | 7,5° / 13,7° (NotNow) | **Marcar:** cerca de NotNow indigo |
| sky | `#035ADE` / `#5B9BFF` | 5,71:1 / 5,13:1 | 6,92:1 / 5,13:1 | 8,9 / 9,7 (NotNow) | 17,1 / 20,0 (`muted-fg`) | 10,0° / 13,3° (NotNow) | **Marcar:** cerca de NotNow indigo |
| amber | `#B45309` / `#FBBF24` | 8,77:1 / 4,32:1 | 11,49:1 / 4,32:1 | 39,7 / 39,6 (Finanzas / OweNo) | 9,8 / 27,6 (`warning`) | 108,1° / 78,8° (OweNo) | **Descartar:** roza `--warning` en claro |
| lime | `#4D7C0F` / `#A3E635` | 9,55:1 / 4,29:1 | 12,72:1 / 4,29:1 | 17,6 / 21,4 (OweNo) | 10,7 / 15,3 (`success`) | 40,4° / 40,2° (OweNo) | **Descartar:** cerca de `--success` en claro |
| orange | `#C2410C` / `#FB923C` | 6,87:1 / 4,45:1 | 8,47:1 / 4,45:1 | 40,0 / 36,5 (Finanzas) | 4,0 / 9,7 (`warning`) | 104,8° / 101,1° | **Descartar:** casi `--warning` |
| blue | `#1D4ED8` / `#60A5FA` | 6,17:1 / 5,76:1 | 7,54:1 / 5,76:1 | 5,9 / 12,1 (NotNow) | 17,2 / 20,0 (`muted-fg`) | 6,4° / 7,4° | **Descartar:** pegado a NotNow indigo en claro |
| rose | `#BE123C` / `#FB7185` | 5,92:1 / 5,40:1 | 7,13:1 / 5,40:1 | 36,6 / 32,9 (Finanzas) | 0,0 / 0,0 (`destructive`) | 78,5° / 82,2° | **Descartar:** idéntico a `--destructive` |
| teal | `#09795F` / `#1CC29F` | 6,85:1 / 4,62:1 | 8,46:1 / 4,62:1 | 2,4 / 6,8 (OweNo) | 0,0 / 0,0 (`accent`) | 5,2° / 10,3° (OweNo) | **Descartar:** idéntico a `--accent` y pegado a OweNo |
| slate | `#5B6472` / `#8A8F98` | 4,97:1 / 5,14:1 | 5,90:1 / 5,14:1 | 12,6 / 8,0 (Finanzas) | 0,0 / 0,0 (`muted-fg`) | 1,5° / 3,7° (Finanzas) | **Descartar:** idéntico a `--muted-foreground` y pegado a Finanzas |

### Candidatos para Papeles (`documents`)

| Candidato | Claro / oscuro | Icono 20 px · tile / fila | Nombre tarjeta / fila | ΔE00 mín. módulos (claro / oscuro) | ΔE00 mín. semánticos (claro / oscuro) | Δh mín. (claro / oscuro) | Veredicto |
|---|---|---|---|---|---|---|---|
| **cyan** | `#0E7490` / `#22D3EE` | 8,31:1 / 4,61:1 | 10,61:1 / 4,61:1 | 20,8 / 21,4 (Finanzas) | 15,6 / 21,7 (`muted-fg` / `accent`) | 36,0° / 48,7° (Finanzas) | **Recomendado** |
| **fuchsia** | `#A21CAF` / `#E879F9` | 6,36:1 / 5,44:1 | 7,79:1 / 5,44:1 | 16,9 / 21,0 (NotNow) | 23,3 / 23,5 (`muted-fg`) | 22,4° / 29,5° (NotNow) | Alternativa válida (si Fechas no lo usa) |
| **amber** | `#B45309` / `#FBBF24` | 8,77:1 / 4,32:1 | 11,49:1 / 4,32:1 | 39,7 / 39,6 (Finanzas / OweNo) | 9,8 / 27,6 (`warning`) | 108,1° / 78,8° (OweNo) | **Reserva:** roza `--warning` en claro (9,8) y 4,32:1 como texto en fila |
| violet | `#7624F4` / `#9D6CFF` | 4,70:1 / 5,42:1 | 5,50:1 / 5,42:1 | 7,2 / 11,4 (NotNow) | 20,6 / 20,3 (`muted-fg`) | 7,5° / 13,7° (NotNow) | **Marcar:** cerca de NotNow indigo |
| sky | `#035ADE` / `#5B9BFF` | 5,71:1 / 5,13:1 | 6,92:1 / 5,13:1 | 8,9 / 9,7 (NotNow) | 17,1 / 20,0 (`muted-fg`) | 10,0° / 13,3° (NotNow) | **Marcar:** cerca de NotNow indigo |
| lime | `#4D7C0F` / `#A3E635` | 9,55:1 / 4,29:1 | 12,72:1 / 4,29:1 | 17,6 / 21,4 (OweNo) | 10,7 / 15,3 (`success`) | 40,4° / 40,2° (OweNo) | **Descartar:** cerca de `--success` en claro |
| orange | `#C2410C` / `#FB923C` | 6,87:1 / 4,45:1 | 8,47:1 / 4,45:1 | 40,0 / 36,5 (Finanzas) | 4,0 / 9,7 (`warning`) | 104,8° / 101,1° | **Descartar:** casi `--warning` |
| blue | `#1D4ED8` / `#60A5FA` | 6,17:1 / 5,76:1 | 7,54:1 / 5,76:1 | 5,9 / 12,1 (NotNow) | 17,2 / 20,0 (`muted-fg`) | 6,4° / 7,4° | **Descartar:** pegado a NotNow indigo en claro |
| rose | `#BE123C` / `#FB7185` | 5,92:1 / 5,40:1 | 7,13:1 / 5,40:1 | 36,6 / 32,9 (Finanzas) | 0,0 / 0,0 (`destructive`) | 78,5° / 82,2° | **Descartar:** idéntico a `--destructive` |
| teal | `#09795F` / `#1CC29F` | 6,85:1 / 4,62:1 | 8,46:1 / 4,62:1 | 2,4 / 6,8 (OweNo) | 0,0 / 0,0 (`accent`) | 5,2° / 10,3° (OweNo) | **Descartar:** idéntico a `--accent` y pegado a OweNo |
| slate | `#5B6472` / `#8A8F98` | 4,97:1 / 5,14:1 | 5,90:1 / 5,14:1 | 12,6 / 8,0 (Finanzas) | 0,0 / 0,0 (`muted-fg`) | 1,5° / 3,7° (Finanzas) | **Descartar:** idéntico a `--muted-foreground` y pegado a Finanzas |

### Comprobación de colisiones por pares

| Par | ΔE00 claro / oscuro | Δh claro / oscuro | Contraste claro / oscuro | Veredicto |
|---|---|---|---|---|
| OweNo emerald vs NotNow indigo | 45,2 / 46,7 | 138,1° / 131,5° | 1,15 / 1,55 | base de la familia |
| OweNo emerald vs Finanzas graphite | 30,9 / 31,5 | 105,9° / 104,6° | 1,89 / 1,33 | base de la familia |
| NotNow indigo vs Finanzas graphite | 19,2 / 12,0 | 32,1° / 26,9° | 1,65 / 1,16 | par más ajustado de la base: fija el umbral 12 / 20° |
| Fechas fuchsia vs OweNo emerald | 46,2 / 51,3 | 160,4° / 161,0° | 1,15 / 1,28 | pasa |
| Fechas fuchsia vs NotNow indigo | 16,9 / 21,0 | 22,4° / 29,5° | 1,01 / 1,21 | pasa |
| Fechas fuchsia vs Finanzas graphite | 26,6 / 21,9 | 54,5° / 56,4° | 1,64 / 1,04 | pasa |
| Papeles cyan vs OweNo emerald | 25,2 / 27,1 | 69,9° / 55,9° | 1,02 / 1,06 | pasa |
| Papeles cyan vs NotNow indigo | 21,9 / 31,6 | 68,2° / 75,6° | 1,17 / 1,65 | pasa |
| Papeles cyan vs Finanzas graphite | 20,8 / 21,4 | 36,0° / 48,7° | 1,93 / 1,42 | pasa |
| **Fechas fuchsia vs Papeles cyan** | 37,3 / 47,3 | 90,5° / 105,1° | 1,18 / 1,36 | **pareja recomendada** |
| Fechas fuchsia vs Papeles amber | 47,3 / 66,0 | 91,4° / 120,2° | 1,26 / 1,47 | pareja válida con reserva de amber |
| Fechas cyan vs Papeles amber | 45,0 / 48,0 | 178,0° / 134,7° | 1,07 / 1,08 | pareja válida con reserva de amber |
| Fechas violet vs Papeles amber | 52,3 / 68,7 | 106,4° / 136,0° | 1,26 / 2,09 | no recomendada: violet < umbral con NotNow |
| Fechas violet vs Papeles sky | 16,1 / 21,0 | 17,5° / 27,0° | 1,06 / 1,26 | evitar: Δh < 20° en claro |
| Fechas violet vs Papeles fuchsia | 12,4 / 14,3 | 14,9° / 15,8° | 1,00 / 1,42 | evitar: Δh < 20° |
| Fechas sky vs NotNow indigo | 8,9 / 9,7 | 10,0° / 13,3° | 1,05 / 1,08 | no cumple |
| Fechas violet vs NotNow indigo | 7,2 / 11,4 | 7,5° / 13,7° | 1,00 / 1,17 | no cumple |
| Papeles amber vs `--warning` (claro / oscuro) | 9,8 / 27,6 | 12,8° / 35,9° | 1,15 / 1,39 | reserva: ΔE00 < 12 en claro |
| Papeles lime vs `--success` (claro / oscuro) | 10,7 / 15,3 | 22,7° / 27,6° | 1,00 / 1,16 | descarta: ΔE00 < 12 en claro |

**Colisiones con semánticos y la familia, en una línea:** `rose` = `--destructive` exacto; `teal` =
`--accent` exacto (y pegado a OweNo emerald, ΔE00 2,4 / 6,8); `slate` = `--muted-foreground` exacto
(y pegado a Finanzas graphite en oscuro, 8,0); `red` = `#B91C1C / #F87171` cae sobre `--destructive`
en oscuro (5,8) y `--warning` en claro (6,4); `orange` casi `--warning` (4,0 / 9,7); `blue`
`#1D4ED8 / #60A5FA` se pega a NotNow indigo en claro (ΔE00 5,9; Δh 6,4°); `lime` roza `--success` en
claro (10,7) y se queda en 4,29:1 como texto en fila; `amber` se aleja de los módulos (39,6–39,7)
pero roza `--warning` en claro (9,8) y como texto en fila baja a 4,32:1. `violet` y `sky` no
coinciden con NotNow, pero se acercan por debajo del umbral (7,2–9,7 y 7,5°–13,3°). **Solo `fuchsia`
y `cyan` cumplen todos los umbrales en ambos temas**; la pareja fuchsia + cyan se separa 37,3 / 47,3
y 90,5° / 105,1°.

## Mockups

Los mockups están en [`mockups.html`](mockups.html) (fuente), [`mockups.png`](mockups.png)
(1440×8948) y [`mockups-mobile.png`](mockups-mobile.png) (390×19207, para revisar desde el móvil).
Usan los nombres decididos (**Fechas · Dates** y **Papeles · Papers**) y la pareja recomendada tras
la auditoría (**Fechas · fuchsia · D** y **Papeles · cyan · E**); las tiras de color comparan todos
los candidatos con su veredicto y la hoja lleva las tablas de ΔE00, Δh y contraste.

**Imágenes pequeñas por opción (`mobile/`)**

Todas miden 760 px de ancho y pesan menos de 300 000 bytes; enseñan la app en oscuro, el panel en
claro y la familia de los cinco módulos con los nombres nuevos. La familia usa la pareja
recomendada actualizada (fuchsia + cyan) y cada imagen lleva el veredicto de la opción en cabecera.

| Archivo | Qué enseña | Dimensiones | Peso |
|---|---|---|---|
| [`mobile/fechas-fuchsia.png`](mobile/fechas-fuchsia.png) | Fechas · fuchsia (recomendado) | 760×1307 | 147 734 B |
| [`mobile/fechas-cyan.png`](mobile/fechas-cyan.png) | Fechas · cyan (alternativa válida) | 760×1287 | 146 233 B |
| [`mobile/fechas-violet.png`](mobile/fechas-violet.png) | Fechas · violet (marcar: cerca de NotNow indigo) | 760×1307 | 149 473 B |
| [`mobile/fechas-sky.png`](mobile/fechas-sky.png) | Fechas · sky (marcar: cerca de NotNow indigo) | 760×1307 | 148 807 B |
| [`mobile/papeles-cyan.png`](mobile/papeles-cyan.png) | Papeles · cyan (recomendado) | 760×1405 | 160 057 B |
| [`mobile/papeles-fuchsia.png`](mobile/papeles-fuchsia.png) | Papeles · fuchsia (alternativa válida) | 760×1405 | 160 300 B |
| [`mobile/papeles-amber.png`](mobile/papeles-amber.png) | Papeles · amber (reserva: roza `--warning` en claro) | 760×1405 | 162 278 B |
| [`mobile/papeles-sky.png`](mobile/papeles-sky.png) | Papeles · sky (marcar: cerca de NotNow indigo) | 760×1405 | 162 329 B |
| [`mobile/fechas-iconos.png`](mobile/fechas-iconos.png) | Fechas · iconos D–G en grande y a 20 px | 760×811 | 94 229 B |
| [`mobile/papeles-iconos.png`](mobile/papeles-iconos.png) | Papeles · iconos D–G en grande y a 20 px | 760×867 | 97 310 B |

**Fechas**

- **Calendario del mes** (app oscuro y panel claro): rejilla de diciembre de 2026 con eventos de
  **todo el día en banda** (viaje de varios días «Viaje a la nieve» y días sueltos como
  «Cumpleaños», «Nochebuena») y **eventos con hora** en su celda («Dentista», «Cena», «Cita
  médica», «Comida», «ITV 09:30»), día de hoy marcado, leyenda por tipo y próximos debajo.
- **Próximos** (app y panel): ventana de 30 días ordenada por inicio, con «Todo el día» o la hora
  real, tipo, participantes, recordatorios y el origen «Papeles» cuando corresponde.
- **Detalle de evento compartido** (app y panel): «Cumpleaños de Ana», tipo, forma de tiempo (todo
  el día, anual), participantes (con una persona solo de información), recordatorios («1 día
  antes», «2 horas antes»), notas, última edición, y acciones con «Salir» deshabilitado para el
  creador.
- **Tarjeta del módulo**: en la familia y en la tira de color; las pantallas usan fuchsia, la nueva
  opción recomendada.

**Papeles**

- **Lista con categorías y bandas de caducidad** (app y panel): búsqueda, filtros por grupo,
  filas con categoría, sujeto, titular, número enmascarado (`··· 4821`), y las seis etiquetas de
  caducidad: «Caducado hace 12 días», «Caduca en 5 días» + «≤ 7 días», «Caduca en 24 días» +
  «≤ 30 días», «Caduca en 48 días» + «≤ 60 días», «Al día» y «Sin caducidad», más el chip de
  alertas cuando hay vínculo.
- **Bloque «Por vencer»** (app y panel): próximos 90 días en el panel con «En trámite» y
  «Caducado» al lado, y widget «Renovaciones en ventana».
- **Ficha del documento** (app Android oscuro y panel claro): «ITV · Coche de Ana», número
  enmascarado con «Mostrar», caducidad y banda, **interruptor de alertas** (encendido, con «Aviso
  60, 30 y 7 días antes»), renovación e historial; en la app, **archivos locales** con «Hacer
  foto», «Elegir archivo», lista de foto/PDF y nota de cifrado en el móvil; en el panel solo la
  nota «Los archivos solo se guardan en la app Android», sin entrada de archivos.
- **Tarjeta del módulo**: en la familia y en la tira de color; las pantallas usan cyan, la nueva
  opción recomendada.

**Familia y color**

- **Tira comparativa por módulo**: seis tarjetas por módulo con la tarjeta oscura, la fila clara,
  chips de contexto, contraste de 20 px y veredicto de la auditoría (`fuchsia` recomendado; `cyan`
  alternativa; `amber` reserva; `violet`/`sky` marcados; `rose`/`slate` descartados).
- **Los cinco módulos juntos**: grid de la app en oscuro (OweNo, NotNow, Finanzas, Fechas,
  Papeles), barra lateral del panel en claro y widgets del dashboard, con la pareja recomendada
  fuchsia + cyan.

## Recomendación

- **Fechas (`events`)**
  - **Nombre:** decidido `Dates` / «Fechas».
  - **Logo:** **M · Calendario con reloj** ([`events-m-clock.svg`](events-m-clock.svg)): calendario
    de espiral con reloj superpuesto, legible a 20 px (15,0 × 13,5 px, reloj de 6,0 px y hueco de
    1,04 px). Alternativas de familia calendario: **L · calendario con corazón** para cumpleaños y
    aniversarios, **N · calendario con campana** para recordatorios y **O · calendario con estrella**
    para día destacado. H–K y D–G quedan como referencia anterior.
  - **Color:** **fuchsia** (`#A21CAF` / `#E879F9`): icono 6,36:1 / 5,44:1; texto en fila 5,44:1;
    ΔE00 mín. 16,9 / 21,0 y Δh 22,4° / 29,5° frente a NotNow indigo; semánticos ≥ 23,3. Alternativas
    válidas: **cyan**, **ochre**, **olive**, **copper** y **magenta** (tabla de seis opciones).
- **Papeles (`documents`)**
  - **Nombre:** decidido `Papers` / «Papeles».
  - **Logo:** **H · Portapapeles con hoja** ([`documents-h-clipboard.svg`](documents-h-clipboard.svg)):
    tablero con pinza y tres líneas, legible a 20 px (12,7 × 14,5 px). Alternativas: **I · pasaporte
    con globo**, **J · pluma estilográfica** para firma/trámite y **K · maletín de documentos**.
    D–G quedan como referencia anterior.
  - **Color:** **cyan** (`#0E7490` / `#22D3EE`): icono 8,31:1 / 4,61:1; texto en fila 4,61:1; ΔE00
    mín. 20,8 / 21,4 y Δh 36,0° / 48,7° frente a Finanzas graphite; semánticos ≥ 15,6. Alternativas
    válidas: **fuchsia**, **ochre**, **olive**, **copper** y **magenta**.
- **Regla entre los dos:** no compartir color. Las seis opciones son compatibles entre sí por
  parejas; la **pareja recomendada es fuchsia + cyan** (ΔE00 37,3 / 47,3; Δh 90,5° / 105,1°;
  contraste 1,18 / 1,36). `fuchsia` y `cyan` ya existen como slots `--module-*`; `ochre`, `olive`,
  `copper` y `magenta` son tokens nuevos propuestos que habría que añadir a `MODULE_COLORS` y
  `globals.css` si se eligen (cambio de código futuro fuera de este PR).

## Reproducir la hoja y los mockups

```bash
cd docs/mockups/events-documents-branding-2
CHROME=~/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell

# Hoja de nombres, iconos y color (1600×6227)
"$CHROME" --headless --disable-gpu --no-sandbox --hide-scrollbars \
  --window-size=1600,6227 --screenshot="$PWD/proposals.png" "file://$PWD/sheet.html"

# Mockups (1440×8948)
"$CHROME" --headless --disable-gpu --no-sandbox --hide-scrollbars \
  --window-size=1440,8948 --screenshot="$PWD/mockups.png" "file://$PWD/mockups.html"

# Mockups para móvil (390×19207)
"$CHROME" --headless --disable-gpu --no-sandbox --hide-scrollbars \
  --window-size=390,19207 --screenshot="$PWD/mockups-mobile.png" "file://$PWD/mockups.html"

# Imágenes pequeñas por opción (760 px de ancho)
# Con ?only=<id> la página muestra solo ese panel; el alto sale de medir scrollHeight.
for spec in fechas-fuchsia:1307 fechas-cyan:1287 fechas-violet:1307 fechas-sky:1307 \
            papeles-cyan:1405 papeles-fuchsia:1405 papeles-amber:1405 papeles-sky:1405 \
            fechas-iconos:811 papeles-iconos:867; do
  id="${spec%%:*}"; h="${spec##*:}"
  "$CHROME" --headless --disable-gpu --no-sandbox --hide-scrollbars \
    --window-size=760,"$h" --screenshot="$PWD/mobile/$id.png" \
    "file://$PWD/mobile/options.html?only=$id"
done

# Hoja de logos y color (fechas 760×1840 · papeles 760×1854)
for spec in fechas:1840 papeles:1854; do
  id="${spec%%:*}"; h="${spec##*:}"
  "$CHROME" --headless --disable-gpu --no-sandbox --hide-scrollbars \
    --window-size=760,"$h" --screenshot="$PWD/mobile/$id-logo-color.png" \
    "file://$PWD/mobile/logos-colores.html?only=$id"
done
```

Los altos son `document.documentElement.scrollHeight` a ese ancho; si cambia el texto, se obtiene
con `--dump-dom` y un `<script>document.title=document.documentElement.scrollHeight</script>`
inyectado en una copia, o con Playwright: `../../apps/admin/node_modules/.bin/playwright screenshot
--viewport-size=1440,900 --full-page mockups.html mockups.png`.

`sheet.html`, `mockups.html`, `mobile/options.html` y `mobile/logos-colores.html` son las fuentes: los iconos se incrustan desde
los SVG de este directorio y los números de contraste están calculados con la fórmula WCAG, no
generados en el navegador. `mobile/options.html?only=<id>&measure=1` escribe en el título
`{h, w, iw}` para medir el alto y comprobar que no hay scroll horizontal (`w === iw`).
