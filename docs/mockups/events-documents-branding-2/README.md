# Fechas y Papeles — propuestas de marca (ronda 2)

Módulos nuevos del repo: `events` (hoy `name: Events`, color provisional `rose`, versión `1.1.0`) y
`documents` (hoy `name: Documents`, color provisional `amber`, versión `1.1.0`). Las **claves
técnicas no cambian**: siguen siendo `events` y `documents`; el nombre canónico vive en el manifest
(`name`) y el de interfaz en español se siembra en `public_names` desde `locales/es.json`, sin tocar
la `key` ni la API (`docs/ai/module-system.md`).

El propietario **decidió los nombres**: `events` = **`Dates`** / «Fechas» y `documents` =
**`Papers`** / «Papeles». El **color y los iconos siguen abiertos**: esta ronda enseña las opciones
para elegirlos viendo superficies reales (recomendación actual: Fechas **violet**, alternativa
**sky**; Papeles **amber**, alternativa **sky**; iconos **D–G** por módulo, con **D** y **E**
recomendados).

Esta ronda responde a lo que pidió el propietario sobre la ronda 1
([`../events-documents-branding/`](../events-documents-branding/), PR #520):

- **Nombres decididos.** `Dates` / «Fechas» y `Papers` / «Papeles» sustituyen a los provisionales
  `Events` / `Documents`.
- **Mockups de verdad.** En vez de elegir el color en una tabla, los módulos están pintados en
  pantallas reales maquetadas: [`mockups.html`](mockups.html), [`mockups.png`](mockups.png) y
  [`mockups-mobile.png`](mockups-mobile.png).
- **Más iconos.** Cuatro propuestas nuevas por módulo (D–G), distintas de las de la ronda 1 y de
  NotNow, OweNo, Finanzas y las pestañas.
- **Imágenes pequeñas por opción.** [`mobile/`](mobile/) tiene una imagen ligera por color
  (Fechas violet/sky, Papeles amber/sky) y una por módulo con los iconos D–G en grande y a 20 px,
  pensadas para revisar desde el móvil.

Hoja de iconos, nombres y color: [`proposals.png`](proposals.png) (1600×4879). Fuente:
[`sheet.html`](sheet.html). Este directorio es solo documentación y diseño: no toca manifiestos,
código ni traducciones.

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
  seis imágenes de `mobile/`, todas de 760 px de ancho y menos de 300 000 bytes: app en oscuro,
  panel en claro y la familia de los cinco módulos para cada color; y los iconos D–G de cada módulo
  en grande (64 px) y a 20 px sobre tile oscuro y fila clara. El documento mide 760 px tanto de
  `scrollWidth` como de ventana: sin scroll horizontal.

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

## Iconos

Los ocho SVG nuevos están en este directorio. Evitan las formas de las pestañas de la app (casa,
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

## Colores

`MODULE_COLORS` (`packages/core/src/modules/manifest.ts`) tiene nueve colores: teal, indigo,
violet, amber, rose, emerald, sky, slate y graphite. **Ya usados:** `indigo` = NotNow (`todo`),
`emerald` = OweNo (`owe-no`), `graphite` = Finanzas (`finances`). **Libres:** teal, violet, amber,
rose, sky y slate. Los pares claro/oscuro salen de los slots `--module-*` de
`apps/admin/src/app/globals.css`.

En los mockups se ven, por módulo, la propuesta provisional y tres candidatos libres. El nombre no
se pinta con el color; lo que decide es cómo se leen el icono de 20 px en el tile oscuro y en la
fila clara, y cómo convive con los otros cuatro módulos.

### Fechas (`events`)

| | Color | Claro | Oscuro | Icono 20 px · tile / fila | Color como nombre · tarjeta / fila | Dice en pantalla | Veredicto |
|---|---|---|---|---|---|---|---|
| **0** | rose | `#BE123C` | `#FB7185` | 5,9:1 / 5,4:1 | 7,1:1 / 5,4:1 | Es el token destructivo (1,00:1 en ambos temas): pide atención como un error. | **Descartar** |
| **A** | violet | `#7624F4` | `#9D6CFF` | 4,7:1 / 5,4:1 | 5,5:1 / 5,4:1 | Celebración sin ser rojo; pasa ambos umbrales. Su vecindad es NotNow indigo: 1,00:1 en claro y 1,17:1 en oscuro; se separa por tono. | **Recomendado** |
| **B** | sky | `#035ADE` | `#5B9BFF` | 5,7:1 / 5,1:1 | 6,9:1 / 5,1:1 | Azul de calendario; pasa los umbrales pero queda a 1,05:1 / 1,08:1 de NotNow indigo, misma familia azul. | Alternativa |
| **C** | amber | `#B45309` | `#FBBF24` | 8,8:1 / 4,3:1 | 11,5:1 / **4,3:1 ✗** | Cálido de recordatorio; roza `--warning` (1,15:1 / 1,39:1), falla 4,5:1 como texto en claro y compite con Papeles amber. | Alternativa |

### Papeles (`documents`)

| | Color | Claro | Oscuro | Icono 20 px · tile / fila | Color como nombre · tarjeta / fila | Dice en pantalla | Veredicto |
|---|---|---|---|---|---|---|---|
| **0** | amber | `#B45309` | `#FBBF24` | 8,8:1 / 4,3:1 | 11,5:1 / **4,3:1 ✗** | Papel y carpeta kraft; único cálido de la familia. Pasa 3:1 de icono en las dos superficies y el nombre no se pinta con él; no usarlo como texto en fila clara (4,3:1). Roza `--warning`. | **Recomendado** |
| **A** | sky | `#035ADE` | `#5B9BFF` | 5,7:1 / 5,1:1 | 6,9:1 / 5,1:1 | Sello azul e institución; pasa todo, pero se acerca a NotNow indigo (1,05:1 / 1,08:1). | Alternativa |
| **B** | violet | `#7624F4` | `#9D6CFF` | 4,7:1 / 5,4:1 | 5,5:1 / 5,4:1 | Tinta morada; pasa, pero choca con Fechas si también es violeta y comparte luminancia con NotNow indigo en claro (1,00:1). | Alternativa |
| **C** | slate | `#5B6472` | `#8A8F98` | 5,0:1 / 5,1:1 | 5,9:1 / 5,1:1 | Es exactamente `--muted-foreground` en ambos temas (1,00:1): se lee como cromo, no como marca; junto a Finanzas graphite queda a 1,73:1 / 1,27:1. | **Descartar** |

**Notas de lectura en pantalla**

- **`rose` (provisional de Fechas)** coincide 1,00:1 con `--destructive` en los dos temas. En el
  calendario y en los chips, un módulo rosa se lee como alerta o error antes de abrirse; en la
  barra lateral pide atención como un aviso. Descartado.
- **`teal`** (libre, no mostrado) no se propone: en oscuro `#1CC29F` es exactamente el verde de
  marca y en claro `#09795F` queda a ~1,00:1 del emerald de OweNo. En familia sería un segundo
  verde indistinguible.
- **`slate`** en Papeles es literalmente `--muted-foreground`: en la fila clara y en la tarjeta
  oscura se ve como texto secundario o fila deshabilitada, no como un módulo con marca. Además se
  pega a Finanzas graphite (1,27:1 en oscuro, 1,73:1 en claro).
- **`amber`** en Papeles pasa el 3:1 de icono en las dos superficies (8,8:1 en tile oscuro, 4,3:1
  en fila clara) y el nombre no depende de él (18,0:1 / 5,1:1). Su coste es la cercanía a
  `--warning` (1,15:1 / 1,39:1) y que no sirve como color de texto en claro. En los mockups el
  icono y el tile se leen bien y es el único cálido de la familia.
- **`violet`** en Fechas pasa (4,7:1 / 5,4:1). Su vecindad con NotNow indigo es de luminancia en
  claro (1,00:1) y de tono en oscuro (1,17:1): en la barra lateral las dos filas se distinguen por
  el morado frente al azul-violeta y por el icono; es la vecindad a vigilar.
- **`sky`** pasa los dos umbrales (5,7:1 / 5,1:1), pero en la barra lateral se acerca más a NotNow
  indigo (1,05:1 / 1,08:1). Sirve como alternativa de Fechas si se prefiere azul de calendario.

## Mockups

Los mockups están en [`mockups.html`](mockups.html) (fuente), [`mockups.png`](mockups.png)
(1440×7974) y [`mockups-mobile.png`](mockups-mobile.png) (390×17482, para revisar desde el móvil).
Usan los nombres decididos (**Fechas · Dates** y **Papeles · Papers**) y la opción recomendada de
color e icono (**Fechas · violet · D** y **Papeles · amber · E**); las tiras de color comparan los
candidatos de cada módulo.

**Imágenes pequeñas por opción (`mobile/`)**

Todas miden 760 px de ancho y pesan menos de 300 000 bytes; enseñan la app en oscuro, el panel en
claro y la familia de los cinco módulos con los nombres nuevos.

| Archivo | Qué enseña | Dimensiones | Peso |
|---|---|---|---|
| [`mobile/fechas-violet.png`](mobile/fechas-violet.png) | Fechas · violet (recomendado) | 760×1254 | 137 442 B |
| [`mobile/fechas-sky.png`](mobile/fechas-sky.png) | Fechas · sky (alternativa) | 760×1243 | 136 401 B |
| [`mobile/papeles-amber.png`](mobile/papeles-amber.png) | Papeles · amber (recomendado) | 760×1352 | 150 398 B |
| [`mobile/papeles-sky.png`](mobile/papeles-sky.png) | Papeles · sky (alternativa) | 760×1352 | 149 874 B |
| [`mobile/fechas-iconos.png`](mobile/fechas-iconos.png) | Fechas · iconos D–G en grande y a 20 px | 760×811 | 94 504 B |
| [`mobile/papeles-iconos.png`](mobile/papeles-iconos.png) | Papeles · iconos D–G en grande y a 20 px | 760×867 | 97 726 B |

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
- **Tarjeta del módulo**: en la familia y en la tira de color.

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
- **Tarjeta del módulo**: en la familia y en la tira de color.

**Familia y color**

- **Tira comparativa por módulo**: cuatro tarjetas (provisional + tres libres) con la tarjeta
  oscura, la fila clara, chips de contexto y el contraste de 20 px.
- **Los cinco módulos juntos**: grid de la app en oscuro (OweNo, NotNow, Finanzas, Fechas,
  Papeles), barra lateral del panel en claro y widgets del dashboard.

## Recomendación

- **Fechas (`events`)**
  - **Nombre:** decidido `Dates` / «Fechas».
  - **Color:** **violet** (`#7624F4` / `#9D6CFF`): 4,7:1 en tile oscuro y 5,4:1 en fila clara.
    Alternativa: **sky** (`#035ADE` / `#5B9BFF`), 5,7:1 / 5,1:1, si se prefiere azul de calendario.
    Descartar `rose` (token destructivo) y `amber` (compite con Papeles y roza `--warning`).
  - **Icono:** **D · reloj de arena** ([`events-d-hourglass.svg`](events-d-hourglass.svg)), la más
    limpia y distintiva a 20 px. Segunda: **F · despertador**, si pesa más «recordatorio con hora»;
    tercera: **E · banderín**; **G · copa** solo si el módulo se presenta como celebraciones.
- **Papeles (`documents`)**
  - **Nombre:** decidido `Papers` / «Papeles».
  - **Color:** **amber** (`#B45309` / `#FBBF24`): 8,8:1 en tile oscuro y 4,3:1 en fila clara (pasa
    el 3:1 de icono; no usar como texto en claro). Es el único cálido de la familia. Alternativa:
    **sky** (`#035ADE` / `#5B9BFF`), 5,7:1 / 5,1:1. Descartar `slate` (cromo idéntico a
    `--muted-foreground`).
  - **Icono:** **E · documento con reloj** ([`documents-e-sheet-clock.svg`](documents-e-sheet-clock.svg)),
    la más específica: documento y caducidad en una silueta propia. Segunda: **D · carpeta con
    hoja**; tercera: **G · sello de goma**; **F · caja de archivo** si se prefiere el archivador.
- **Regla entre los dos:** no compartir color. El par recomendado es **violet + amber**; si Papeles
  toma **sky**, Fechas se queda en **violet** (y no al revés con los dos en sky).

## Reproducir la hoja y los mockups

```bash
cd docs/mockups/events-documents-branding-2
CHROME=~/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell

# Hoja de nombres, iconos y color (1600×4879)
"$CHROME" --headless --disable-gpu --no-sandbox --hide-scrollbars \
  --window-size=1600,4879 --screenshot="$PWD/proposals.png" "file://$PWD/sheet.html"

# Mockups (1440×7974)
"$CHROME" --headless --disable-gpu --no-sandbox --hide-scrollbars \
  --window-size=1440,7974 --screenshot="$PWD/mockups.png" "file://$PWD/mockups.html"

# Mockups para móvil (390×17482)
"$CHROME" --headless --disable-gpu --no-sandbox --hide-scrollbars \
  --window-size=390,17482 --screenshot="$PWD/mockups-mobile.png" "file://$PWD/mockups.html"

# Imágenes pequeñas por opción (760 px de ancho)
# Con ?only=<id> la página muestra solo ese panel; el alto sale de medir scrollHeight.
for spec in fechas-violet:1254 fechas-sky:1243 papeles-amber:1352 \
            papeles-sky:1352 fechas-iconos:811 papeles-iconos:867; do
  id="${spec%%:*}"; h="${spec##*:}"
  "$CHROME" --headless --disable-gpu --no-sandbox --hide-scrollbars \
    --window-size=760,"$h" --screenshot="$PWD/mobile/$id.png" \
    "file://$PWD/mobile/options.html?only=$id"
done
```

Los altos son `document.documentElement.scrollHeight` a ese ancho; si cambia el texto, se obtiene
con `--dump-dom` y un `<script>document.title=document.documentElement.scrollHeight</script>`
inyectado en una copia, o con Playwright: `../../apps/admin/node_modules/.bin/playwright screenshot
--viewport-size=1440,900 --full-page mockups.html mockups.png`.

`sheet.html`, `mockups.html` y `mobile/options.html` son las fuentes: los iconos se incrustan desde
los SVG de este directorio y los números de contraste están calculados con la fórmula WCAG, no
generados en el navegador.
