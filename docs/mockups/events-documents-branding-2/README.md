# Fechas y Papeles — propuestas de marca (ronda 2)

Módulos nuevos del repo: `dates` (nombre canónico **`Dates`** / «Fechas», color aceptado
**fuchsia**, versión `1.1.0`) y `papers` (nombre canónico **`Papers`** / «Papeles», color aceptado
**cyan**, versión `1.1.0`). Las **claves técnicas son `dates` y `papers`**; el nombre canónico vive
en el manifest (`name`) y el de interfaz en español se siembra en `public_names` desde
`locales/es.json`, sin tocar la `key` ni la API (`docs/ai/module-system.md`).

El propietario **decidió los nombres** (`dates` = **`Dates`** / «Fechas»; `papers` = **`Papers`** /
«Papeles») y después **aceptó el branding final**: **Fechas** con color **fuchsia** (`#A21CAF` /
`#E879F9`) e icono **P · calendario macizo con ventana**; **Papeles** con color **cyan** (`#0E7490` /
`#22D3EE`) e icono **P · carpeta maciza**. Los dos SVG están en este directorio y son sólidos,
geométricos y de una tinta como OweNo/Finanzas. Las seis opciones de color por módulo siguen
documentadas como histórico de la auditoría (ΔE00, Δh y contraste frente a módulos y semánticos).
Siguiente paso: estos **mockups de módulo con el branding final** para que el propietario los acepte
antes de implementar; este directorio es solo documentación y diseño.

Sobre la ronda 1 ([`../events-documents-branding/`](../events-documents-branding/), PR #520):

- **Nombres decididos.** `Dates` / «Fechas» y `Papers` / «Papeles» sustituyen a los provisionales
  `Events` / `Documents`.
- **Mockups de verdad.** En vez de elegir el color en una tabla, los módulos están pintados en
  pantallas reales maquetadas: [`mockups.html`](mockups.html), [`mockups.png`](mockups.png) y
  [`mockups-mobile.png`](mockups-mobile.png).
- **Más iconos.** Cuatro propuestas nuevas por módulo (D–G), distintas de las de la ronda 1 y de
  NotNow, OweNo, Finanzas y las pestañas.
- **Logos sólidos P–S y más colores.** Rediseño geométrico de una tinta, sólido y de pocas
  primitivas como OweNo/Finanzas, para ambos módulos (sustituye a L–O en Fechas y a H–K en
  Papeles). Seis colores válidos por módulo (fuchsia, cyan, ochre, olive, copper, magenta), todos
  compatibles por parejas.
- **Más alternativas de color y auditoría.** `fuchsia` y `cyan` se suman a `violet`, `sky` y
  `amber`; cada candidato tiene ΔE00 CIEDE2000, Δh, contraste de icono/texto y veredicto contra
  todos los módulos y semánticos (sección «Colores y auditoría de colisiones»).
- **Mockups de módulo para móvil.** `mobile/fechas-modulo.png` y `mobile/papeles-modulo.png`
  enseñan app oscura, panel claro y familia con el branding aceptado. [`mobile/`](mobile/) conserva
  además las diez imágenes de comparación de color e iconos de rondas previas.

Hoja de iconos, nombres y color: [`proposals.png`](proposals.png) (1600×6227). Fuente:
[`sheet.html`](sheet.html). Este directorio es solo documentación y diseño: no toca manifiestos,
código ni traducciones.

## Prototipos HTML funcionales (móvil)

Sustituyen la entrega estática de mockups de módulos por **prototipos HTML funcionales e interactivos**, autocontenidos (CSS, JS y SVG en línea; sin CDNs ni fuentes externas), con `viewport` móvil y sin scroll horizontal a 390 px. Publicados con GitHub Pages desde la rama `docs/events-documents-branding-2`, carpeta `/docs` (con `docs/.nojekyll` para servir HTML estático sin Jekyll). URLs verificadas con `curl` (HTTP 200, `text/html; charset=utf-8`, HTML de la app sin login):

- **Portada:** https://rferic.github.io/027apps/mockups/events-documents-branding-2/prototipo/index.html
- **Fechas:** https://rferic.github.io/027apps/mockups/events-documents-branding-2/prototipo/fechas.html
- **Papeles:** https://rferic.github.io/027apps/mockups/events-documents-branding-2/prototipo/papeles.html

Fuentes: [`prototipo/index.html`](prototipo/index.html), [`prototipo/fechas.html`](prototipo/fechas.html) y [`prototipo/papeles.html`](prototipo/papeles.html). Los datos y archivos son de demo en memoria: recargar restablece el estado inicial.

**Fechas (`dates` · `Dates` / «Fechas» · fucsia · icono P)** — app oscura con datos de demo en memoria:

- **Próximos es la pantalla principal** y la pestaña activa al cargar (primera pestaña); **Calendario** queda como segunda pestaña. Ambas cambian sin recargar.
- **Widget de portada `next`**: tarjeta destacada y claramente etiquetada «Widget de portada · next» con «Faltan N días · <título del siguiente evento>», calculada con los datos de demo y actualizada al crear, editar o borrar eventos; tocarla abre la ficha de ese evento. Es una maqueta funcional (el widget real es T10).
- **Próximos** lista los 30 días siguientes, ordenados por inicio, con participantes, recordatorios y origen Papeles. **Calendario** navega por meses (anterior, siguiente, Hoy), marca el día de hoy, pinta rangos de todo el día en banda (también al cruzar de semana) y eventos con hora en su celda.
- Tocar un evento abre su **ficha**: título, tipo, forma de tiempo, participantes (solo personas con acceso), recordatorios, notas y última edición; acciones **Editar**, **Salir** (deshabilitado si eres el creador) y **Borrar** con confirmación. Si el evento es de origen `source`, la fecha queda bloqueada y aparece el enlace a Papeles.
- **+ Nuevo** y **Editar** abren un formulario real con las tres formas de tiempo (todo el día con fin opcional, hora concreta, rango con hora), participantes, recordatorios y notas; la validación es visible (título, fecha, fin anterior al inicio, horas) y al guardar actualiza la lista y la ficha sin recargar.

**Papeles (`papers` · `Papers` / «Papeles» · cyan · icono P)** — app oscura con datos de demo en memoria:

- **Búsqueda** instantánea por título, titular, sujeto, categoría o número y **chips de categoría** que filtran; lista con bandas de caducidad (`≤ 7 días`, `≤ 30 días`, `≤ 60 días`, `Al día`, `Sin caducidad`), etiquetas de caducado/caduca y chip de alertas.
- **Resumen** interactivo «Por vencer» / «En trámite» / «Caducado» con contadores recalculados al renovar, cambiar trámite o crear documentos; tocarlo filtra la lista.
- Tocar un documento abre su **ficha**: categoría, sujeto, titular, número enmascarado con **Mostrar/Ocultar**, caducidad y banda, **interruptor de alertas**, **Renovar +1 año** (avanza la fecha), **Iniciar/Cancelar trámite** e historial.
- **Archivos locales (solo en el móvil Android)**: sección funcional en la ficha con archivos de ejemplo que abren contenido de demostración real: PDF mínimo generado como blob («ITV-2026.pdf · 420 KB», «Seguro 2026.pdf · 1,2 MB», «DNI-ana.pdf», «Poliza-hogar-2026.pdf», «Pasaporte-Luis.pdf», «Escritura-playa.pdf»), imagen SVG «Foto-ITV.svg · 3 KB» y texto «Certificado-vacuna.txt · 2 KB».
  - **Abrir cada archivo:** tocar cualquier fila abre un visor en la propia app (overlay con cabecera, tipo/tamaño y botón cerrar; también cierra con `Escape` o tocando fuera). Las **imágenes** se muestran en `<img>` con su contenido real; los **PDF** intentan mostrarse en un `<iframe>` con el blob y, como algunos navegadores móviles no los pintan dentro de la página, ofrecen «Abrir en pestaña nueva» (`window.open(blobUrl)`) y una vista previa de ejemplo con el nombre y texto del documento; los **textos** se muestran en `<pre>`.
  - **Añadir archivo real y seguro:** **Añadir archivo** abre un `<input type="file">` real y **Hacer foto** usa `<input type="file" accept="image/*" capture="environment">`. Valida tipo (imagen, PDF o texto), tamaño máximo **20 MB** y **20 adjuntos** por documento, con aviso visible si se supera o no se admite. El archivo elegido se guarda **solo en memoria** con `URL.createObjectURL` (nada se sube a ningún servidor ni sale del navegador), se lista con nombre y tamaño, se puede abrir y se quita revocando su object URL con `URL.revokeObjectURL`.
  - **Nota de seguridad (prototipo y README):** en la app real los archivos se cifran con **AES-256-GCM** en el almacén privado de la app con una clave de **Android Keystore** ligada al desbloqueo/huella (**`BiometricPrompt` al añadir y al abrir**), nunca se suben al servidor (ninguna ruta de la API acepta bytes), y al abrir un PDF se sirve por un **`ContentProvider` propio no exportado** con permiso temporal, sin escribir el archivo en claro en disco; topes de **20 adjuntos y 20 MB**. En el prototipo nada sale del navegador y los archivos añadidos viven solo en memoria. En el panel no hay entrada de archivos ni en la PWA; esta tarjeta simula la app Android.
- **Nuevo documento** abre un formulario real (categoría obligatoria, título, sujeto, titular, número, caducidad, alertas) con validación visible que añade el documento a la lista y recalcula filtros y estados. `papeles.html?doc=doc-itv` abre directamente la ficha de ITV (enlace desde el evento de Fechas).

**Color en los prototipos:** se mantiene `--tone` del módulo (fucsia en Fechas, cyan en Papeles) para tile/cabecera, bandas del calendario, chips, resúmenes, avisos, archivos locales y tintes; los botones primarios, el foco y la pestaña activa usan el acento global verde (`--accent`), igual que en el resto de módulos.

## Mockups de módulos con el branding final

[`mockups.html`](mockups.html) actualizado con el branding aceptado: **Fechas** con icono **P** y
color **fuchsia**; **Papeles** con icono **P** y color **cyan**; nombres `Dates`/«Fechas» y
`Papers`/«Papeles»; claves `dates`/`papers`. Mantiene las pantallas existentes (app oscura y panel
claro; calendario, próximos y detalle compartido; lista, bloque «Por vencer» y ficha; familia de
cinco módulos) y retira las tiras comparativas de colores ya decididos.

| Imagen | Módulo | Qué enseña | Dimensiones | Peso |
|---|---|---|---|---|
| [`mobile/fechas-modulo.png`](mobile/fechas-modulo.png) | Fechas (`dates`) · `Dates` / «Fechas» · fuchsia · P | App oscura (calendario del mes), panel claro (próximos 30 días) y familia | 760×1821 | 180 061 B |
| [`mobile/papeles-modulo.png`](mobile/papeles-modulo.png) | Papeles (`papers`) · `Papers` / «Papeles» · cyan · P | App oscura (lista con caducidades), panel claro (por vencer, trámite y caducado) y familia | 760×2119 | 200 386 B |

Fuente de las dos imágenes móviles: [`mobile/modulos.html`](mobile/modulos.html) (`?only=fechas` o
`?only=papeles`, 760 px, sin scroll horizontal). Las pantallas completas están también en
[`mockups.png`](mockups.png) (1440×7050) y [`mockups-mobile.png`](mockups-mobile.png) (390×14158).
**Pendiente:** aceptación del propietario de estos mockups antes de implementar.

## Hoja de logos y color (aceptada)

Logo y color **ya aceptados** para ambos módulos. Fuente:
[`mobile/logos-colores.html`](mobile/logos-colores.html) (`?only=fechas` o `?only=papeles`, 760 px,
sin scroll horizontal).

| Imagen | Módulo | Qué enseña | Dimensiones | Peso |
|---|---|---|---|---|
| [`mobile/fechas-logo-color.png`](mobile/fechas-logo-color.png) | Fechas (`dates`) · `Dates` / «Fechas» | Logos sólidos P–S (aceptado P · calendario macizo con ventana) en 64 px y a 20 px; seis colores válidos; tira de la familia | 760×1840 | 245 667 B |
| [`mobile/papeles-logo-color.png`](mobile/papeles-logo-color.png) | Papeles (`papers`) · `Papers` / «Papeles» | Logos sólidos P–S (aceptado P · carpeta maciza) en 64 px y a 20 px; seis colores válidos; tira de la familia | 760×1854 | 245 704 B |

Cada hoja muestra sus cuatro logos en grande (64 px) y a 20 px sobre tile oscuro y fila clara, y
para cada uno de los seis colores su par claro/oscuro, icono a 20 px en ambas superficies,
contraste de icono y texto, ΔE00/Δh mínimos frente a los módulos y ΔE00 mínimo semántico. La tira de
familia usa la pareja aceptada **fuchsia + cyan** y comprueba que los cinco módulos no coinciden
(ΔE00 mínimo 16,9 / 21,0).

## Índice de imágenes para móvil

Todas miden 760 px de ancho y pesan menos de 300 000 bytes.

| Archivo | Contenido | Dimensiones | Peso |
|---|---|---|---|
| [`mobile/fechas-modulo.png`](mobile/fechas-modulo.png) | Mockup de módulo Fechas · branding aceptado (app + panel + familia) | 760×1821 | 180 061 B |
| [`mobile/papeles-modulo.png`](mobile/papeles-modulo.png) | Mockup de módulo Papeles · branding aceptado (app + panel + familia) | 760×2119 | 200 386 B |
| [`mobile/fechas-logo-color.png`](mobile/fechas-logo-color.png) | Hoja de logos P–S y colores · Fechas | 760×1840 | 245 667 B |
| [`mobile/papeles-logo-color.png`](mobile/papeles-logo-color.png) | Hoja de logos P–S y colores · Papeles | 760×1854 | 245 704 B |
| [`mobile/fechas-fuchsia.png`](mobile/fechas-fuchsia.png) | Opción de color Fechas · fuchsia | 760×1307 | 147 734 B |
| [`mobile/fechas-cyan.png`](mobile/fechas-cyan.png) | Opción de color Fechas · cyan | 760×1287 | 146 233 B |
| [`mobile/fechas-violet.png`](mobile/fechas-violet.png) | Opción de color Fechas · violet | 760×1307 | 149 473 B |
| [`mobile/fechas-sky.png`](mobile/fechas-sky.png) | Opción de color Fechas · sky | 760×1307 | 148 807 B |
| [`mobile/papeles-cyan.png`](mobile/papeles-cyan.png) | Opción de color Papeles · cyan | 760×1405 | 160 057 B |
| [`mobile/papeles-fuchsia.png`](mobile/papeles-fuchsia.png) | Opción de color Papeles · fuchsia | 760×1405 | 160 300 B |
| [`mobile/papeles-amber.png`](mobile/papeles-amber.png) | Opción de color Papeles · amber | 760×1405 | 162 278 B |
| [`mobile/papeles-sky.png`](mobile/papeles-sky.png) | Opción de color Papeles · sky | 760×1405 | 162 329 B |
| [`mobile/fechas-iconos.png`](mobile/fechas-iconos.png) | Iconos D–G de Fechas en grande y a 20 px (ronda previa) | 760×811 | 94 229 B |
| [`mobile/papeles-iconos.png`](mobile/papeles-iconos.png) | Iconos D–G de Papeles en grande y a 20 px (ronda previa) | 760×867 | 97 310 B |

## Logos sólidos P–S (estilo OweNo / Finanzas, aceptados)

Logos de una tinta (`viewBox="0 0 24 24"`, `fill`/`stroke="currentColor"`), aptos como máscara CSS de
`ModuleIcon`, con el lenguaje de los iconos vivos: formas **sólidas, geométricas y gruesas**, de 2–4
primitivas, remates redondeados y recortes/opacidades, sin trazos finos ni detalles menudos. Evitan
NotNow (nota con esquina y check), OweNo (dos círculos), Finanzas (monograma F), las pestañas y las
propuestas anteriores (D–O). **Sustituyen en las hojas limpias a L–O en Fechas y a H–K en Papeles**;
los SVG anteriores quedan en el directorio como referencia. A 20 px, 1 unidad del `viewBox` mide
0,833 px.

### Fechas (`dates`) · logos sólidos P–S

| Logo | Nombre | Concepto | Geometría y lectura honesta a 20 px |
|---|---|---|---|
| **P** | Calendario macizo con ventana — [`events-p-calendar.svg`](events-p-calendar.svg) | Calendario en bloque sólido con día recortado. | **Aceptado.** Bloque de 14,7 × 13,5 px (15,7 px con las dos anillas de 2,5 × 4,7 px); ventana recortada de 6,3 × 6,0 px; esquinas del bloque de 2,8 px. Bloque, anillas y ventana se leen sin ambigüedad; es el calendario más directo del juego. |
| Q | Reloj macizo — [`events-q-clock.svg`](events-q-clock.svg) | Tiempo y cuenta atrás: reloj de aro grueso con agujas sólidas. | Aro de 15,7 px de diámetro exterior y 2,3 px de grosor; esfera calada de 11,0 px; agujas de 2,3 px de trazo con remates redondeados dentro del hueco. El reloj se lee de inmediato; el aro grueso resiste a 20 px y las agujas no se cierran. |
| R | Calendario apaisado macizo — [`events-r-calendar-wide.svg`](events-r-calendar-wide.svg) | Bloque ancho de calendario con ventana horizontal de día. | Bloque de 16,0 × 11,8 px (13,8 px con las pestañas de 2,5 × 4,5 px); ventana de 8,3 × 3,7 px; esquinas de 3,0 px. Pestañas y ventana lo leen como calendario; es el más ancho y menos convencional del juego. |
| S | Monograma D — [`events-s-monogram-d.svg`](events-s-monogram-d.svg) | Inicial D geométrica maciza, hermana del monograma F de Finanzas. | 13,0 × 13,7 px; barra de 2,8 px; techo, base y bolsa de 3,7 px; contra recortada de 6,5 × 6,3 px. La D se lee nítida a 20 px; no es un símbolo de calendario, pero encaja como monograma geométrico de Dates. |

### Papeles (`papers`) · logos sólidos P–S

| Logo | Nombre | Concepto | Geometría y lectura honesta a 20 px |
|---|---|---|---|
| **P** | Carpeta maciza — [`documents-p-folder.svg`](documents-p-folder.svg) | Carpeta sólida con lengüeta y ranura de etiqueta. | **Aceptado.** Cuerpo de 15,7 × 10,3 px; lengüeta de 7,3 × 5,2 px; ranura recortada de 7,7 × 2,5 px; esquinas de 2,7 px. Carpeta, lengüeta y ranura se leen juntas; es el icono más directo de papeles. |
| Q | Hoja maciza — [`documents-q-sheet.svg`](documents-q-sheet.svg) | Documento en página sólida con tres líneas gruesas recortadas. | Hoja de 11,3 × 15,3 px; líneas de 6,0 × 2,0 px (dos) y 4,0 × 2,0 px (una), separadas 1,3 px. Página y tres líneas se leen; los huecos de 1,3 px aguantan a 20 px y no se parece a la nota con check de NotNow. |
| R | Pila de hojas maciza — [`documents-r-stack.svg`](documents-r-stack.svg) | Dos hojas superpuestas: la trasera al 45 % y la frontal con ranura. | Hoja trasera de 11,2 × 13,2 px (opacidad .45) y frontal de 10,3 × 12,7 px desplazada 2,5 px en x y 1,7 px en y; ranura de 5,7 × 2,2 px. El desplazamiento y el gris de la trasera se leen como pila; la ranura frontal queda nítida. |
| S | Lingote de archivo — [`documents-s-ingot.svg`](documents-s-ingot.svg) | Bloque trapezoidal macizo con ranura, como un lingote de papeles guardados. | 14,5 × 11,2 px; biseles de 2,7 px; ranura de 6,7 × 2,2 px. Bloque y ranura se leen; es el más abstracto y puede evocar un peso o lingote, pero encaja en el lenguaje geométrico de Finanzas. |

## Seis opciones de color por módulo (fuchsia y cyan aceptados)

Las seis opciones son válidas para los dos módulos y **compatibles entre sí por parejas**: cualquier
combinación Fechas + Papeles entre ellas cumple ΔE00 ≥ 12 y Δh ≥ 20° en ambos temas. La pareja más
ajustada es `ochre` + `olive` (ΔE00 12,7 / 14,3; Δh 23,3° / 21,6°). El propietario aceptó
**Fechas fuchsia + Papeles cyan** (ΔE00 37,3 / 47,3; Δh 90,5° / 105,1°; contraste 1,18 / 1,36); las
otras cuatro quedan como opciones válidas no elegidas.

Mismos umbrales que arriba: icono ≥ 3:1 en tile oscuro (color al 14 % sobre `#0E0F11`) y fila
`#ECEEF0`; texto ≥ 4,5:1 (tarjeta `#0E0F11` / fila `#ECEEF0`); ΔE00 ≥ 12 y Δh ≥ 20° frente a cada
otro módulo en ambos temas; ΔE00 ≥ 12 frente a cada semántico (`accent`, `brand`, `destructive`,
`success`, `warning`, `muted-foreground`). `fuchsia` y `cyan` ya existen como slots `--module-*`;
`ochre`, `olive`, `copper` y `magenta` son **tokens nuevos propuestos** que habría que añadir a
`MODULE_COLORS` y `globals.css` si se eligen (cambio de código futuro, fuera de este PR).

| Color | Claro / oscuro | Icono tile / fila | Texto fila | ΔE00 vs OweNo (L/D) | ΔE00 vs NotNow (L/D) | ΔE00 vs Finanzas (L/D) | Δh mín. (L/D) | ΔE00 semánticos (L/D) | Veredicto |
|---|---|---|---|---|---|---|---|---|---|
| **fuchsia** | `#A21CAF` / `#E879F9` | 6,36:1 / 5,44:1 | 5,44:1 | 46,2 / 51,3 | 16,9 / 21,0 | 26,6 / 21,9 | 22,4° / 29,5° (NotNow) | 23,3 / 23,5 (`muted-fg`) | **Aceptado Fechas** |
| **cyan** | `#0E7490` / `#22D3EE` | 8,31:1 / 4,61:1 | 4,61:1 | 25,2 / 27,1 | 21,9 / 31,6 | 20,8 / 21,4 | 36,0° / 48,7° (Finanzas) | 15,6 / 21,7 (`muted-fg` / `accent`) | **Aceptado Papeles** |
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

### Fechas (`dates`)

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

### Papeles (`papers`)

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

Los logos vigentes P–S están arriba; esta sección conserva la lectura de D–G como referencia. Los ocho SVG de esta ronda están en este directorio. Evitan las formas de las pestañas de la app (casa,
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
(`#4D7C0F / #A3E635`). **`fuchsia` y `cyan` son los colores aceptados**, pero todavía no están en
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

### Candidatos para Fechas (`dates`)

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

### Candidatos para Papeles (`papers`)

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
| **Fechas fuchsia vs Papeles cyan** | 37,3 / 47,3 | 90,5° / 105,1° | 1,18 / 1,36 | **pareja aceptada** |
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

## Mockups de módulos

Los mockups completos están en [`mockups.html`](mockups.html) (fuente), [`mockups.png`](mockups.png)
(1440×7050) y [`mockups-mobile.png`](mockups-mobile.png) (390×14158, para revisar desde el móvil).
Usan el branding aceptado: **Fechas · Dates · fuchsia · P (calendario macizo con ventana)** y
**Papeles · Papers · cyan · P (carpeta maciza)**. Las tiras comparativas de color ya decididas se
retiraron; el histórico de opciones está en las hojas de logos y color y en las tablas de README.

Las imágenes móviles de módulo son [`mobile/fechas-modulo.png`](mobile/fechas-modulo.png) y
[`mobile/papeles-modulo.png`](mobile/papeles-modulo.png) (ver tabla e índice arriba; fuente
[`mobile/modulos.html`](mobile/modulos.html)). Las diez imágenes de comparación de rondas previas
siguen en `mobile/`:

**Imágenes de comparación de color e iconos (rondas previas)**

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
- **Tarjeta del módulo**: en la familia; las pantallas usan fuchsia, color aceptado.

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
- **Tarjeta del módulo**: en la familia; las pantallas usan cyan, color aceptado.

**Familia y color**

- **Los cinco módulos juntos**: grid de la app en oscuro (OweNo, NotNow, Finanzas, Fechas,
  Papeles), barra lateral del panel en claro y widgets del dashboard, con la pareja aceptada
  fuchsia + cyan y los iconos P en Fechas y Papeles.

## Branding aceptado

- **Fechas (`dates`)**
  - **Nombre:** **`Dates`** / «Fechas».
  - **Logo:** **P · Calendario macizo con ventana**
    ([`events-p-calendar.svg`](events-p-calendar.svg)): bloque sólido de 14,7 × 13,5 px con dos
    anillas integradas y ventana de 6,3 × 6,0 px, legible a 20 px.
  - **Color:** **fuchsia** (`#A21CAF` / `#E879F9`): icono 6,36:1 / 5,44:1; texto en fila 5,44:1;
    ΔE00 mín. 16,9 / 21,0 y Δh 22,4° / 29,5° frente a NotNow indigo; semánticos ≥ 23,3.
- **Papeles (`papers`)**
  - **Nombre:** **`Papers`** / «Papeles».
  - **Logo:** **P · Carpeta maciza** ([`documents-p-folder.svg`](documents-p-folder.svg)): carpeta
    sólida de 15,7 × 10,3 px con lengüeta y ranura, legible a 20 px.
  - **Color:** **cyan** (`#0E7490` / `#22D3EE`): icono 8,31:1 / 4,61:1; texto en fila 4,61:1; ΔE00
    mín. 20,8 / 21,4 y Δh 36,0° / 48,7° frente a Finanzas graphite; semánticos ≥ 15,6.
- **Pareja aceptada:** fuchsia + cyan (ΔE00 37,3 / 47,3; Δh 90,5° / 105,1°; contraste 1,18 / 1,36).
  `fuchsia` y `cyan` ya existen como slots `--module-*` en `globals.css`; la implementación futura
  (fuera de este PR) añadirá los dos colores a `MODULE_COLORS`, los SVG P como iconos y los nombres
  y claves decididos. Las otras cuatro opciones de color (`ochre`, `olive`, `copper`, `magenta`) y
  los logos Q–S quedan documentados como alternativas no elegidas.
- **Estado:** mockups de módulo con el branding aceptado listos para revisión del propietario; no se
  implementa nada en código, manifests ni locales hasta su aceptación.

## Reproducir la hoja y los mockups

```bash
cd docs/mockups/events-documents-branding-2
CHROME=~/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell

# Hoja de nombres, iconos y color (1600×6227)
"$CHROME" --headless --disable-gpu --no-sandbox --hide-scrollbars \
  --window-size=1600,6227 --screenshot="$PWD/proposals.png" "file://$PWD/sheet.html"

# Mockups (1440×7050)
"$CHROME" --headless --disable-gpu --no-sandbox --hide-scrollbars \
  --window-size=1440,7050 --screenshot="$PWD/mockups.png" "file://$PWD/mockups.html"

# Mockups para móvil (390×14158)
"$CHROME" --headless --disable-gpu --no-sandbox --hide-scrollbars \
  --window-size=390,14158 --screenshot="$PWD/mockups-mobile.png" "file://$PWD/mockups.html"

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

# Mockups de módulo para móvil (fechas 760×1821 · papeles 760×2119)
for spec in fechas:1821 papeles:2119; do
  id="${spec%%:*}"; h="${spec##*:}"
  "$CHROME" --headless --disable-gpu --no-sandbox --hide-scrollbars \
    --window-size=760,"$h" --screenshot="$PWD/mobile/$id-modulo.png" \
    "file://$PWD/mobile/modulos.html?only=$id"
done
```

Los altos son `document.documentElement.scrollHeight` a ese ancho; si cambia el texto, se obtiene
con `--dump-dom` y un `<script>document.title=document.documentElement.scrollHeight</script>`
inyectado en una copia, o con Playwright: `../../apps/admin/node_modules/.bin/playwright screenshot
--viewport-size=1440,900 --full-page mockups.html mockups.png`.

`sheet.html`, `mockups.html`, `mobile/options.html`, `mobile/logos-colores.html` y `mobile/modulos.html` son las fuentes: los iconos se incrustan desde
los SVG de este directorio y los números de contraste están calculados con la fórmula WCAG, no
generados en el navegador. `mobile/options.html?only=<id>&measure=1` escribe en el título
`{h, w, iw}` para medir el alto y comprobar que no hay scroll horizontal (`w === iw`).
