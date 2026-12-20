# Eventos y Documentos — propuestas de marca

Módulos nuevos del repo: `events` (hoy `name: Events`, color provisional `rose`, versión `1.1.0` en `sprint/27-eventos-impl`) y `documents` (hoy `name: Documents`, color provisional `amber`, versión `1.1.0` en `sprint/28-documentos-impl`).

Hoja visual: [`proposals.png`](proposals.png) (1600×6185). Fuente: [`sheet.html`](sheet.html). Esta propuesta es solo documentación y diseño: no toca manifiestos, código ni traducciones.

Se propone nombre, color e icono para cada módulo con el mismo método que Finanzas
([`../finances-branding-3/`](../finances-branding-3/) y [`../finances-colours/`](../finances-colours/)):
fila 0 = propuesta actual del manifest, tres alternativas de icono por módulo, tres colores libres
por módulo y la fila «familia» con OweNo, NotNow, Finanzas y los dos módulos nuevos juntos.

## Qué se ha medido

- **Superficies reales.** Tarjeta de módulo de la app en tema oscuro: `--surface` `#0E0F11`; el tile
  es `color-mix(in srgb, <color> 14%, transparent)` sobre esa superficie, como `.app-mod-tile`
  (`apps/admin/src/app/app/app.css`). Fila de la barra lateral del panel en tema claro: `bg-muted`
  `#ECEEF0` de `--muted` (`apps/admin/src/design-tokens.css`), icono de 20 px pintado con
  `var(--module-<color>)` y etiqueta `--muted-foreground` `#5B6472`, como `PanelNav` variant
  `sidebar` (`apps/admin/src/components/panel-nav.tsx`).
- **Icono en una tinta.** `ModuleIcon` pinta el SVG como máscara CSS con el color del módulo; por
  eso todos los SVG son `viewBox="0 0 24 24"`, `fill="currentColor"` (una sola tinta), sin color
  propio, degradado ni el verde de marca. La forma es independiente del color: en la hoja, la
  escalera de 64/24/20 px de los iconos va en tinta neutra y el tile/fila con el color recomendado.
- **Umbral.** 4,5:1 para texto y 3:1 para el icono (WCAG 2.1, 1.4.3 y 1.4.11), calculados con la
  fórmula de luminancia relativa `(L1 + 0,05) / (L2 + 0,05)`, no a ojo.
- **El nombre no va en el color.** En la tarjeta de la app es `color: inherit` (`--foreground`
  `#F7F8F8`, **18,0:1** sobre `#0E0F11`); en la fila del panel es `--muted-foreground` `#5B6472`
  (**5,1:1** sobre `#ECEEF0`). Es idéntico en todos los colores. La columna «color como nombre»
  es la hipótesis de pintar la etiqueta con el color del módulo: sobre la superficie de la
  tarjeta (`#0E0F11`) o de la fila (`#ECEEF0`).
- **El 20 px es geometría.** A 20 px, 1 unidad del `viewBox` mide 0,833 px. Las medidas de la
  lectura honesta salen de las coordenadas de cada SVG a esa escala.

## Iconos

Los ocho SVG están en este directorio. Evitan las formas de las pestañas de la app (casa,
cuadrícula 2×2, engranaje) y las de NotNow (nota maciza con esquina doblada y check recortado),
OweNo (dos círculos superpuestos) y Finanzas (monograma G/F de dos barras y punto). Ninguno es un
portapapeles genérico.

### Eventos

| Propuesta | Icono | Concepto | ¿Sobrevive a 20 px? |
|---|---|---|---|
| **0** | Calendario actual: marco, dos anillas y dos renglones — [`events-0-calendar-current.svg`](events-0-calendar-current.svg) | Propuesta actual del manifest (`sprint/27-eventos-impl`). | Sí, pero justo: marco de 1,7 px y renglones de 1,5 px con ~1 px de hueco; pueden cerrarse en pantallas de baja densidad. |
| **A** | Calendario con corazón — [`events-a-calendar-heart.svg`](events-a-calendar-heart.svg) | Cumpleaños, aniversarios y fechas de familia. | **Sí.** Marco de 1,7 px, corazón de 6,0 × 6,3 px y huecos de 1,4–2,3 px. La más propia. |
| **B** | Calendario con día marcado — [`events-b-calendar-day.svg`](events-b-calendar-day.svg) | Una fecha señalada en el mes. | **Sí, con la mayor claridad:** cuadrado de 5,5 px y huecos de 1,8–2,6 px. Directa, pero genérica. |
| **C** | Vela de cumpleaños — [`events-c-birthday-candle.svg`](events-c-birthday-candle.svg) | Celebración: cumpleaños y aniversarios. | **Sí**, inconfundible: llama de 3,8 × 5,8 px, cuerpo de 5,7 × 7,8 px y 1,75 px de separación. Estrecha el módulo a celebraciones. |

**Lectura honesta a 20 px**

- **0 · Calendario actual.** El marco mide 15,0 × 13,3 px (15,8 px de alto con las dos anillas),
  con un trazo de ~1,7 px; la ventana interior queda en 11,7 × 7,5 px. Los dos renglones miden
  1,5 px de alto con 1,0 px de hueco y el segundo es más corto (4,2 px): a 20 px se leen como
  dos líneas de cita, pero en una pantalla de baja densidad el hueco de 1 px puede cerrarse y
  convertirlas en una mancha o en una lista. La silueta es un calendario inequívoco y no se
  confunde con NotNow, OweNo ni Finanzas; su límite es ser el calendario genérico de cualquier
  app.

- **A · Calendario con corazón.** El marco mide 14,0 × 13,7 px con trazo de 1,7 px; las anillas
  son dos pastillas de 1,9 × 3,8 px que sobresalen ~1,8 px. La ventana interior es de 10,7 ×
  9,3 px y el corazón de 6,0 × 6,3 px, separado del marco por 1,4 px arriba, 1,7 px abajo y
  2,3 px a los lados. A 20 px el corazón se lee con sus dos lóbulos y la punta; no se cierra ni
  se confunde con un cuadrado. Es la propuesta más propia: el marco dice calendario y el corazón
  dice familia. Su riesgo es de matiz: en otras apps un corazón significa «favorito»; dentro de
  un calendario y con la etiqueta «Eventos» se lee como fechas de familia.

- **B · Calendario con día marcado.** Usa el mismo marco de 14,0 × 13,7 px y anillas de A; en
  lugar del corazón lleva un cuadrado macizo de 5,5 × 5,5 px con esquinas redondeadas (radio
  ~1,3 px), con huecos de 2,0 px arriba, 1,8 px abajo y 2,6 px a los lados. Es la más robusta de
  las cuatro: no hay detalle fino que se rompa. Su debilidad es semántica y de novedad: evoca
  «calendario con un día seleccionado» y es casi cualquier icono de calendario; no aporta
  identidad propia frente a Finanzas o NotNow.

- **C · Vela de cumpleaños.** La llama mide 3,8 × 5,8 px y el cuerpo de la vela 5,7 × 7,8 px,
  con 1,75 px de hueco entre ambos y 15,3 px de alto total. A 20 px se distinguen llama y cuerpo
  sin tocarse; no es una mancha ni se parece a los otros iconos. Es la más distinta de todas en
  silueta, pero su significado es estrecho: dice «cumpleaños» o «celebración», no «cita»,
  «recordatorio» ni «calendario compartido». Si el módulo se presenta como calendario familiar
  con recordatorios, la vela puede prometer menos de lo que hace.

### Documentos

| Propuesta | Icono | Concepto | ¿Sobrevive a 20 px? |
|---|---|---|---|
| **0** | Hoja doblada actual: esquina y dos renglones — [`documents-0-folded-sheet-current.svg`](documents-0-folded-sheet-current.svg) | Propuesta actual del manifest (`sprint/28-documentos-impl`). | Sí, con reservas: comparte la silueta de hoja con esquina doblada con NotNow y los renglones de 1,5 px quedan justos. |
| **A** | Sello con cintas — [`documents-a-wax-seal.svg`](documents-a-wax-seal.svg) | Documento oficial, certificado, escritura. | **Sí, sin reservas:** sello de 8,7 px, cintas de 2 px y 2 px de hueco. Silueta propia. |
| **B** | Carnet de identidad — [`documents-b-id-card.svg`](documents-b-id-card.svg) | Personas y titulares: DNI, pasaporte, tarjeta sanitaria. | Se reconoce la tarjeta, pero el retrato y las barras (1,3–1,8 px) se emborronan a 20 px. |
| **C** | Carpeta con lengüeta — [`documents-c-folder.svg`](documents-c-folder.svg) | Archivador de la familia. | **Sí, con claridad total:** silueta de 13,8 × 13,6 px. Robusta, pero genérica y sin pista de caducidad. |

**Lectura honesta a 20 px**

- **0 · Hoja doblada actual.** La hoja mide 11,5 × 14,7 px, con un pliegue de 4,0 px y dos
  renglones de 1,5 px de alto separados por 1,5 px. Se lee como documento y el pliegue es visible
  a 20 px, pero la silueta —rectángulo vertical con esquina superior derecha doblada— es la misma
  familia visual que la nota de NotNow (allí maciza, con el check recortado y sin renglones): en
  una barra lateral juntos pueden parecer dos variantes del mismo icono. Los renglones, además,
  son lo primero que se pierde en un render pequeño.

- **A · Sello con cintas.** El sello es un círculo macizo de 8,7 px de diámetro y las dos cintas
  miden ~2 px de ancho y ~7 px de largo, con 2 px de hueco entre ellas en la parte superior. El
  conjunto ocupa 8,7 × 15 px y no tiene ningún hueco interior que se pueda cerrar. A 20 px se
  lee como sello, medalla o roseta de certificado: documento oficial, escritura o título. Es la
  más propia del módulo y la que más se aleja de NotNow, OweNo y Finanzas: no comparte ni la nota
  doblada, ni los círculos superpuestos, ni el monograma. Su matiz es que un sello también
  suena a premio o medalla; con la etiqueta «Documentos» y el tile de color, se lee como
  documentación oficial.

- **B · Carnet de identidad.** La tarjeta mide 15,0 × 10,3 px, con el retrato recortado a la
  izquierda (cabeza de 3,3 px y hombros de 4,7 × 2,4 px) y dos barras a la derecha (5,1 × 1,8 px
  y 3,6 × 1,8 px con 1,3 px de hueco). A 24 y 64 px se lee un carné con foto y datos; a 20 px la
  silueta horizontal de tarjeta aguanta, pero la cabeza y los hombros quedan separados por
  0,7 px y las barras son de 1,8 px: el interior se emborrona y el icono puede leerse como
  tarjeta de contacto o tarjeta bancaria. Es la propuesta que mejor conecta con «titulares» y
  peor sobrevive al tamaño pequeño.

- **C · Carpeta con lengüeta.** La silueta maciza mide 13,8 × 13,6 px, con un escalón de lengüeta
  de ~2,2 px arriba a la izquierda. Es la forma más limpia y robusta de las cuatro: a 20 px no
  hay detalle que se pierda y se reconoce como carpeta al instante. Su problema es la
  genericidad: es la carpeta de cualquier app de archivos y no dice «documento oficial», «titular»
  ni «caducidad»; además el panel ya tiene un dominio de Backups y almacenamiento, aunque su icono
  es una base de datos y no una carpeta. Frente a NotNow y Finanzas no hay parecido de forma.

### Distancia con los iconos que ya existen

| Icono | Forma | 20 px | Qué evoca | Riesgo de parecido |
|---|---|---|---|---|
| NotNow | Nota maciza, esquina doblada, check recortado | Muy bueno | Tarea completada | — |
| OweNo | Dos círculos superpuestos con solape | Muy bueno | Gasto compartido | — |
| Finanzas | Monograma F de dos barras y punto | Excelente | Inicial de Finanzas | — |
| Eventos 0 | Calendario con marco, anillas y renglones | Justo por los renglones | Calendario | Ninguno; es el calendario genérico. |
| Eventos A | Calendario con corazón | Bueno | Fechas de familia | Ninguno: marco + corazón, sin nota ni monograma. |
| Eventos B | Calendario con día macizo | Muy bueno | Fecha señalada | Ninguno; genérico de calendario. |
| Eventos C | Vela con llama | Muy bueno | Cumpleaños | Ninguno; silueta muy distinta, quizá de otro dominio (fiesta). |
| Documentos 0 | Hoja con esquina doblada y renglones | Justo | Documento | **Medio:** misma silueta de hoja doblada que NotNow; se distingue por ser contorno y no maciza. |
| Documentos A | Sello circular con dos cintas | Muy bueno | Documento oficial / certificado | Ninguno: no son círculos superpuestos como OweNo ni el monograma de Finanzas. |
| Documentos B | Tarjeta con retrato y barras | Justo | Carné / identidad | Bajo: tarjeta horizontal; no se parece a NotNow ni a Finanzas, pero puede recordar una tarjeta bancaria. |
| Documentos C | Carpeta maciza con lengüeta | Muy bueno | Archivo / carpeta | Ninguno de forma; genérico de sistema de archivos. |

## Colores

`MODULE_COLORS` (`packages/core/src/modules/manifest.ts`) tiene nueve colores: teal, indigo,
violet, amber, rose, emerald, sky, slate y graphite. **Ya usados:** `indigo` = NotNow (`todo`),
`emerald` = OweNo (`owe-no`), `graphite` = Finanzas (`finances`). **Libres:** teal, violet, amber,
rose, sky y slate. Los pares claro/oscuro salen de los slots `--module-*` de
`apps/admin/src/app/globals.css`.

Se parte del provisional de cada módulo (fila 0) y se proponen tres alternativas libres por
módulo. En Documentos el provisional `amber` es además el recomendado, así que sus tres
alternativas son `sky`, `violet` y `slate`. Dos módulos no deben compartir color: están en la
misma barra lateral y en el mismo grid; si los dos usan `sky` o los dos usan `amber`, se leen como
el mismo módulo.

### Eventos

| | Color | Claro | Oscuro | Icono 20 px · tile / fila | Nombre · tarjeta / fila | Color como nombre · tarjeta / fila | Dice sin palabras | En familia |
|---|---|---|---|---|---|---|---|---|
| **0** | rose | `#BE123C` | `#FB7185` | 5,9:1 / 5,4:1 | 18,0:1 / 5,1:1 | 7,1:1 / 5,4:1 | Alerta, error, «peligro»; también celebración rosa. | **Intruso:** es el token destructivo, no un módulo. |
| **A** | violet | `#7624F4` | `#9D6CFF` | 4,7:1 / 5,4:1 | 18,0:1 / 5,1:1 | 5,5:1 / 5,4:1 | Celebración, calendario, noche; también fantasma y IA. | Par frío junto a NotNow; el tono morado lo separa del indigo. |
| **B** | sky | `#035ADE` | `#5B9BFF` | 5,7:1 / 5,1:1 | 18,0:1 / 5,1:1 | 6,9:1 / 5,1:1 | Agenda, orden, confianza, cielo. | Par legítimo, pero cerca de NotNow indigo (1,08 / 1,05:1). |
| **C** | amber | `#B45309` | `#FBBF24` | 8,8:1 / 4,3:1 | 18,0:1 / 5,1:1 | 11,5:1 / **4,3:1 ✗** | Aviso, recordatorio, otoño; también papel. | Tercero cálido; compite con el ámbar de Documentos y con `--warning`. |

### Documentos

| | Color | Claro | Oscuro | Icono 20 px · tile / fila | Nombre · tarjeta / fila | Color como nombre · tarjeta / fila | Dice sin palabras | En familia |
|---|---|---|---|---|---|---|---|---|
| **0** | amber | `#B45309` | `#FBBF24` | 8,8:1 / 4,3:1 | 18,0:1 / 5,1:1 | 11,5:1 / **4,3:1 ✗** | Papel, carpeta kraft, sello; también aviso. | Tercero cálido y distinto frente a emerald, indigo y graphite. |
| **A** | sky | `#035ADE` | `#5B9BFF` | 5,7:1 / 5,1:1 | 18,0:1 / 5,1:1 | 6,9:1 / 5,1:1 | Institución, trámite, confianza, sello azul. | Par legítimo; vecino de NotNow indigo (1,05–1,08:1). |
| **B** | violet | `#7624F4` | `#9D6CFF` | 4,7:1 / 5,4:1 | 18,0:1 / 5,1:1 | 5,5:1 / 5,4:1 | Sello oficial, tinta morada; también celebración. | Choca con Eventos si allí se elige violeta; misma luminancia que NotNow en claro. |
| **C** | slate | `#5B6472` | `#8A8F98` | 5,0:1 / 5,1:1 | 18,0:1 / 5,1:1 | 5,9:1 / 5,1:1 | Archivo neutro, pizarra; también «sin marca». | Neutro, pero se pega a Finanzas graphite (1,27 / 1,73:1). |

**Notas de lectura**

- **Descarte de teal** (no figura como candidato): su oscuro `#1CC29F` es exactamente el verde de
  marca en oscuro (`--brand` y `--module-teal`) y su claro está a 1,02:1 del emerald claro de
  OweNo; en familia sería un segundo verde indistinguible de OweNo y de la marca.
- **Descarte de rose** (fila 0 de Eventos): su claro `#BE123C` es exactamente `--destructive`
  claro y su oscuro `#FB7185` es `--destructive` oscuro (1,00:1 en los dos temas). Un módulo
  pintado con el color de error pide atención antes de abrirse; en la barra lateral se lee como
  alerta. Además, en claro coincide en luminancia con NotNow indigo (1,00:1).
- **Descarte de slate** (alternativa C de Documentos): sus dos valores `#5B6472` / `#8A8F98` son
  exactamente `--muted-foreground` claro y oscuro (1,00:1 en ambos temas). En la interfaz se lee
  como cromo o texto secundario, no como marca; y junto a Finanzas graphite queda a 1,27:1 en
  oscuro y 1,73:1 en claro.
- **El problema de violet**: pasa contraste y tiene un tono morado claro, pero en claro su
  luminancia coincide con NotNow indigo `#4F46E5` (1,00:1) y en oscuro queda a 1,17:1. La
  relación de contraste entre dos colores de acento no es un criterio WCAG de texto, pero sí
  indica que brillan igual: de noche o en una pantalla con poca saturación, la diferencia es de
  tono (morado frente a azul-violeta), no de luminancia. El icono y la etiqueta siguen
  identificando cada fila, pero es la vecindad a vigilar.
- **El problema de amber**: pasa el 3:1 de icono en las dos superficies (8,8:1 tile, 4,3:1 fila)
  y el nombre no cambia (18,0:1 / 5,1:1); pero en la fila clara baja de 4,5:1, así que **falla
  si el color se usara como texto** (4,3:1). Además vive en la familia del aviso naranja
  (`--warning` `#B93815` claro, `#FF8A5C` oscuro; contraste con amber de 1,15:1 en claro y
  1,39:1 en oscuro). En Documentos funciona como papel/kraft, pero no es un color «limpio» de
  significado.
- **sky**: pasa los dos umbrales en las dos superficies (5,7:1 tile, 5,1:1 fila), también como
  nombre pintado (6,9:1 / 5,1:1). Su coste es la cercanía a NotNow indigo: 1,08:1 en oscuro y
  1,05:1 en claro, misma familia azul. Se distingue por tono (azul franco frente a violeta
  azulado), pero es la segunda vecindad a vigilar.
- Todos los candidatos pasan 3:1 de icono en tile oscuro y fila clara. El nombre sin colorear
  pasa 4,5:1 en los dos sitios en todos los casos.

## La familia: OweNo, NotNow, Finanzas, Eventos y Documentos

El panel **familia** de la hoja saca los cinco módulos juntos con el par recomendado:
**Eventos violeta + Documentos amber**. Datos reales:

- **OweNo** — emerald `#047857` / `#34D399`, icono [`../../packages/owe-no/assets/icon.svg`](../../packages/owe-no/assets/icon.svg), versión `1.13.0`, nombre `OweNo`.
- **NotNow** — indigo `#4F46E5` / `#818CF8`, icono [`../../packages/todo/assets/icon.svg`](../../packages/todo/assets/icon.svg), versión `1.15.0`, nombre `NotNow`.
- **Finanzas** — graphite `#334155` / `#94A3B8`, icono [`../../packages/finances/assets/icon.svg`](../../packages/finances/assets/icon.svg), versión `1.14.0`, nombre `Finanzas`.
- **Eventos** — violeta `#7624F4` / `#9D6CFF`, icono A [`events-a-calendar-heart.svg`](events-a-calendar-heart.svg), versión `1.1.0`, nombre `Eventos`.
- **Documentos** — amber `#B45309` / `#FBBF24`, icono A [`documents-a-wax-seal.svg`](documents-a-wax-seal.svg), versión `1.1.0`, nombre `Documentos`.

Los cinco nombres siguen legibles con cualquier color: `--foreground` (18,0:1) en la tarjeta
oscura y `--muted-foreground` (5,1:1) en la fila clara. Lo que decide el color es si los dos
módulos nuevos parecen parte del grupo o intrusos:

- **Eventos A · violet** — un morado de celebración, cálido en tono pero frío en temperatura;
  frente al emerald, el indigo y el graphite se separa por tono. Su pero es la luminancia
  compartida con NotNow en claro (1,00:1): en la barra lateral clara ambos brillan igual y la
  diferencia es de tono (morado frente a azul-violeta).
- **Documentos 0 · amber** — el papel y la carpeta kraft; es el único cálido de los cinco y
  equilibra la familia, que sin él sería toda fría (emerald, indigo, graphite, violeta). Su pero
  es la asociación con `--warning` y su 4,3:1 en la fila si se usara como texto.
- **Pareja recomendada: violet + amber.** Un frío de celebración y un cálido de papel; entre
  ellos se separan a 2,09:1 en oscuro / 1,26:1 en claro, y ninguno repite el color de un módulo
  existente.
- **Alternativa de par: Eventos sky + Documentos amber.** Pasa contraste (5,7:1 / 4,3:1), pero
  sky queda todavía más cerca de NotNow indigo (1,08:1 oscuro, 1,05:1 claro) y en tono azul; úsalo
  solo si se descarta violeta y Documentos no toma sky.
- **Par a evitar: Eventos violet + Documentos sky.** Con NotNow indigo y Finanzas graphite, tres
  módulos fríos quedan a luminancia casi idéntica en claro (violeta-indigo 1,00:1; sky-indigo
  1,05:1) y la barra se vuelve un degradado azul-violeta. Tampoco deben coincidir en el mismo
  color: dos módulos idénticos en la barra se confunden aunque tengan iconos distintos.
- **Slate** queda fuera de la familia: junto a Finanzas graphite se lee como un segundo gris
  (1,27:1 en oscuro, 1,73:1 en claro) y en claro es exactamente el gris del texto secundario.
- **rose** queda fuera por ser el color de error y **teal** por ser el verde de marca y de OweNo.

## Nombres

El nombre canónico en inglés vive en el manifest (`name`); el nombre de interfaz en español se
siembra en `public_names` desde `locales/es.json`, y la instancia puede renombrarlo por idioma
sin tocar el paquete (`docs/ai/module-system.md`). Ninguno de los propuestos choca con
«Inicio», «Módulos», «Ajustes» ni «Notas».

| Módulo | Canónico propuesto | UI en español | Alternativas | Veredicto |
|---|---|---|---|---|
| **Eventos** | `Events` | **Eventos** | `Calendar` / «Calendario»; `Occasions` / «Ocasiones» | **Mantener `Events` / «Eventos».** Cubre cumpleaños, aniversarios y recordatorios sin prometer un calendario completo; coincide con el manifest y con `locales/es.json`. `Calendar` promete vistas y sincronización y roza la app Calendario del sistema; `Occasions` estrecha el módulo a celebraciones. |
| **Documentos** | `Documents` | **Documentos** | `Records` / «Expedientes»; `Archive` / «Archivo» | **Mantener `Documents` / «Documentos».** Claro para DNI, pasaportes, seguros, escrituras e ITV; coincide con el manifest y con `locales/es.json`. `Records` suena administrativo y judicial; `Archive` sugiere almacenamiento y copias de seguridad, el dominio de Backups, no caducidades ni titulares. |

## Recomendación

- **Eventos**
  - **Nombre:** `Events` / «Eventos».
  - **Color:** **violet** (`#7624F4` / `#9D6CFF`): 4,7:1 en tile oscuro y 5,4:1 en fila clara; pasa
    ambos umbrales. Alternativa: **sky** (`#035ADE` / `#5B9BFF`), 5,7:1 / 5,1:1, si se prefiere
    azul de agenda aun rozando NotNow indigo. Descartar `rose` por ser el token destructivo.
  - **Icono:** **A · calendario con corazón** (`events-a-calendar-heart.svg`), la propuesta más
    propia y legible a 20 px (corazón de 6,0 × 6,3 px). Segunda opción: **B · calendario con día
    marcado** (`events-b-calendar-day.svg`), la más clara y genérica si se prefiere no cargar el
    icono de familia; tercera: **C · vela**, solo si el módulo se presenta como celebraciones.
- **Documentos**
  - **Nombre:** `Documents` / «Documentos».
  - **Color:** **amber** (`#B45309` / `#FBBF24`): 8,8:1 en tile oscuro y 4,3:1 en fila clara;
    pasa el 3:1 de icono y el nombre no se pinta con él (18,0:1 / 5,1:1). Es el único cálido de la
    familia y dice papel/kraft. Alternativa: **sky** (`#035ADE` / `#5B9BFF`), 5,7:1 / 5,1:1, si se
    descarta amber por su cercanía a `--warning`; en ese caso no debe coincidir con Eventos.
    Descartar `slate` por ser cromo idéntico a `--muted-foreground`.
  - **Icono:** **A · sello con cintas** (`documents-a-wax-seal.svg`), propia, legible y alejada de
    NotNow/OweNo/Finanzas. Segunda opción: **C · carpeta con lengüeta**
    (`documents-c-folder.svg`), la más robusta a 20 px aunque genérica; tercera: **B · carnet de
    identidad**, solo si pesa más «titulares» que la legibilidad a 20 px.
- **Regla entre los dos:** no compartir color. El par recomendado es **violet + amber**; si
  Documentos toma **sky**, Eventos se queda en **violet** (y no al revés con los dos en sky).

## Reproducir la hoja

```bash
cd docs/mockups/events-documents-branding
# En este worktree no hay paquete playwright instalado; se usó el chrome-headless-shell
# de la caché de Playwright. El alto (6185 px) es document.documentElement.scrollHeight.
~/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell \
  --headless --disable-gpu --no-sandbox --hide-scrollbars \
  --window-size=1600,6185 --screenshot="$PWD/proposals.png" "file://$PWD/sheet.html"
```

Con Playwright instalado, el equivalente del precedente de Finanzas es:

```bash
../../apps/admin/node_modules/.bin/playwright screenshot \
  --viewport-size=1600,900 --full-page sheet.html proposals.png
```

`sheet.html` es la fuente: los iconos se incrustan desde los SVG de este directorio y los números
de contraste están calculados con la fórmula WCAG, no generados en el navegador.
