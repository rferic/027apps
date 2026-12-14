# Finanzas — color (hoja comparativa)

Módulo `finances` · nombre canónico `Finances` · UI en español: **Finanzas**.

Hoja visual: [`proposals.png`](proposals.png) (1600×4809). Fuente: [`sheet.html`](sheet.html).

El icono **no se discute aquí**: es **G**, el monograma F de dos barras redondeadas y un punto
— [`../finances-branding-3/proposal-g-monogram-f-amber.svg`](../finances-branding-3/proposal-g-monogram-f-amber.svg),
una sola tinta, `viewBox="0 0 24 24"`, `fill="currentColor"`. Lo único que cambia en esta hoja es
el color con el que se pinta. Seis candidatos, cada uno con su pareja claro/oscuro, en las dos
superficies donde el icono vive de verdad: el tile del módulo en la app (tema oscuro) y la fila de
la barra lateral del panel (tema claro). Cada fila añade además un panel **familia** con los tres
módulos juntos —OweNo, NotNow y Finanzas— en el grid de la app (oscuro) y en la barra lateral del
panel (claro), para ver si el candidato lee como un tercero del grupo o como un intruso.

## Qué se ha medido

- **Superficies reales.** Tarjeta de módulo de la app: `--surface` oscuro `#0E0F11`; el tile es
  `color-mix(in srgb, <color> 14%, transparent)`, como en `.app-mod-tile`
  (`apps/admin/src/app/app/app.css`). Fila del panel: `bg-muted` `#ECEEF0` de `--muted`
  (`apps/admin/src/design-tokens.css`), icono de 20 px y etiqueta `--muted-foreground` `#5B6472`,
  como en `PanelNav` (variant `sidebar`).
- **Umbral.** 4,5:1 para texto y 3:1 para el icono (WCAG 2.1, 1.4.3 y 1.4.11), calculados con la
  fórmula de luminancia relativa, no a ojo.
- **El nombre no va en el color.** Ni en la tarjeta de la app (`color: inherit` → `--foreground`)
  ni en la fila del panel (`--muted-foreground`). Por eso su contraste es **idéntico en los seis**:
  **18,0:1** sobre la tarjeta oscura y **5,1:1** sobre la fila clara (activa: 12,4:1). Todos pasan
  4,5:1 y **ningún color puede mejorarlo ni empeorarlo**. La columna «color como nombre» es la
  hipótesis de pintar la etiqueta con el color del módulo; ahí sí cambia, y es la única métrica de
  texto que separa a los seis.
- **El 20 px es geometría.** A 20 px el asta mide 3,5 px, el punto 4,0 px y quedan 2,1 px de hueco
  entre el punto y el asta. La forma se lee en los seis; lo que cambia es el contraste del icono.

## Los seis

| | Color | Claro | Oscuro | Icono 20 px · tile / fila | Nombre · tarjeta / fila | Color como nombre · tarjeta / fila | Dice sin palabras | En familia |
|---|---|---|---|---|---|---|---|---|
| **A** | amber | `#B45309` | `#FBBF24` | 8,8:1 / 4,3:1 | 18,0:1 / 5,1:1 | 8,8:1 / **4,3:1 ✗** | Aviso, precaución, «mira aquí»; también oro y papel. | Tercero cálido, distinto. |
| **B** | copper | `#9A3412` | `#FB923C` | 6,9:1 / 6,3:1 | 18,0:1 / 5,1:1 | 6,9:1 / 6,3:1 | Cobre, moneda antigua, metal; también óxido y desgaste. | Tercero, con voz de aviso. |
| **C** | teal | `#0F766E` | `#2DD4BF` | 8,0:1 / 4,7:1 | 18,0:1 / 5,1:1 | 8,0:1 / 4,7:1 | Calma, ahorro, salud; el mismo verde de la marca y de OweNo. | Intruso: se confunde con OweNo. |
| **D** | sky | `#0369AE` | `#5B9BFF` | 5,7:1 / 5,0:1 | 18,0:1 / 5,1:1 | 5,7:1 / 5,0:1 | Banca, extracto, confianza institucional; el azul genérico del dinero. | Par legítimo. |
| **E** | rose | `#BE123C` | `#FB7185` | 5,9:1 / 5,4:1 | 18,0:1 / 5,1:1 | 5,9:1 / 5,4:1 | Pérdida, deuda, rojo de balance; es el color de error de la app. | Intruso: se lee como alerta. |
| **F** | graphite | `#334155` | `#94A3B8` | 6,1:1 / 8,9:1 | 18,0:1 / 5,1:1 | 6,1:1 / 8,9:1 | Lápiz, extracto impreso, contabilidad; también «sin marca». | Neutro, ni par ni intruso. |

## Lectura honesta, color a color

**A · amber.** El icono se lee a 20 px en las dos superficies, pero es el más justo en claro:
4,3:1 contra la fila, por debajo del 4,5:1 de texto y apenas por encima del 3:1 de elemento
gráfico. En oscuro va sobrado (8,8:1). El nombre pasa en ambos (18,0:1 y 5,1:1). El problema no es
de legibilidad sino de vocabulario: amber es el color de aviso de la propia interfaz (`--warning`
`#B93815` claro, `#FF8A5C` oscuro), así que un módulo de finanzas pintado de amber pide atención
en vez de transmitir control. Si además el color llevara el nombre, sería el único de los seis que
**falla** 4,5:1 en claro.

**B · copper.** El icono se lee con holgura (6,9:1 y 6,3:1) y el nombre también, incluso pintado
con el color (6,9:1 y 6,3:1). Dice «cobre»: moneda física, metal, dinero que se toca. Su riesgo es
el mismo que el de amber, un paso más oscuro: el claro `#9A3412` está a un contraste de 1,27:1 del
token de aviso `#B93815`, y el oscuro `#FB923C` a 1,03:1 del aviso oscuro `#FF8A5C` — misma
luminancia, mismo naranja tostado. En una app donde el naranja ya significa «algo va mal», copper
hereda ese significado.

**C · teal.** Legible (8,0:1 y 4,7:1) y con el nombre en orden. Pero es el color con el choque más
grave: `#2DD4BF` y el emerald oscuro de OweNo `#34D399` tienen un contraste entre sí de **1,03:1**
—la misma luminancia, el mismo menta—, y `#0F766E` está a **1,00:1** del emerald claro `#047857`.
En una barra lateral con OweNo al lado, teal y emerald son el mismo color. Además se acerca al
verde de marca `#1CC29F` (1,22:1). Descartado por colisión, no por estética.

**D · sky.** Legible en las dos superficies (5,7:1 y 5,0:1), nombre en orden, y el color como
nombre también pasaría (5,7:1 y 5,0:1). Dice lo que un informe financiero quiere decir sin
escribirlo: banca, extracto, institución. Su coste es la genericidad —es *el* azul del dinero— y su
vecino más cercano es NotNow indigo `#4F46E5`/`#818CF8`, con un contraste entre ellos de 1,09:1 y
1,08:1: misma luminancia, distinto tono (azul franco frente a violeta). Se distinguen, pero es la
vecindad que hay que vigilar.

**E · rose.** Legible (5,9:1 y 5,4:1) y con buen nombre. Es, literalmente, el token destructivo
claro: `#BE123C` es `--destructive` en `design-tokens.css`, y el oscuro `#FB7185` es su pareja
oscura, con contraste 1,00:1 entre ellos. Un módulo de finanzas pintado con el color de error dice
«pérdida» o «deuda» antes de que el usuario abra nada. Descartado por semántica y por colisión.

**F · graphite.** El icono se lee mejor que en ningún otro en claro (8,9:1) y bien en oscuro
(6,1:1); el nombre, igual. Dice «lápiz, extracto impreso, contabilidad»: el material del propio
informe. Su debilidad es la identidad: el oscuro `#94A3B8` está a 1,27:1 del `--muted-foreground`
oscuro `#8A8F98`, y el claro `#334155` a 1,73:1 de `--muted-foreground` claro `#5B6472`. Es decir,
en la interfaz se lee como cromo, no como marca; el tile tintado al 14 % es el único sitio donde
dice algo.

## La familia: OweNo, NotNow y Finanzas

El panel **familia** de cada fila saca a los tres módulos juntos: en el grid de la app (tema
oscuro) y en la barra lateral del panel (tema claro), uno al lado del otro / uno por fila. Los
datos son los reales, no aproximaciones:

- **OweNo** — emerald `#047857` / `#34D399` (`--module-emerald`), icono
  [`../../packages/owe-no/assets/icon.svg`](../../packages/owe-no/assets/icon.svg), versión
  `1.12.0`, nombre `OweNo`.
- **NotNow** — indigo `#4F46E5` / `#818CF8` (`--module-indigo`), icono
  [`../../packages/todo/assets/icon.svg`](../../packages/todo/assets/icon.svg), versión `1.15.0`,
  nombre `NotNow`.
- **Finanzas** — el color candidato de la fila, icono G (el mismo `path` que
  `proposal-g-monogram-f-amber.svg`), versión `0.1.0`, nombre `Finanzas`.

Los iconos van incrustados con su SVG original (los dos círculos superpuestos de OweNo con su
`opacity=".45"`, la nota maciza con el check recortado de NotNow) y el tile es el mismo
`color-mix(in srgb, <color> 14%, transparent)` sobre `#0E0F11`. La hoja los pone en una fila de
tres tarjetas para poder compararlos; el grid real de la app es de dos columnas.

**Los tres nombres siguen legibles con cualquier color.** No dependen del candidato: en la tarjeta
oscura son `--foreground` (18,0:1) y en la fila clara `--muted-foreground` (5,1:1), igual que el
nombre de Finanzas en solitario. Lo que el color decide es si Finanzas parece un tercer módulo del
grupo o uno que se ha colado.

**Cómo se sienta cada uno junto a los otros dos:**

- **A · amber** — Tercero cálido y distinto: el ámbar se separa del emerald y del índigo sin
  confundirse; entre dos tonos frescos es el que más suena a aviso.
- **B · copper** — Tercero distinto por tono (naranja tostado frente a verde y violeta), pero junto
  a OweNo y NotNow se lee como la familia del aviso, no como un par.
- **C · teal** — Intruso: en el grid oscuro su menta es el mismo de OweNo (1,03:1 entre ellos) y en
  la fila clara se pega al emerald; Finanzas y OweNo parecen el mismo módulo.
- **D · sky** — Par legítimo: azul de banco frente a verde y violeta; es el más cercano a NotNow
  (1,08:1 entre ellos), pero el tono los separa en las dos superficies.
- **E · rose** — Intruso: el rosa rojizo es el color de error de la app; entre OweNo y NotNow se
  lee como una alerta encendida, no como un módulo más.
- **F · graphite** — Ni par ni intruso: el neutro no compite con los dos colores y encaja sin
  ruido, pero al lado de dos módulos saturados parece cromo o un módulo desactivado.

Con la familia delante, la lectura de la ronda anterior se mantiene: **sky** es el mejor par de
NotNow y OweNo sin confundirse con ninguno; **graphite** es el más discreto y el que menos
interfiere con los otros dos; **teal** queda descartado a la vista (dos mentas iguales) y **rose**
se lee como alerta en medio del grupo.

## El verde de marca y los colores ya tomados

- **Marca `#1CC29F`.** Es el latido de la app (acento y `--brand` en oscuro). Cualquier verde
  azulado que se le acerque compite con él; teal lo hace de frente.
- **OweNo es emerald** (`#047857` / `#34D399`). **teal es el único color de esta hoja que se
  confundiría con OweNo**, y lo haría en los dos temas.
- **NotNow es indigo** (`#4F46E5` / `#818CF8`). **sky es el único que se le acerca** (misma familia
  azul, 1,08–1,09:1 entre ellos), aunque el tono —azul frente a violeta— los separa a 20 px.
  Ninguno de los otros cuatro se confundiría con NotNow.
- **rose** coincide con el token destructivo, no con un módulo, pero el efecto es el mismo: color
  de error en un módulo.

## Veredicto

**Los dos mejores para un módulo cuyo trabajo es un informe financiero: D · sky y F · graphite.**

- **D · sky** es el único que dice «institución, extracto, confianza» sin pisar a nadie: no es
  verde (marca, OweNo), no es rojo (destructivo), no es naranja (aviso). Contrasta bien en los dos
  temas y a 20 px el monograma es inequívoco. Su debilidad es ser el azul obvio del dinero y
  rozar la familia de NotNow indigo.
- **F · graphite** es el color del propio informe: lápiz, papel, contabilidad. No compite con
  ningún significado y es el que mejor lee a 20 px en la fila clara. Su debilidad es la identidad:
  se parece al gris de la interfaz, así que el módulo se distingue por el tile, no por el icono.

**Por qué pierden los otros cuatro.** **A · amber** y **B · copper** viven en la familia del aviso
naranja: en esta app ese color ya significa «problema», y amber es además el que peor lee en claro
(4,3:1). **C · teal** es el mismo color que OweNo emerald y roza el verde de marca: colisión
directa en una barra lateral compartida. **E · rose** es el token de error de la app: un informe
financiero no puede llevar el color de «algo se ha roto».

Si el propietario quiere una pista cálida y no le importa compartir familia con el aviso,
**B · copper** es la tercera: es el único cálido que mantiene contraste de texto en los dos temas.
Si quiere la máxima neutralidad, **F**; si quiere decir «banco» sin palabras, **D**.

## Reproducir la hoja

```bash
cd docs/mockups/finances-colours
../../apps/admin/node_modules/.bin/playwright screenshot \
  --viewport-size=1600,900 --full-page sheet.html proposals.png
```

`sheet.html` es la fuente: el icono está incrustado con el mismo `path` que
`proposal-g-monogram-f-amber.svg`, y los números de contraste están escritos a mano a partir del
cálculo WCAG, no generados en el navegador.
